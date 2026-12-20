import { CATALOG, paramsOf, pv } from '@/core/catalog'
import { ok } from '@/core/geocore'
import type { Param, Project, Sondage } from '@/core/types'

export interface ParamOpt { id: string; test: string; param: Param; label: string; unit: string; n: number }
export interface Pt { z: number; v: number }
/** Filtre des valeurs : une couche (mesures situées dans ses strates) et/ou une tranche horizontale z ± h */
/** layer : identifiant d'une couche, ou plusieurs séparés par des virgules (toutes les couches d'une formation) */
export interface PtFilter { layer?: string; slice?: { z: number; h: number } }

/** Paramètres disposant de valeurs dans la liste de sondages */
export function paramOptions(project: Project, list: Sondage[]): ParamOpt[] {
  const out: ParamOpt[] = []
  for (const t of CATALOG) {
    for (const P of paramsOf(t.key)) {
      if (P.nostat || (P.derived && !P.tip && !P.plot && P.id !== 'N60' && P.id !== 'qt' && P.id !== 'cuC')) continue
      let n = 0
      for (const sd of list) for (const r of sd.data[t.key] ?? []) if (ok(pv(t.key, P, r, { proj: project, sd }))) n++
      if (n >= 3) out.push({ id: `${t.key}.${P.id}`, test: t.key, param: P, label: `${t.label} · ${P.l}`, unit: P.u, n })
    }
  }
  return out.sort((a, b) => b.n - a.n)
}

/** Valeurs d'un sondage, moyennées par tranches de `bin` mètres pour les profils continus */
export function pointsOf(project: Project, sd: Sondage, o: ParamOpt, bin = 0.5, f?: PtFilter): Pt[] {
  const raw: Pt[] = []
  const ids = f?.layer ? f.layer.split(',') : null
  const inL = ids ? sd.strata.filter((t) => ids.includes(t.layerId)) : null
  for (const r of sd.data[o.test] ?? []) {
    if (inL && !inL.some((t) => r.z >= t.top - 1e-9 && r.z <= t.base + 1e-9)) continue
    if (f?.slice && Math.abs(r.z - f.slice.z) > f.slice.h + 1e-9) continue
    const v = pv(o.test, o.param, r, { proj: project, sd })
    if (ok(v) && (!o.param.log || v > 0)) raw.push({ z: r.z, v })
  }
  if (!bin) return raw.sort((a, b) => a.z - b.z)
  if (raw.length <= 40) return raw
  const m = new Map<number, { z: number; v: number; n: number }>()
  for (const p of raw) {
    const k = Math.floor(p.z / bin)
    const c = m.get(k) ?? { z: 0, v: 0, n: 0 }
    c.z += p.z; c.v += p.v; c.n++
    m.set(k, c)
  }
  return [...m.values()].map((c) => ({ z: c.z / c.n, v: c.v / c.n })).sort((a, b) => a.z - b.z)
}

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
/** Palettes des iso-valeurs (des faibles aux fortes valeurs) */
export const PALETTES: Record<string, { l: string; stops: string[] }> = {
  classique: { l: 'Classique (bleu · jaune · orange)', stops: ['#2c7fb8', '#fae88c', '#d95f0e'] },
  spectral: { l: 'Arc-en-ciel nuancé', stops: ['#3b4cc0', '#3f7fd0', '#3ea6c8', '#5cc0a0', '#9fd37f', '#e4e57a', '#f9cf63', '#f7a04f', '#ec6a43', '#d23c3c', '#a2153e'] },
  turbo: { l: 'Arc-en-ciel vif (Turbo)', stops: ['#30123b', '#4145ab', '#4675ed', '#39a2fc', '#1bcfd4', '#24eca6', '#61fc6c', '#a4fc3b', '#d1e834', '#f3c63a', '#fe9b2d', '#f36315', '#d93806', '#b11901', '#7a0402'] },
  pastel: { l: 'Arc-en-ciel pastel', stops: ['#5b7fc7', '#6fa8dc', '#76c7c0', '#8fd19e', '#c5e17a', '#f6e27a', '#f9c27b', '#f49b7a', '#e57a8a', '#c47bb5'] },
  terre: { l: 'Terre et eau', stops: ['#1d4e89', '#2f7ab9', '#6aaed6', '#b7d9a8', '#f2e6a0', '#e0b55e', '#c27c3a', '#8c4a22', '#5a2a12'] },
  viridis: { l: 'Viridis (lisible daltoniens)', stops: ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725'] },
}
let CUR = PALETTES.spectral.stops.map(hex), REV = false
/** Choisit la palette utilisée par ramp() (appelé par la page Iso-valeurs avant le rendu) */
export function setPalette(key: string, rev = false) { CUR = (PALETTES[key] ?? PALETTES.spectral).stops.map(hex); REV = rev }
/** Palette continue : t ∈ [0 ; 1] */
export function ramp(t: number): [number, number, number] {
  let u = Math.max(0, Math.min(1, t)); if (REV) u = 1 - u
  const x = u * (CUR.length - 1)
  const i = Math.min(CUR.length - 2, Math.floor(x))
  const f = x - i
  return [0, 1, 2].map((k) => Math.round(CUR[i][k] + f * (CUR[i + 1][k] - CUR[i][k]))) as [number, number, number]
}
export const rampCss = (t: number) => { const [r, g, b] = ramp(t); return `rgb(${r},${g},${b})` }

export interface FieldIn {
  xs: number[]            // abscisse (m) de chaque colonne
  depth: number[]         // profondeur max de chaque colonne
  pts: Pt[][]             // valeurs de chaque colonne
}
export interface Field { w: number; h: number; vals: Float32Array; min: number; max: number }

/** Interpolation (pondération inverse de la distance, anisotropie verticale) sur une grille x–z, restreinte à l'enveloppe des sondages */
export function buildField(f: FieldIn, o: { x0: number; x1: number; zmax: number; nx: number; nz: number; rz: number; rxFactor: number; log?: boolean; lin?: boolean }): Field {
  const { x0, x1, zmax, nx, nz, rz, rxFactor } = o
  const spacing = f.xs.length > 1 ? (f.xs[f.xs.length - 1] - f.xs[0]) / (f.xs.length - 1) : 1
  const rx = Math.max(1e-6, spacing * rxFactor)
  const P: { x: number; z: number; v: number; c: number }[] = []
  f.pts.forEach((arr, i) => arr.forEach((p) => P.push({ x: f.xs[i], z: p.z, v: o.log ? Math.log10(Math.max(p.v, 1e-12)) : p.v, c: i })))
  const vals = new Float32Array(nx * nz).fill(NaN)
  let mn = Infinity, mx = -Infinity
  P.forEach((p) => { const v = o.log ? Math.pow(10, p.v) : p.v; mn = Math.min(mn, v); mx = Math.max(mx, v) })
  const depthAt = (x: number) => {
    const xs = f.xs
    if (x <= xs[0]) return f.depth[0]
    if (x >= xs[xs.length - 1]) return f.depth[xs.length - 1]
    let i = 0
    while (i < xs.length - 2 && x > xs[i + 1]) i++
    const t = (x - xs[i]) / (xs[i + 1] - xs[i] || 1)
    return f.depth[i] + t * (f.depth[i + 1] - f.depth[i])
  }
  for (let ix = 0; ix < nx; ix++) {
    const x = x0 + ((ix + 0.5) / nx) * (x1 - x0)
    const dmax = depthAt(x)
    let lo = -1
    if (o.lin && f.xs.length > 1) { lo = 0; while (lo < f.xs.length - 2 && x > f.xs[lo + 1]) lo++ }
    for (let iz = 0; iz < nz; iz++) {
      const z = ((iz + 0.5) / nz) * zmax
      if (z > dmax) continue
      let sw = 0, sv = 0, near = Infinity
      for (const p of P) {
        if (lo >= 0 && p.c !== lo && p.c !== lo + 1) continue
        const d2 = ((p.x - x) / rx) ** 2 + ((p.z - z) / rz) ** 2
        if (d2 < near) near = d2
        const w = 1 / (d2 + 0.02) ** 1.5
        sw += w; sv += w * p.v
      }
      if (near > 6) continue
      const v = sv / sw
      vals[iz * nx + ix] = o.log ? Math.pow(10, v) : v
    }
  }
  return { w: nx, h: nz, vals, min: mn, max: mx }
}

/** Valeur → t ∈ [0 ; 1] sur l'échelle (linéaire ou logarithmique) */
export const tOf = (v: number, lo: number, hi: number, log: boolean) => {
  const a = log ? Math.log10(lo) : lo, b = log ? Math.log10(hi) : hi
  return Math.max(0, Math.min(1, ((log ? Math.log10(Math.max(v, 1e-12)) : v) - a) / (b - a || 1)))
}
/** Valeur du niveau k/n de l'échelle */
export const levelAt = (k: number, n: number, lo: number, hi: number, log: boolean) => (log ? Math.pow(10, Math.log10(lo) + (k / n) * (Math.log10(hi) - Math.log10(lo))) : lo + (k / n) * (hi - lo))
/** Couleur d'une valeur selon le mode de rendu (dégradé continu ou bandes) */
export const colorOf = (v: number, lo: number, hi: number, log: boolean, bands: boolean, n: number): [number, number, number] => {
  let t = tOf(v, lo, hi, log)
  if (bands) t = (Math.min(n - 1, Math.floor(t * n)) + 0.5) / n
  return ramp(t)
}

/** Isolignes (marching squares) sur une grille régulière w×h ; renvoie, par niveau, un tracé SVG en coordonnées de grille × (sx, sy) et un point d'étiquette */
export function isolines(vals: ArrayLike<number>, w: number, h: number, levels: number[], sx: number, sy: number): { level: number; d: string; lab: [number, number] | null }[] {
  return levels.map((L) => {
    let d = '', lab: [number, number] | null = null, cnt = 0
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const a = j * w + i, v = [vals[a], vals[a + 1], vals[a + w + 1], vals[a + w]]
      if (v.some((x) => Number.isNaN(x))) continue
      const px = [i, i + 1, i + 1, i], py = [j, j, j + 1, j + 1], E: [number, number][] = []
      for (let e = 0; e < 4; e++) {
        const u = v[e], q = v[(e + 1) % 4]
        if ((u < L) === (q < L)) continue
        const t = (L - u) / (q - u)
        E.push([(px[e] + (px[(e + 1) % 4] - px[e]) * t + 0.5) * sx, (py[e] + (py[(e + 1) % 4] - py[e]) * t + 0.5) * sy])
      }
      const seg = (p: [number, number], q: [number, number]) => { d += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`; if (cnt++ % 60 === 0) lab = lab ?? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }
      if (E.length === 2) seg(E[0], E[1]); else if (E.length === 4) { seg(E[0], E[1]); seg(E[2], E[3]) }
    }
    return { level: L, d, lab }
  }).filter((x) => x.d)
}

/** Interpolation plane (IDW 1/d²) de valeurs ponctuelles sur une grille, masquée au-delà d'un seuil de distance */
export function planGrid(P: { x: number; y: number; v: number }[], o: { log: boolean; cell: number }) {
  const pts = P.map((p) => ({ ...p, v: o.log ? Math.log10(Math.max(p.v, 1e-12)) : p.v }))
  if (pts.length < 3) return null
  let nn = 0
  pts.forEach((p, i) => { let d = Infinity; pts.forEach((q, j) => { if (i !== j) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)) }); nn = Math.max(nn, d) })
  const thr = nn * 0.75 + 1, mg = thr * 0.5
  const x0 = Math.min(...pts.map((p) => p.x)) - mg, x1 = Math.max(...pts.map((p) => p.x)) + mg
  const y0 = Math.min(...pts.map((p) => p.y)) - mg, y1 = Math.max(...pts.map((p) => p.y)) + mg
  const nx = Math.min(180, Math.max(8, Math.ceil((x1 - x0) / o.cell))), ny = Math.min(180, Math.max(8, Math.ceil((y1 - y0) / o.cell)))
  const vals = new Float32Array(nx * ny).fill(NaN)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const gx = x0 + ((i + 0.5) / nx) * (x1 - x0), gy = y0 + ((j + 0.5) / ny) * (y1 - y0)
    let sw = 0, sv = 0, dm = Infinity, ex: number | null = null
    for (const p of pts) { const d2 = (p.x - gx) ** 2 + (p.y - gy) ** 2; if (d2 < dm) dm = d2; if (d2 < 1e-6) { ex = p.v; break } const w = 1 / d2; sw += w; sv += w * p.v }
    if (Math.sqrt(dm) > thr) continue
    const v = ex ?? sv / sw
    vals[j * nx + i] = o.log ? Math.pow(10, v) : v
  }
  return { vals, nx, ny, x0, x1, y0, y1 }
}

/** Segments d'isolignes (marching squares) en coordonnées de grille (centres de cellules) */
export function isoSegs(vals: ArrayLike<number>, w: number, h: number, L: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, v = [vals[a], vals[a + 1], vals[a + w + 1], vals[a + w]]
    if (v.some((x) => Number.isNaN(x))) continue
    const px = [i, i + 1, i + 1, i], py = [j, j, j + 1, j + 1], E: [number, number][] = []
    for (let e = 0; e < 4; e++) { const u = v[e], q = v[(e + 1) % 4]; if ((u < L) === (q < L)) continue; const t = (L - u) / (q - u); E.push([px[e] + (px[(e + 1) % 4] - px[e]) * t + 0.5, py[e] + (py[(e + 1) % 4] - py[e]) * t + 0.5]) }
    if (E.length === 2) out.push([...E[0], ...E[1]]); else if (E.length === 4) { out.push([...E[0], ...E[1]], [...E[2], ...E[3]]) }
  }
  return out
}
