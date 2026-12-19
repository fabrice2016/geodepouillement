import * as React from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { buildVolumes, fieldSampler, type VolGrid } from './volume'
import { colorOf, pointsOf, type ParamOpt, type Pt } from './field'
import { Legend } from './shared'
import { kindOf, type Kind } from './lithologie'
import { BLK, fbm, sm, vn, type FieldGrid, type TexOut } from './texPaint'
import { paintAsync, shutdownPool } from './texPool'
import { figKeyOf, figMask, type FigMask } from '@/lib/figures'
import { useUI } from '@/store/ui'
import type { SceneApi } from './Scene3D'
import type { IsoCfg } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

/**
 * Bloc-diagramme « réaliste » : les interfaces entre couches viennent du modèle de volume (interpolation entre sondages),
 * mais le bloc est habillé : strates texturées selon la lithologie (sable, argile, grave, remblai, roche), terrain en surface,
 * parois à bords légèrement irréguliers, base en roche déchiquetée, éclairage et ombres douces sur un sol de studio.
 * Tout est procédural (aucune image à charger) ; la géologie reste celle du dépouillement.
 */

const rgbOf = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r * 255, c.g * 255, c.b * 255] }

/** Couleur du champ du paramètre au point (x, y) de la couche id à l'altitude e ; null = pas de valeur */
type FieldFn = (id: string, x: number, y: number, e: number) => [number, number, number] | null
interface LayerSpec { rgb: [number, number, number]; kind: Kind; name: string; fig: FigMask | null }
const TEXW = 768, TEXH = 384

function toTex(o: TexOut, W: number, H: number) {
  const mk = (px: Uint8ClampedArray) => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0); return c }
  const map = new THREE.CanvasTexture(mk(o.rgba)), bump = new THREE.CanvasTexture(mk(o.bump))
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bump.anisotropy = 8
  return { map, bump }
}
const STALE = new Error('stale')
const tick = () => new Promise<void>((r) => setTimeout(r, 0))

/** Couleurs du champ pour une paroi, par blocs de 4×4 pixels et par couche présente dans le bloc */
function wallField(cols: Float32Array, xy: [number, number][], K: number, hid: boolean[], ids: string[], f: FieldFn): FieldGrid {
  const W = TEXW, H = TEXH, K1 = K + 1, nbx = W >> 2, nby = H >> 2, fg = new Float32Array(K * nbx * nby * 3).fill(NaN)
  const kAt = (x: number, y: number) => { const b = x * K1, span = cols[b] - cols[b + K] || 1, e = cols[b] - ((y + 0.5) / H) * span; let k = 0; while (k < K - 1 && e < cols[b + k + 1]) k++; return k }
  for (let bx = 0; bx < nbx; bx++) {
    const xc = Math.min(W - 1, bx * BLK + 2), b = xc * K1, sp = cols[b] - cols[b + K] || 1
    for (let by = 0; by < nby; by++) {
      let k0 = K, k1 = 0
      for (let dx = 0; dx < BLK; dx++) for (const y of [by * BLK, by * BLK + BLK - 1]) { const k = kAt(bx * BLK + dx, y); if (k < k0) k0 = k; if (k > k1) k1 = k }
      const e = cols[b] - ((by * BLK + 2.5) / H) * sp
      for (let k = k0; k <= k1; k++) { if (hid[k]) continue; const c = f(ids[k], xy[xc][0], xy[xc][1], e); if (c) { const i = ((k * nby + by) * nbx + bx) * 3; fg[i] = c[0]; fg[i + 1] = c[1]; fg[i + 2] = c[2] } }
    }
  }
  return { fg, nbx, nby }
}

/** Couleurs du champ pour le dessus (altitude du toit visible en chaque noeud) */
function topField(g: VolGrid, S: number, kv: Int8Array, topN: Float32Array, ids: string[], f: FieldFn, K: number): FieldGrid {
  const nb = S >> 2, fg = new Float32Array(K * nb * nb * 3).fill(NaN), node = (x: number, y: number) => Math.min(g.ny, Math.round((y / (S - 1)) * g.ny)) * (g.nx + 1) + Math.min(g.nx, Math.round((x / (S - 1)) * g.nx))
  for (let by = 0; by < nb; by++) for (let bx = 0; bx < nb; bx++) {
    const ks = new Set<number>(); for (const [dx, dy] of [[0, 0], [3, 0], [0, 3], [3, 3], [2, 2]]) { const k = kv[node(bx * BLK + dx, by * BLK + dy)]; if (k >= 0) ks.add(k) }
    const X = g.x0 + ((bx * BLK + 2) / (S - 1)) * g.nx * g.step, Y = g.y0 + ((by * BLK + 2) / (S - 1)) * g.ny * g.step, e = topN[node(bx * BLK + 2, by * BLK + 2)]
    ks.forEach((k) => { const c = f(ids[k], X, Y, e); if (c) { const i = ((k * nb + by) * nb + bx) * 3; fg[i] = c[0]; fg[i + 1] = c[1]; fg[i + 2] = c[2] } })
  }
  return { fg, nbx: nb, nby: nb }
}


// ---------- bloc ----------
const idxAt = (g: VolGrid, i: number, j: number) => j * (g.nx + 1) + i
function topElev(g: VolGrid, T: Float32Array, X: number, Y: number) { // altitude du toit visible (bilinéaire)
  const fx = Math.max(0, Math.min(g.nx - 1e-6, (X - g.x0) / g.step)), fy = Math.max(0, Math.min(g.ny - 1e-6, (Y - g.y0) / g.step)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j
  return T[idxAt(g, i, j)] * (1 - u) * (1 - v) + T[idxAt(g, i + 1, j)] * u * (1 - v) + T[idxAt(g, i, j + 1)] * (1 - u) * v + T[idxAt(g, i + 1, j + 1)] * u * v
}

type Tex = { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }
interface Job { mesh: THREE.Mesh; key: string; make: (stale: () => boolean) => Promise<Tex> }
interface Built { jobs: Job[]; group: THREE.Group; size: number; height: number; yFloor: number; yTop: number; labels: { name: string; v: THREE.Vector3 }[]; dispose: () => void }

function buildBlock(g: VolGrid, project: Project, pos: { s: Sondage; x: number; y: number }[], o: { ve: number; grass: boolean; water: boolean; ngf: boolean; hidden: Set<string>; field: FieldFn | null; figs: Record<string, FigMask | null>; cut?: number }): Built {
  const K = g.order.length, W_ = g.nx * g.step, D_ = g.ny * g.step, size = Math.max(W_, D_), x0 = g.x0, y0 = g.y0, cx = x0 + W_ / 2, cy = y0 + D_ / 2
  // découpe : le bloc est construit jusqu'à xc (et non masqué par un plan) : la face coupée est une vraie paroi, couches et champ compris
  const cut = Math.max(0.05, Math.min(1, o.cut ?? 1)), coupe = cut < 0.999, xc = x0 + W_ * cut, Wc = xc - x0
  /** altitude de l'interface k au point (X, Y), interpolée dans la maille */
  const sAt = (k: number, X: number, Y: number) => topElev(g, g.S[k], X, Y)
  // altitudes de référence
  let eMax = -1e9, eMin = 1e9; for (let n = 0; n < g.S[0].length; n++) { eMax = Math.max(eMax, g.S[0][n]); eMin = Math.min(eMin, g.S[K][n]) }
  const span = Math.max(1, eMax - eMin), zbase = eMin - 0.05 * span, jag = (X: number, Y: number) => zbase - span * (0.05 * fbm(X * 7 / size, Y * 7 / size, 3) + 0.015 * fbm(X * 25 / size, Y * 25 / size, 2))
  const V = (X: number, Y: number, e: number) => new THREE.Vector3(X - cx, (e - eMax) * o.ve, -(Y - cy))
  const layers: LayerSpec[] = g.order.map((id) => { const L = project.layers.find((l) => l.id === id); return { rgb: rgbOf(L?.color ?? '#b8a98a'), kind: kindOf(L?.name ?? ''), name: L?.name ?? '', fig: o.figs[id] ?? null } })
  const wpm = size / 150 // taille (m) d'un millimètre de figuré : environ 150 mm de motif sur la largeur du bloc
  const kLast = layers[K - 1]?.kind, hid = g.order.map((id) => o.hidden.has(id))
  // toit visible : première couche visible présente en chaque noeud (le bloc « descend » sous les couches masquées)
  const NN_ = (g.nx + 1) * (g.ny + 1), kv = new Int8Array(NN_), topN = new Float32Array(NN_)
  for (let n = 0; n < NN_; n++) { kv[n] = -1; for (let k = 0; k < K; k++) if (!hid[k] && g.S[k][n] - g.S[k + 1][n] > 0.02) { kv[n] = k; break } topN[n] = kv[n] >= 0 ? g.S[kv[n]][n] : g.S[K][n] }
  const allHidden = kv.every((q) => q < 0)
  const jobs: Job[] = [], group = new THREE.Group(), disposables: { dispose: () => void }[] = []
  const track = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x }

  // quatre parois : noeuds de la grille le long de l'arête, direction vers l'extérieur
  const y1 = y0 + D_
  const edges: { a: [number, number]; b: [number, number]; out: [number, number]; nette?: boolean }[] = [
    { a: [x0, y0], b: [xc, y0], out: [0, -1] },
    { a: [xc, y0], b: [xc, y1], out: [1, 0], nette: coupe }, // face coupée : plane (pas de bord irrégulier)
    { a: [xc, y1], b: [x0, y1], out: [0, 1] },
    { a: [x0, y1], b: [x0, y0], out: [-1, 0] },
  ]
  const wallFns = (e: typeof edges[number]) => {
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1])
    const at = (t: number) => ({ X: e.a[0] + (e.b[0] - e.a[0]) * t, Y: e.a[1] + (e.b[1] - e.a[1]) * t })
    const elev = (t: number) => { const p = at(t), E = new Float32Array(K + 1); for (let k = 0; k < K; k++) E[k] = sAt(k, p.X, p.Y); E[K] = jag(p.X, p.Y); for (let k = K - 1; k >= 1; k--) E[k] = Math.max(E[k], E[K] + (K - k) * 1e-4 * span); for (let k = 1; k < K; k++) E[k] = Math.min(E[k], E[k - 1]); return E }
    return { at, elev, len }
  }
  const RR = 110
  edges.forEach((e, wi) => {
    const { at, elev, len } = wallFns(e), Mc = Math.min(420, Math.max(8, Math.round(len / g.step) * 5))
    const make = async (stale: () => boolean) => {
      await tick(); if (stale()) throw STALE
      const K1 = K + 1, cols = new Float32Array(TEXW * K1), xy: [number, number][] = []
      for (let c = 0; c < TEXW; c++) { const t = c / (TEXW - 1), p = at(t); cols.set(elev(t), c * K1); xy.push([p.X, p.Y]) }
      const field = o.field ? wallField(cols, xy, K, hid, g.order, o.field) : null
      const out = await paintAsync({ type: 'wall', input: { W: TEXW, H: TEXH, K, cols, layers: layers.map((l) => ({ rgb: l.rgb, kind: l.kind, fig: l.fig })), hidden: hid, turf: o.grass, field, mm: { du: len / (TEXW - 1) / wpm, e0: eMax, ve: o.ve, m: wpm } } }, stale)
      return toTex(out, TEXW, TEXH)
    }
    const pos3 = new Float32Array((Mc + 1) * (RR + 1) * 3), uv = new Float32Array((Mc + 1) * (RR + 1) * 2), idx: number[] = []
    for (let c = 0; c <= Mc; c++) {
      const t = c / Mc, E = elev(t), p = at(t), wnd = sm(Math.min(1, t / 0.035)) * sm(Math.min(1, (1 - t) / 0.035)), sp = E[0] - E[K]
      for (let r = 0; r <= RR; r++) {
        const v = r / RR, ev = E[0] - v * sp
        const deep = ev < E[K - 1] ? 1 + (kLast === 'roche' ? 6 : 2.2) * Math.min(1, (E[K - 1] - ev) / (0.25 * span)) : 1
        const d = e.nette ? 0 : (fbm(t * len * 14 / size + wi * 9, (ev - eMax) * 8 / span, 3) - 0.5) * 2 * 0.004 * size * deep * wnd
        const q = V(p.X + e.out[0] * d, p.Y + e.out[1] * d, ev), n = (r * (Mc + 1) + c) * 3
        pos3[n] = q.x; pos3[n + 1] = q.y; pos3[n + 2] = q.z
        uv[(r * (Mc + 1) + c) * 2] = t; uv[(r * (Mc + 1) + c) * 2 + 1] = 1 - v
        if (c < Mc && r < RR) { const a = r * (Mc + 1) + c, b = a + 1, cc = a + Mc + 1, dd = cc + 1; idx.push(a, cc, b, b, cc, dd) }
      }
    }
    const geo = track(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(pos3, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
    const mat = track(new THREE.MeshStandardMaterial({ color: 0xd9d2c3, bumpScale: 2.2, roughness: 0.96, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 }))
    const mesh = new THREE.Mesh(geo, mat); mesh.name = e.nette ? 'Face coupée' : ['Paroi sud', 'Paroi est', 'Paroi nord', 'Paroi ouest'][wi]; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); jobs.push({ mesh, key: 'w' + wi, make })
  })

  // dessus : relief doux, estompé près des bords pour rester collé aux parois
  const RT = Math.min(220, Math.max(g.nx, g.ny) * 3), nxT = Math.max(2, Math.round(RT * Wc / size)), nyT = Math.round(RT * D_ / size)
  const tp = new Float32Array((nxT + 1) * (nyT + 1) * 3), tu = new Float32Array((nxT + 1) * (nyT + 1) * 2), ti: number[] = []
  for (let j = 0; j <= nyT; j++) for (let i = 0; i <= nxT; i++) {
    const X = x0 + (i / nxT) * Wc, Y = y0 + (j / nyT) * D_, bx = Math.min(X - x0, xc - X) / W_, by = Math.min(j, nyT - j) / nyT, wnd = sm(Math.min(1, Math.min(bx, by) / 0.03))
    const relief = ((fbm(X * 9 / size, Y * 9 / size, 4) - 0.5) * 0.9 + (vn(X * 60 / size, Y * 60 / size) - 0.5) * 0.12) * span * 0.035 * wnd
    const q = V(X, Y, topElev(g, topN, X, Y) + relief), n = (j * (nxT + 1) + i) * 3
    tp[n] = q.x; tp[n + 1] = q.y; tp[n + 2] = q.z; tu[(j * (nxT + 1) + i) * 2] = (X - x0) / W_; tu[(j * (nxT + 1) + i) * 2 + 1] = j / nyT
    if (i < nxT && j < nyT) { const a = j * (nxT + 1) + i, b = a + 1, c = a + nxT + 1, d = c + 1; ti.push(a, c, b, b, c, d) }
  }
  const tg = track(new THREE.BufferGeometry()); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(tu, 2)); tg.setIndex(ti); tg.computeVertexNormals()
  const tm = track(new THREE.MeshStandardMaterial({ color: 0xcfd6c0, bumpScale: 3, roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 }))
  const top = new THREE.Mesh(tg, tm); top.name = 'Dessus'; top.castShadow = true; top.receiveShadow = true; if (!allHidden) { group.add(top); jobs.unshift({ mesh: top, key: 't', make: async (stale: () => boolean) => { await tick(); if (stale()) throw STALE; const S = 768, field = o.field ? topField(g, S, kv, topN, g.order, o.field, K) : null; return toTex(await paintAsync({ type: 'top', input: { S, nx: g.nx, ny: g.ny, kv, layers: layers.map((l) => ({ rgb: l.rgb, kind: l.kind, fig: l.fig })), grass: o.grass, field, mm: { du: W_ / (S - 1) / wpm, dv: D_ / (S - 1) / wpm } } }, stale), S, S) } }) } // le dessus d'abord : c'est le plus visible

  // fond du bloc (jamais vu d'en dessous, mais ferme le volume)
  const bg = track(new THREE.PlaneGeometry(Wc, D_)); bg.rotateX(Math.PI / 2)
  const bot = new THREE.Mesh(bg, track(new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 1 }))); bot.position.set((x0 + xc) / 2 - cx, (zbase - 0.03 * span - eMax) * o.ve, 0); bot.name = 'Fond'; group.add(bot)

  // nappe : plan translucide à l'altitude moyenne
  if (o.water) {
    const hs = pos.filter((p) => ok(p.s.nappe)).map((p) => (o.ngf && ok(p.s.zt) ? (p.s.zt as number) : 0) - (p.s.nappe as number))
    if (hs.length) { const h = hs.reduce((a, b) => a + b, 0) / hs.length, wg = track(new THREE.PlaneGeometry(Wc * 1.002, D_ * 1.002)); wg.rotateX(-Math.PI / 2); const wm = new THREE.Mesh(wg, track(new THREE.MeshStandardMaterial({ color: 0x3b82c4, transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0.1, depthWrite: false }))); wm.position.set((x0 + xc) / 2 - cx, (h - eMax) * o.ve, 0); wm.name = 'Nappe'; group.add(wm) }
  }

  // sondages : tubes blancs dépassant du sol
  const labels: { name: string; v: THREE.Vector3 }[] = []
  const hp = size * 0.05
  pos.forEach((p) => {
    if (p.x > xc + 1e-6) return // sondage dans la partie retirée par la découpe
    const e0 = topElev(g, topN, p.x, p.y), base = V(p.x, p.y, e0), pz = ok(p.s.nappe) && (p.s.equip?.tubes.length ?? 0) > 0
    const cg = track(new THREE.CylinderGeometry(size * 0.0045, size * 0.0045, hp, 14)), cm = track(new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.5 }))
    const m = new THREE.Mesh(cg, cm); m.position.set(base.x, base.y + hp / 2 - size * 0.003, base.z); m.castShadow = true; m.name = 'Sondage ' + p.s.name; group.add(m)
    const kg = track(new THREE.CylinderGeometry(size * 0.0055, size * 0.0055, size * 0.007, 14)), km = track(new THREE.MeshStandardMaterial({ color: pz ? 0x2563eb : 0x6b7280, roughness: 0.6 }))
    const cap = new THREE.Mesh(kg, km); cap.position.set(base.x, base.y + hp - size * 0.001, base.z); cap.castShadow = true; cap.name = 'Tête ' + p.s.name; group.add(cap)
    labels.push({ name: p.s.name, v: new THREE.Vector3(base.x, base.y + hp + size * 0.012, base.z) })
  })
  const yFloor = (zbase - 0.03 * span - eMax) * o.ve - size * 0.002
  return { jobs, group, size, height: (eMax - zbase) * o.ve, yFloor, yTop: 0, labels, dispose: () => disposables.forEach((d) => d.dispose()) }
}

// identifiants stables d'objets (clé du cache de textures)
const ids = new WeakMap<object, number>(); let idn = 0
const idOf = (o: object | null) => (o ? ids.get(o) ?? (ids.set(o, ++idn), idn) : 0)

export default function VolumeReal({ project, list, opt, cfg, api }: { project: Project; list: Sondage[]; opt?: ParamOpt; cfg: IsoCfg; api: React.MutableRefObject<SceneApi | null> }) {
  const mount = React.useRef<HTMLDivElement>(null), labelBox = React.useRef<HTMLDivElement>(null)
  const cfg_ = React.useRef(cfg); cfg_.current = cfg
  const st = React.useRef<{ renderer?: THREE.WebGLRenderer; scene?: THREE.Scene; cam?: THREE.PerspectiveCamera; ctl?: OrbitControls; sun?: THREE.DirectionalLight; floor?: THREE.Mesh; built?: Built; render?: () => void; placed?: boolean; els?: HTMLElement[]; lastView?: 'iso' | 'front' | 'side' | 'top'; touched?: boolean }>({})
  const pos = React.useMemo(() => list.map((s) => ({ s, ...posOf(project, s) })), [project, list])
  const vol = React.useMemo(() => buildVolumes({ project, list, xy: pos, ngf: cfg.ngf, res: 64 }), [project.sondages, project.layers, list, pos, cfg.ngf]) // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = React.useState(true)
  const texCache = React.useRef<{ key: string; m: Map<string, Tex> }>({ key: '', m: new Map() })
  // champ du paramètre : même échantillonneur et même palette que la 3D WebGL existante
  const log = !!opt?.param.log, bands = cfg.fmode === 'bands', nl = Math.max(3, cfg.nlev)
  const filt = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const range = React.useMemo(() => { if (!opt || cfg.vcol !== 'param') return null; const v = list.flatMap((s) => pointsOf(project, s, opt, 0.5, filt)).map((p: Pt) => p.v); return v.length ? { lo: Math.min(...v), hi: Math.max(...v) } : null }, [project, list, opt, filt, cfg.vcol])
  const field = React.useMemo<FieldFn | null>(() => {
    if (!vol || !opt || cfg.vcol !== 'param' || !range) return null
    const byLayer = cfg.vfield === 'layer', allPts = list.map((s) => pointsOf(project, s, opt, 0.5))
    const prof = list.map((s, i) => {
      const z0 = cfg.ngf && ok(s.zt) ? (s.zt as number) : 0, m = new Map<string, { e: number; v: number }[]>(), st = [...s.strata].sort((a, b) => a.top - b.top)
      allPts[i].forEach((p) => { const t = byLayer ? st.find((q) => p.z >= q.top && p.z <= q.base) : null; if (byLayer && !t) return; const k = t ? t.layerId : '*'; const arr = m.get(k) ?? []; arr.push({ e: z0 - p.z, v: p.v }); m.set(k, arr) })
      m.forEach((arr) => arr.sort((a, b) => b.e - a.e)); return m
    })
    const f = fieldSampler(pos.map((p) => [p.x, p.y]), prof, byLayer ? Math.max(0.5, cfg.fdist) : Infinity, log)
    return (id, x, y, e) => { const v = f(byLayer ? id : '*', x, y, e); return v === null ? null : colorOf(v, range.lo, range.hi, log, bands, nl) }
  }, [vol, opt, cfg.vcol, cfg.vfield, cfg.ngf, cfg.fdist, list, project, pos, log, range, bands, nl, cfg.pal, cfg.palRev])
  const hiddenKey = cfg.volHide.join('|')
  // figurés des couches (ceux des coupes), chargés avant de dessiner le bloc
  const lit = useUI((s) => s.cp.lit)
  const [figs, setFigs] = React.useState<Record<string, FigMask | null> | null>(null)
  React.useEffect(() => {
    let live = true
    void Promise.all(project.layers.map(async (l) => { const k = figKeyOf(lit, project.layers, l.id); return [l.id, k ? await figMask(k) : null] as const }))
      .then((r) => { if (live) setFigs(Object.fromEntries(r)) })
    return () => { live = false }
  }, [project.layers, lit])

  // scène, caméra, lumières, sol : créés une fois
  React.useEffect(() => {
    const el = mount.current!, w = el.clientWidth, h = el.clientHeight
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(w, h)
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15
    el.appendChild(renderer.domElement)
    const BG = new THREE.Color('#e9edf2'), scene = new THREE.Scene(); scene.background = BG
    const cam = new THREE.PerspectiveCamera(32, w / h, 0.1, 5000)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d0da, 1.7))
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5
    scene.add(sun, sun.target)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({ color: 0xeceff3, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)
    const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = false; ctl.maxPolarAngle = Math.PI / 2 - 0.02
    const render = () => {
      renderer.render(scene, cam)
      const box = labelBox.current, S = st.current
      if (box && S.built && S.els) { const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight; S.built.labels.forEach((l, i) => { const e = S.els![i]; if (!e) return; const p = l.v.clone().project(cam); const vis = p.z < 1; e.style.display = vis ? '' : 'none'; e.style.transform = `translate(${((p.x + 1) / 2) * W}px,${((1 - p.y) / 2) * H}px) translate(-50%,-100%)` }) }
    }
    ctl.addEventListener('change', render); ctl.addEventListener('start', () => { st.current.touched = true })
    const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); if (!st.current.touched && st.current.lastView && api.current) api.current.view(st.current.lastView); else render() }); ro.observe(el)
    st.current = { renderer, scene, cam, ctl, sun, floor, render }
    api.current = {
      view: (k) => {
        const S = st.current, b = S.built; if (!S.cam || !S.ctl || !b) return
        S.lastView = k
        const cam = S.cam, h = b.size / 2, y0 = b.yTop - b.height, y1 = b.yTop + b.size * 0.12 // sous la base, au-dessus des tubes et de leurs noms
        const pts: THREE.Vector3[] = []; for (const x of [-h, h]) for (const y of [y0, y1]) for (const z of [-h, h]) pts.push(new THREE.Vector3(x, y, z))
        const dir = new THREE.Vector3(...({ iso: [0.78, 0.62, 1.0], front: [0, 0.2, 1], side: [-1, 0.2, 0], top: [0, 1, 0.001] } as const)[k]).normalize()
        const ext = (tgt: THREE.Vector3, d: number) => { cam.position.copy(tgt).addScaledVector(dir, d); cam.lookAt(tgt); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let x0 = 9, x1 = -9, ya = 9, yb = -9; pts.forEach((p) => { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); ya = Math.min(ya, q.y); yb = Math.max(yb, q.y) }); return { x0, x1, ya, yb } }
        const tgt = new THREE.Vector3(0, (y0 + y1) / 2, 0)
        for (let pass = 0; pass < 2; pass++) { // distance qui remplit 92 % de la vue, puis recentrage du point visé
          let lo = b.size * 0.4, hi = b.size * 14
          for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2, e = ext(tgt, mid); if (Math.max(Math.abs(e.x0), Math.abs(e.x1), Math.abs(e.ya), Math.abs(e.yb)) > 0.92) lo = mid; else hi = mid }
          const d = hi, e = ext(tgt, d), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), th = Math.tan((cam.fov * Math.PI) / 360) * d
          tgt.addScaledVector(right, ((e.x0 + e.x1) / 2) * th * cam.aspect).addScaledVector(up, ((e.ya + e.yb) / 2) * th)
          if (pass === 1) ext(tgt, d)
        }
        S.ctl.target.copy(tgt); S.ctl.update(); S.render?.()
      },
      png: () => { st.current.render?.(); return st.current.renderer?.domElement.toDataURL('image/png') ?? null },
      glb: async () => {
        const b = st.current.built; if (!b) return null
        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')
        // échelle réelle (l'exagération verticale est retirée) ; textures des parois et du dessus comprises
        const g = b.group.clone(); g.scale.set(1, 1 / cfg_.current.ve, 1); g.name = 'Bloc géologique'
        g.userData = { exageration_retiree: cfg_.current.ve, decoupe_pct: cfg_.current.vcut ?? 100, unite: 'm' }
        const out = await new GLTFExporter().parseAsync(g, { binary: true })
        return new Blob([out as ArrayBuffer], { type: 'model/gltf-binary' })
      },
    }
    return () => { shutdownPool(); texCache.current.m.forEach((t) => { t.map.dispose(); t.bump.dispose() }); texCache.current.m = new Map(); ro.disconnect(); ctl.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); st.current = {}; api.current = null }
  }, [])

  // bloc : reconstruit quand les données ou les réglages changent
  React.useEffect(() => {
    const S = st.current
    if (!S.scene || !vol || !figs) return
    setBusy(true); let dead = false
    const id = window.setTimeout(() => { // laisse l'écran se peindre avant le calcul des textures
      S.built?.dispose(); if (S.built) S.scene!.remove(S.built.group)
      const b = buildBlock(vol.grid, project, pos, { ve: cfg.ve, grass: cfg.vgrass, water: cfg.wSurf, ngf: cfg.ngf, hidden: new Set(cfg.volHide), field, figs, cut: (cfg.vcut ?? 100) / 100 })
      S.scene!.add(b.group); S.built = b
      // sol et lumière à la taille du bloc
      S.floor!.scale.setScalar(b.size * 7); S.floor!.position.y = b.yFloor
      S.scene!.fog = new THREE.Fog('#e9edf2', b.size * 5, b.size * 8)
      const f = b.size * 1.5; S.sun!.position.set(-b.size * 1.0, b.size * 2.0, b.size * 1.1); const cm = S.sun!.shadow.camera; cm.left = -f; cm.right = f; cm.top = f; cm.bottom = -f; cm.near = 0.1; cm.far = b.size * 8; cm.updateProjectionMatrix()
      S.cam!.far = b.size * 40; S.cam!.updateProjectionMatrix()
      // étiquettes
      const box = labelBox.current; if (box) { box.innerHTML = ''; S.els = []; if (cfg.names) b.labels.forEach((l) => { const d = document.createElement('div'); d.textContent = l.name; d.style.cssText = 'position:absolute;left:0;top:0;font:600 11px Inter,system-ui,sans-serif;color:#111827;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff;white-space:nowrap'; box.appendChild(d); S.els!.push(d) }) }
      if (!S.placed) { S.placed = true; api.current?.view('iso') } else S.render?.()
      // textures : réutilisées tant que les données, les couches visibles, le champ et le terrain ne changent pas ; sinon dessinées pièce par pièce
      const key = `${idOf(vol)}|${idOf(field)}|${idOf(figs)}|${hiddenKey}|${cfg.vgrass}|${cfg.ngf}|${cfg.ve}|${cfg.vcut ?? 100}`, C = texCache.current
      C.key = key
      const stale = () => dead
      const pend = b.jobs.map((j) => { // tout est lancé d'un coup : les Workers dessinent en parallèle, le dessus passe en premier
        const ck = key + '#' + j.key, hit = C.m.get(ck)
        if (hit) { C.m.delete(ck); C.m.set(ck, hit); return Promise.resolve(hit) } // plus récent
        return j.make(stale).then((t) => {
          C.m.set(ck, t)
          while (C.m.size > 24) { const o = C.m.keys().next().value as string, v = C.m.get(o)!; if (v === t) break; v.map.dispose(); v.bump.dispose(); C.m.delete(o) } // on garde les 24 textures les plus récentes (≈ 4 combinaisons de couches)
          return t
        })
      })
      void (async () => {
        for (let q = 0; q < b.jobs.length; q++) {
          let t: Tex; try { t = await pend[q] } catch { return } // texturage abandonné (nouvelle demande ou fermeture)
          if (dead) return
          const mat = b.jobs[q].mesh.material as THREE.MeshStandardMaterial; mat.map = t.map; mat.bumpMap = t.bump; mat.color.set(0xffffff); mat.needsUpdate = true; S.render?.()
        }
        if (!dead) setBusy(false)
      })()
    }, 30)
    return () => { dead = true; window.clearTimeout(id) }
  }, [vol, project.layers, cfg.ve, cfg.vgrass, cfg.wSurf, cfg.names, cfg.ngf, pos, field, hiddenKey, figs, cfg.vcut]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-[calc(100%-1.75rem)] min-h-[460px] w-full overflow-hidden rounded-xl border bg-[#e9edf2]">
      <div ref={mount} className="absolute inset-0" />
      <div ref={labelBox} className="pointer-events-none absolute inset-0 overflow-hidden" />
      {!vol && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Pas assez de couches pour construire le bloc.</div>}
      {field && opt && range && <div className="absolute bottom-3 right-3 rounded-lg border bg-card/90 p-2 shadow-sm backdrop-blur"><Legend opt={opt} lo={range.lo} hi={range.hi} log={log} bands={bands} n={nl} /></div>}
      {busy && vol && <div className="absolute left-3 top-3 rounded-md bg-background/85 px-2 py-1 text-xs text-muted-foreground shadow-sm" role="status">Texturage du bloc…</div>}
      <div className="pointer-events-none absolute right-3 top-2 text-[10px] text-muted-foreground">Rendu réaliste · exagération ×{cfg.ve} · glisser : tourner · Maj+glisser : déplacer · molette : zoom</div>
    </div>
  )
}
