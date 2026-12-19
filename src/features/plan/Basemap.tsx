import * as React from 'react'
import type { PlanBg } from '@/store/ui'
import type { PlanImg } from '@/core/types'
import { fromLonLat, lonLatToMerc, mercToLonLat, tileBounds, tileRange, toLonLat } from '@/lib/geo'
import { BASES, OVERLAYS, type TileSrc } from './sources'

/* Tuiles chargées une fois, conservées en data-URL : l'export SVG embarque ainsi le fond de carte */
const cache = new Map<string, string | null>()
const pending = new Map<string, Promise<void>>()
const tries = new Map<string, number>()
function load(url: string): Promise<void> {
  let p = pending.get(url)
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(Object.assign(new Error(String(r.status)), { status: r.status })))).then((b) => (b.type.startsWith('image/') ? (b.size <= 200 ? Promise.resolve('') : new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(b) })) : Promise.resolve('')))
      .then((d) => { cache.set(url, d) })
      .catch(async (e: { status?: number }) => { // échec réseau ou limite de débit : jusqu'à 3 nouvelles tentatives espacées ; 404 = pas de tuile à ce niveau
        const n = (tries.get(url) ?? 0) + 1; tries.set(url, n)
        if (n <= 3 && e?.status !== 404) { pending.delete(url); await new Promise((r) => setTimeout(r, 800 * n)); return load(url) }
        cache.set(url, null)
      }).finally(() => { pending.delete(url); if (cache.size > 500) cache.delete(cache.keys().next().value as string) })
    pending.set(url, p)
  }
  return p
}
/** Tuile avec repli sur les tuiles parentes (surzoom) quand le service n'en a pas au niveau demandé */
function Tile({ chain, m, op }: { chain: string[]; m: string; op: number }) {
  const [, bump] = React.useReducer((x: number) => x + 1, 0)
  const id = React.useId().replace(/:/g, '')
  const key = chain.join('|')
  React.useEffect(() => {
    let on = true
    ;(async () => { for (const u of chain) { if (!cache.has(u)) { await load(u); if (!on) return; bump() } if (cache.get(u)) return } })()
    return () => { on = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const k = chain.findIndex((u) => cache.get(u))
  if (k < 0) return null
  const sz = 256 * 2 ** k
  return (
    <g transform={`matrix(${m})`} opacity={op}>
      {k > 0 && <clipPath id={id}><rect width={257} height={257} /></clipPath>}
      <image href={cache.get(chain[k])!} x={-(tileOff.get(chain[0] + '#' + k)?.[0] ?? 0) * 256} y={-(tileOff.get(chain[0] + '#' + k)?.[1] ?? 0) * 256} width={k > 0 ? sz + 1 : 257} height={k > 0 ? sz + 1 : 257} preserveAspectRatio="none" clipPath={k > 0 ? `url(#${id})` : undefined} />
    </g>
  )
}
const tileOff = new Map<string, [number, number]>() // position de la tuile fille dans sa tuile parente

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
    const chain = [src.url(z, x, y)]
    // repli sur les tuiles parentes : tuile absente (404) ou vide à ce niveau (couches thématiques limitées en échelle)
    const depth = BASES.includes(src) ? 2 : 5
    for (let k = 1; k <= depth && z - k >= 3; k++) { chain.push(src.url(z - k, x >> k, y >> k)); tileOff.set(chain[0] + '#' + k, [x & (2 ** k - 1), y & (2 ** k - 1)]) }
    out.push(<Tile key={`${src.id}/${z}/${x}/${y}`} chain={chain} m={m.replace(/ /g, ',')} op={op} />)
  }
  return <g data-src={src.id}>{out}</g>
}

/** Fond de carte (tuiles réorientées dans le repère du plan) et couches thématiques */
export function Basemap({ bg, f, cmp }: { bg: PlanBg; f: Frame; /** rideau : second fond affiché à gauche de x (px SVG) */ cmp?: { id: string; x: number } }) {
  const base = BASES.find((b) => b.id === bg.base)
  const over = OVERLAYS.filter((o) => bg.over.includes(o.id))
  const alt = cmp ? BASES.find((b) => b.id === cmp.id) : undefined
  const clip = React.useId().replace(/:/g, '')
  return <g pointerEvents="none">
    {base && <Layer src={base} f={f} op={bg.op} />}
    {alt && cmp && <><clipPath id={clip}><rect x={0} y={0} width={Math.max(0, cmp.x)} height={f.H} /></clipPath>
      <g clipPath={`url(#${clip})`}><rect width={Math.max(0, cmp.x)} height={f.H} fill="hsl(var(--muted))" /><Layer src={alt} f={f} op={bg.op} /></g></>}
    {over.map((o) => <Layer key={o.id} src={o} f={f} op={bg.opOver} />)}
  </g>
}
export const baseLabel = (id?: string) => BASES.find((b) => b.id === id)?.label ?? ''
export const creditsOf = (bg: PlanBg, avecCmp = false) => [...new Set([...BASES.filter((b) => b.id === bg.base || (avecCmp && bg.cmp && bg.cmp !== 'none' && b.id === bg.cmp)), ...OVERLAYS.filter((o) => bg.over.includes(o.id))].map((s) => s.credit))].join(' · ')

/** Plan de masse importé : image calée sur deux points (similitude : rotation, échelle, translation) */
export function planImgMatrix(img: PlanImg, toPlan: (x: number, y: number) => [number, number] | null) {
  // tous les points de calage : similitude (rotation + échelle + translation) ajustée par moindres carrés, en nombres complexes
  const P = (img.pts && img.pts.length >= 2 ? img.pts : [img.a, img.b]).map((q) => ({ z: [q.px, -q.py] as [number, number], w: toPlan(q.x, q.y) })).filter((q): q is { z: [number, number]; w: [number, number] } => !!q.w)
  if (P.length < 2) return null
  const n = P.length, zm = [P.reduce((t, q) => t + q.z[0], 0) / n, P.reduce((t, q) => t + q.z[1], 0) / n], wm = [P.reduce((t, q) => t + q.w[0], 0) / n, P.reduce((t, q) => t + q.w[1], 0) / n]
  let nr = 0, ni = 0, den = 0
  for (const q of P) {
    const zr = q.z[0] - zm[0], zi = q.z[1] - zm[1], wr = q.w[0] - wm[0], wi = q.w[1] - wm[1]
    nr += zr * wr + zi * wi; ni += zr * wi - zi * wr; den += zr * zr + zi * zi // Σ conj(z)·w
  }
  if (!den) return null
  const mr = nr / den, mi = ni / den
  const tx = wm[0] - (mr * zm[0] - mi * zm[1]), ty = wm[1] - (mr * zm[1] + mi * zm[0]) // image de l'origine du pixel (0,0)
  return { mr, mi, tx, ty }
}
export function PlanImage({ img, op, toPlan, f }: { img: PlanImg; op: number; toPlan: (x: number, y: number) => [number, number] | null; f: Frame }) {
  const M = planImgMatrix(img, toPlan)
  if (!M) return null
  const k = f.sc
  const mat = [M.mr * k, -M.mi * k, M.mi * k, M.mr * k, f.X(M.tx), f.Y(M.ty)].join(',')
  return <image href={img.src} width={img.w} height={img.h} transform={`matrix(${mat})`} opacity={op} pointerEvents="none" preserveAspectRatio="none" />
}
