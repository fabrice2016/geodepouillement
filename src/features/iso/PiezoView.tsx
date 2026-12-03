import * as React from 'react'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import type { Project, Sondage } from '@/core/types'
import { fmtNum } from '@/lib/utils'
import { isolines, planGrid } from './field'

/** Isopièzes : niveau de la nappe (m NGF si les cotes sont connues, sinon m/TN) interpolé dans le plan, courbes de niveau et sens d'écoulement */
export interface PiezoInfo { n: number; ngf: boolean; i: number | null; az: number | null; lo: number; hi: number }
export const PiezoView = React.forwardRef<SVGSVGElement, { project: Project; list: Sondage[]; fitW?: number; fitH?: number }>(function PiezoView({ project, list, fitW, fitH }, ref) {
  const W = fitW ? Math.max(480, fitW) : 940, H = fitH ? Math.max(320, fitH) : 640, M = 70
  const withW = list.filter((s) => ok(s.nappe))
  const ngf = withW.length > 0 && withW.every((s) => ok(s.zt))
  const P = withW.map((s) => ({ s, ...posOf(project, s), h: ngf ? (s.zt as number) - (s.nappe as number) : -(s.nappe as number) }))
  const allP = list.map((s) => ({ s, ...posOf(project, s) }))
  const xs = allP.map((p) => p.x), ys = allP.map((p) => p.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const sc = Math.min((W - 2 * M - 40) / ((x1 - x0) || 1), (H - 2 * M) / ((y1 - y0) || 1))
  const X = (x: number) => M + (x - x0) * sc, Y = (y: number) => H - M - (y - y0) * sc
  const grid = React.useMemo(() => planGrid(P.map((p) => ({ x: p.x, y: p.y, v: p.h })), { log: false, cell: Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 110) }), [P.map((p) => `${p.s.id}${p.h}`).join(','), x0, x1, y0, y1]) // eslint-disable-line react-hooks/exhaustive-deps
  const hs = P.map((p) => p.h), lo = Math.min(...hs), hi = Math.max(...hs)
  const range = hi - lo
  const step = range <= 0 ? 1 : [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10].find((s) => range / s <= 12) ?? 10
  const levels: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) levels.push(+v.toFixed(6))
  const gw = grid ? (grid.x1 - grid.x0) * sc : 0, gh = grid ? (grid.y1 - grid.y0) * sc : 0
  const iso = grid ? isolines(grid.vals, grid.nx, grid.ny, levels, gw / grid.nx, gh / grid.ny) : []
  // plan moyen h = a·x + b·y + c (moindres carrés) : gradient et sens d'écoulement (opposé au gradient)
  const fit = (() => {
    if (P.length < 3) return null
    const n = P.length, mx = P.reduce((a, p) => a + p.x, 0) / n, my = P.reduce((a, p) => a + p.y, 0) / n, mh = P.reduce((a, p) => a + p.h, 0) / n
    let sxx = 0, sxy = 0, syy = 0, sxh = 0, syh = 0
    P.forEach((p) => { const dx = p.x - mx, dy = p.y - my, dh = p.h - mh; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; sxh += dx * dh; syh += dy * dh })
    const det = sxx * syy - sxy * sxy
    if (Math.abs(det) < 1e-9) return null
    const a = (sxh * syy - syh * sxy) / det, b = (syh * sxx - sxh * sxy) / det
    const g = Math.hypot(a, b)
    return g > 1e-9 ? { i: g, az: (Math.atan2(-a, -b) * 180 / Math.PI + 360) % 360, dx: -a / g, dy: -b / g } : { i: 0, az: null as number | null, dx: 0, dy: 0 }
  })()
  const dirOf = (az: number) => ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'][Math.round(az / 45) % 8]
  if (P.length < 3) return <div className="flex h-48 w-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Il faut au moins 3 sondages avec un niveau de nappe renseigné (page Sondages & strates) pour tracer des isopièzes. {withW.length} sur {list.length} actuellement.</div>
  const col = (v: number) => { const t = range > 0 ? (v - lo) / range : 0.5; const a = [186, 230, 253], b = [30, 64, 175]; return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * t)).join(',')})` }
  const cx = W - 100, cy = 70
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Isopièzes de la nappe" className="max-w-none bg-card">
      {grid && <g transform={`translate(${X(grid.x0)},${Y(grid.y1)})`}>{iso.map((l) => <g key={l.level}><path d={l.d} fill="none" stroke="#1d4ed8" strokeWidth={l.level % (step * 5) < 1e-6 ? 1.8 : 1} />{l.lab && <text x={l.lab[0]} y={l.lab[1]} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="hsl(var(--foreground))" stroke="hsl(var(--card))" strokeWidth={2.5} paintOrder="stroke">{fmtNum(l.level, step < 0.1 ? 2 : step < 1 ? 1 : 0)}</text>}</g>)}</g>}
      {allP.filter((p) => !ok(p.s.nappe)).map((p) => <g key={p.s.id}><circle cx={X(p.x)} cy={Y(p.y)} r={4} fill="none" stroke="hsl(var(--muted-foreground))" strokeDasharray="2 2" /><text x={X(p.x) + 7} y={Y(p.y) - 5} fontSize={9.5} fill="hsl(var(--muted-foreground))">{p.s.name}</text><title>{`${p.s.name} : pas de niveau de nappe`}</title></g>)}
      {P.map((p) => <g key={p.s.id}><circle cx={X(p.x)} cy={Y(p.y)} r={5.5} fill={col(p.h)} stroke="hsl(var(--foreground))" strokeWidth={1.2}><title>{`${p.s.name} : ${fmtNum(p.h, 2)} ${ngf ? 'm NGF' : 'm (sous le TN)'} · nappe à ${fmtNum(p.s.nappe as number, 2)} m/TN`}</title></circle>
        <text x={X(p.x) + 8} y={Y(p.y) - 6} fontSize={10} fontWeight={600} fill="hsl(var(--foreground))" stroke="hsl(var(--card))" strokeWidth={2.5} paintOrder="stroke">{p.s.name} · {fmtNum(p.h, 2)}</text></g>)}
      {fit && fit.az !== null && (() => { const L = Math.min(W, H) * 0.12, ux = fit.dx, uy = -fit.dy, x = cx, y = cy + 60; return <g stroke="#0f766e" fill="#0f766e" strokeWidth={2.4}><line x1={x - ux * L / 2} y1={y - uy * L / 2} x2={x + ux * L / 2} y2={y + uy * L / 2} /><path d={`M${x + ux * L / 2} ${y + uy * L / 2}l${(-ux * 11 + uy * 6).toFixed(1)} ${(-uy * 11 - ux * 6).toFixed(1)}l${(-uy * 12).toFixed(1)} ${(ux * 12).toFixed(1)}z`} /></g> })()}
      <text x={16} y={22} fontSize={12} fontWeight={600} fill="hsl(var(--muted-foreground))">Isopièzes · {ngf ? 'niveau de nappe (m NGF)' : 'niveau de nappe (m, sous le TN : cotes des têtes de sondage non renseignées)'} · équidistance {fmtNum(step, step < 1 ? 2 : 0)} m</text>
      <text x={16} y={40} fontSize={11} fill="hsl(var(--muted-foreground))">{P.length} sondage(s) avec nappe · de {fmtNum(lo, 2)} à {fmtNum(hi, 2)}{fit && fit.az !== null ? ` · gradient moyen i ≈ ${fmtNum(fit.i * 100, 2)} % · écoulement vers ${dirOf(fit.az)} (${fmtNum(fit.az, 0)}°)` : ''}</text>
      {fit && fit.az !== null && <text x={cx} y={cy + 30} textAnchor="middle" fontSize={10} fontWeight={600} fill="#0f766e">écoulement</text>}
      <text x={M} y={H - 12} fontSize={9} fill="hsl(var(--muted-foreground))">{`${fmtNum(x1 - x0, 0)} m × ${fmtNum(y1 - y0, 0)} m`}</text>
    </svg>
  )
})
