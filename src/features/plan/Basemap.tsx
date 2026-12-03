import * as React from 'react'
import type { PlanBg } from '@/store/ui'
import type { PlanImg } from '@/core/types'
import { fromLonLat, lonLatToMerc, mercToLonLat, tileBounds, tileRange, toLonLat } from '@/lib/geo'
import { BASES, OVERLAYS, type TileSrc } from './sources'

/* Tuiles chargées une fois, conservées en data-URL : l'export SVG embarque ainsi le fond de carte */
const cache = new Map<string, string | null>()
const pending = new Map<string, Promise<void>>()
function load(url: string) {
  let p = pending.get(url)
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => (b.type.startsWith('image/') ? new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(b) }) : Promise.reject(new Error('pas une image'))))
      .then((d) => { cache.set(url, d) }).catch(() => { cache.set(url, null) }).finally(() => { pending.delete(url); if (cache.size > 500) cache.delete(cache.keys().next().value as string) })
    pending.set(url, p)
  }
  return p
}
function Tile({ url, m, op }: { url: string; m: string; op: number }) {
  const [, bump] = React.useReducer((x: number) => x + 1, 0)
  React.useEffect(() => { if (cache.has(url)) return; let on = true; load(url).then(() => on && bump()); return () => { on = false } }, [url])
  const src = cache.get(url)
  return src ? <image href={src} width={257} height={257} transform={`matrix(${m})`} opacity={op} preserveAspectRatio="none" /> : null
}

export interface Frame {
  crs: string // repère métrique du plan (jamais « wgs84 »)
  W: number; H: number
  X: (x: number) => number; Y: (y: number) => number
  inv: (px: number, py: number) => { x: number; y: number }
  sc: number // pixels SVG par mètre
  cssScale: number // pixels écran par unité SVG
}

function Layer({ src, f, op }: { src: TileSrc; f: Frame; op: number }) {
  const c = [f.inv(0, 0), f.inv(f.W, 0), f.inv(0, f.H), f.inv(f.W, f.H)].map((p) => toLonLat(f.crs, p.x, p.y)).filter(Boolean) as [number, number][]
  if (c.length < 4) return null
  const mc = c.map(([lo, la]) => lonLatToMerc(lo, la))
  const xs = mc.map((p) => p[0]), ys = mc.map((p) => p[1])
  const lat = c.reduce((s, p) => s + p[1], 0) / 4
  const metersPerCssPx = 1 / (f.sc * f.cssScale) / Math.cos((lat * Math.PI) / 180)
  let z = Math.round(Math.log2(40075016.686 / 256 / metersPerCssPx))
  z = Math.max(3, Math.min(src.maxZ, z))
  let r = tileRange(z, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
  while ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) > 70 && z > 3) { z--; r = tileRange(z, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)) }
  const out: React.ReactNode[] = []
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
    const b = tileBounds(z, x, y)
    const pt = (mx: number, my: number) => { const [lo, la] = mercToLonLat(mx, my); const q = fromLonLat(f.crs, lo, la); return q ? [f.X(q[0]), f.Y(q[1])] : [0, 0] }
    const tl = pt(b[0], b[3]), tr = pt(b[2], b[3]), bl = pt(b[0], b[1])
    const m = [(tr[0] - tl[0]) / 256, (tr[1] - tl[1]) / 256, (bl[0] - tl[0]) / 256, (bl[1] - tl[1]) / 256, tl[0], tl[1]].map((v) => +v.toFixed(4)).join(' ')
    out.push(<Tile key={`${src.id}/${z}/${x}/${y}`} url={src.url(z, x, y)} m={m.replace(/ /g, ',')} op={op} />)
  }
  return <g data-src={src.id}>{out}</g>
}

/** Fond de carte (tuiles réorientées dans le repère du plan) et couches thématiques */
export function Basemap({ bg, f }: { bg: PlanBg; f: Frame }) {
  const base = BASES.find((b) => b.id === bg.base)
  const over = OVERLAYS.filter((o) => bg.over.includes(o.id))
  return <g pointerEvents="none">{base && <Layer src={base} f={f} op={bg.op} />}{over.map((o) => <Layer key={o.id} src={o} f={f} op={bg.opOver} />)}</g>
}
export const creditsOf = (bg: PlanBg) => [...new Set([...BASES.filter((b) => b.id === bg.base), ...OVERLAYS.filter((o) => bg.over.includes(o.id))].map((s) => s.credit))].join(' · ')

/** Plan de masse importé : image calée sur deux points (similitude : rotation, échelle, translation) */
export function planImgMatrix(img: PlanImg, toPlan: (x: number, y: number) => [number, number] | null) {
  const A = toPlan(img.a.x, img.a.y), B = toPlan(img.b.x, img.b.y)
  if (!A || !B) return null
  const dpx = img.b.px - img.a.px, dpy = -(img.b.py - img.a.py) // pixels, ordonnée vers le haut
  const den = dpx * dpx + dpy * dpy
  if (!den) return null
  const dx = B[0] - A[0], dy = B[1] - A[1]
  const mr = (dx * dpx + dy * dpy) / den, mi = (dy * dpx - dx * dpy) / den // multiplicateur complexe m = (B−A)/(b−a)
  const zr = img.a.px, zi = -img.a.py
  const tx = A[0] - (mr * zr - mi * zi), ty = A[1] - (mr * zi + mi * zr) // image de l'origine du pixel (0,0)
  return { mr, mi, tx, ty }
}
export function PlanImage({ img, op, toPlan, f }: { img: PlanImg; op: number; toPlan: (x: number, y: number) => [number, number] | null; f: Frame }) {
  const M = planImgMatrix(img, toPlan)
  if (!M) return null
  const k = f.sc
  const mat = [M.mr * k, -M.mi * k, M.mi * k, M.mr * k, f.X(M.tx), f.Y(M.ty)].join(',')
  return <image href={img.src} width={img.w} height={img.h} transform={`matrix(${mat})`} opacity={op} pointerEvents="none" preserveAspectRatio="none" />
}
