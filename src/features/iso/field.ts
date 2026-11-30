import { CATALOG, paramsOf, pv } from '@/core/catalog'
import { ok } from '@/core/geocore'
import type { Param, Project, Sondage } from '@/core/types'

export interface ParamOpt { id: string; test: string; param: Param; label: string; unit: string; n: number }
export interface Pt { z: number; v: number }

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
export function pointsOf(project: Project, sd: Sondage, o: ParamOpt, bin = 0.5): Pt[] {
  const raw: Pt[] = []
  for (const r of sd.data[o.test] ?? []) {
    const v = pv(o.test, o.param, r, { proj: project, sd })
    if (ok(v)) raw.push({ z: r.z, v })
  }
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

const STOPS = ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725']
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const STOP_RGB = STOPS.map(hex)
/** Palette continue (viridis) : t ∈ [0 ; 1] */
export function ramp(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t)) * (STOP_RGB.length - 1)
  const i = Math.min(STOP_RGB.length - 2, Math.floor(x))
  const f = x - i
  return [0, 1, 2].map((k) => Math.round(STOP_RGB[i][k] + f * (STOP_RGB[i + 1][k] - STOP_RGB[i][k]))) as [number, number, number]
}
export const rampCss = (t: number) => { const [r, g, b] = ramp(t); return `rgb(${r},${g},${b})` }

export interface FieldIn {
  xs: number[]            // abscisse (m) de chaque colonne
  depth: number[]         // profondeur max de chaque colonne
  pts: Pt[][]             // valeurs de chaque colonne
}
export interface Field { w: number; h: number; vals: Float32Array; min: number; max: number }

/** Interpolation (pondération inverse de la distance, anisotropie verticale) sur une grille x–z, restreinte à l'enveloppe des sondages */
export function buildField(f: FieldIn, o: { x0: number; x1: number; zmax: number; nx: number; nz: number; rz: number; rxFactor: number; log?: boolean }): Field {
  const { x0, x1, zmax, nx, nz, rz, rxFactor } = o
  const spacing = f.xs.length > 1 ? (f.xs[f.xs.length - 1] - f.xs[0]) / (f.xs.length - 1) : 1
  const rx = Math.max(1e-6, spacing * rxFactor)
  const P: { x: number; z: number; v: number }[] = []
  f.pts.forEach((arr, i) => arr.forEach((p) => P.push({ x: f.xs[i], z: p.z, v: o.log ? Math.log10(Math.max(p.v, 1e-12)) : p.v })))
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
    for (let iz = 0; iz < nz; iz++) {
      const z = ((iz + 0.5) / nz) * zmax
      if (z > dmax) continue
      let sw = 0, sv = 0, near = Infinity
      for (const p of P) {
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
