import { CURVES, paramsOf, pv, type Curve } from '@/core/catalog'
import { ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'

export interface CurveData { c: Curve; pts: { z: number; v: number }[]; lo: number; hi: number; log: boolean; shape: string }
export const SHAPES = ['circle', 'square', 'diamond', 'tri', 'cross', 'plus']

const niceMax = (v: number) => {
  if (!(v > 0)) return 1
  const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e
}

/** Courbes d'un sondage (celles qui portent au moins une valeur), avec leur échelle ; les courbes d'un même groupe `sg` partagent l'échelle */
export function curvesFor(project: Project, sd: Sondage): CurveData[] {
  const raw = CURVES.map((c) => {
    const rows = sd.data[c.test.key] ?? []
    const P = paramsOf(c.test.key).find((p) => p.id === c.p.id) ?? c.p
    const pts = rows.map((r) => ({ z: r.z, v: pv(c.test.key, P, r, { proj: project, sd }) })).filter((q): q is { z: number; v: number } => ok(q.v))
    return { c, pts }
  }).filter((x) => x.pts.length)
  const bySg = new Map<string, number[]>()
  raw.forEach((x) => { const a = bySg.get(x.c.sg) || []; x.pts.forEach((p) => a.push(p.v)); bySg.set(x.c.sg, a) })
  const perTrack: Record<string, number> = {}
  return raw.map((x) => {
    const vals = bySg.get(x.c.sg)!
    const log = x.c.log && vals.every((v) => v > 0)
    const max = Math.max(...vals), min = Math.min(...vals)
    let lo: number, hi: number
    if (log) { lo = Math.pow(10, Math.floor(Math.log10(min))); hi = Math.pow(10, Math.ceil(Math.log10(max))); if (hi <= lo) hi = lo * 10 }
    else { lo = min < 0 ? -niceMax(-min) : 0; hi = niceMax(max) }
    const i = (perTrack[x.c.track] = (perTrack[x.c.track] || 0) + 1) - 1
    return { ...x, lo, hi, log, shape: SHAPES[i % SHAPES.length] }
  })
}

/** Remplace les couleurs CSS à variables par leurs valeurs calculées (export SVG autonome) */
export function resolveCssVars(svg: string): string {
  const cs = getComputedStyle(document.documentElement)
  return svg.replace(/hsl\(var\((--[a-z-]+)\)(?:\s*\/\s*([0-9.]+))?\)/g, (_m, v: string, a?: string) => {
    const val = cs.getPropertyValue(v).trim()
    return a ? `hsl(${val} / ${a})` : `hsl(${val})`
  })
}
