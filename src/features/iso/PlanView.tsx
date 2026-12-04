import * as React from 'react'
import { ok } from '@/core/geocore'
import { convexHull, posOf } from '@/features/pages/Plan'
import { groupColor } from '@/core/calc'
import { canvasUrl, fmtV, SvgLegend, type ViewProps } from './shared'
import { colorOf, isolines, levelAt, planGrid, pointsOf, rampCss, tOf } from './field'

/** Plan d'iso-valeurs : valeur moyenne par sondage interpolée (IDW) dans le plan, bandes / surface continue / isolignes */
export const PlanView = React.memo(React.forwardRef<SVGSVGElement, ViewProps>(function PlanView({ project, list, opt, cfg, fitW, fitH }, ref) {
  const log = !!opt.param.log
  const W = fitW ? Math.max(480, fitW) : 940, H = fitH ? Math.max(320, fitH) : 640, M = 80
  const filt = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const P = React.useMemo(() => list.map((s) => {
    const pt = pointsOf(project, s, opt, 0.5, filt).map((p) => p.v)
    const v = pt.length ? (log ? Math.pow(10, pt.reduce((a, x) => a + Math.log10(x), 0) / pt.length) : pt.reduce((a, x) => a + x, 0) / pt.length) : null
    return { s, ...posOf(project, s), v, n: pt.length }
  }), [list, project, opt, filt, log])
  const have = P.filter((p) => p.v !== null) as (typeof P[number] & { v: number })[]
  const all = P.length ? P : []
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const sc = Math.min((W - 2 * M - 120) / ((x1 - x0) || 1), (H - 2 * M) / ((y1 - y0) || 1))
  const ox = Math.max(0, ((W - 2 * M - 120) - (x1 - x0) * sc) / 2) // centre le plan dans la largeur disponible
  const X = (x: number) => M + ox + (x - x0) * sc, Y = (y: number) => H - M - (y - y0) * sc
  const grid = React.useMemo(() => planGrid(have.map((p) => ({ x: p.x, y: p.y, v: p.v })), { log, cell: Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 110) }), [have.map((p) => `${p.s.id}${p.v}`).join(','), log]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = Math.max(3, cfg.nlev)
  const vs = have.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs)
  const bands = cfg.cmode === 'bands'
  const img = React.useMemo(() => {
    if (!grid || cfg.cmode === 'lines') return ''
    return canvasUrl((ctx) => { const im = ctx.createImageData(grid.nx, grid.ny); for (let i = 0; i < grid.vals.length; i++) { const v = grid.vals[i]; if (Number.isNaN(v)) continue; const [r, g, b] = colorOf(v, lo, hi, log, bands, n); im.data.set([r, g, b, Math.round(cfg.fop * 255)], i * 4) } ctx.putImageData(im, 0, 0) }, grid.nx, grid.ny)
  }, [grid, cfg.cmode, cfg.fop, n, lo, hi, log, cfg.pal, cfg.palRev]) // eslint-disable-line react-hooks/exhaustive-deps
  const gw = grid ? (grid.x1 - grid.x0) * sc : 0, gh = grid ? (grid.y1 - grid.y0) * sc : 0
  const iso = React.useMemo(() => (grid ? isolines(grid.vals, grid.nx, grid.ny, Array.from({ length: n - 1 }, (_, k) => levelAt(k + 1, n, lo, hi, log)), gw / grid.nx, gh / grid.ny) : []), [grid, n, lo, hi, log, gw, gh])
  const groups = [...new Set(list.map((s) => s.grp).filter(Boolean))] as string[]
  const hulls = cfg.hulls ? groups.map((g) => ({ g, hull: convexHull(P.filter((p) => p.s.grp === g).map((p) => [X(p.x), Y(p.y)] as [number, number])) })).filter((h) => h.hull.length >= 3) : []
  if (have.length < 3) return <div className="flex h-48 w-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Il faut au moins 3 sondages avec une valeur pour ce paramètre{cfg.layer ? ' dans cette couche' : ''}{cfg.slice ? ' à cette profondeur (élargissez la tranche ±)' : ''}.</div>
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Plan d'iso-valeurs de ${opt.label}`} className="max-w-none bg-card">
      {img && grid && <image href={img} x={X(grid.x0)} y={Y(grid.y1)} width={gw} height={gh} preserveAspectRatio="none" />}
      {hulls.map(({ g, hull }) => <polygon key={g} points={hull.map((p) => p.join(',')).join(' ')} fill="none" stroke={groupColor(project, g)} strokeOpacity={0.7} strokeDasharray="5 3" />)}
      {grid && <g transform={`translate(${X(grid.x0)},${Y(grid.y1)})`}>{iso.map((l) => <g key={l.level}><path d={l.d} fill="none" stroke="hsl(var(--foreground) / 0.6)" strokeWidth={0.9} />{l.lab && <text x={l.lab[0]} y={l.lab[1]} textAnchor="middle" fontSize={9} fontWeight={700} fill="hsl(var(--foreground))" stroke="hsl(var(--card))" strokeWidth={2.5} paintOrder="stroke">{fmtV(l.level)}</text>}</g>)}</g>}
      {P.map((p) => (
        <g key={p.s.id}>
          <circle cx={X(p.x)} cy={Y(p.y)} r={5} fill={p.v === null ? 'hsl(var(--muted))' : rampCss(tOf(p.v, lo, hi, log))} stroke="hsl(var(--foreground))" strokeWidth={1.2}><title>{`${p.s.name}${p.v !== null ? ` · ${fmtV(p.v)} ${opt.unit} (${p.n} val.)` : ' · sans valeur'}`}</title></circle>
          {cfg.lab !== 'none' && <text x={X(p.x) + 8} y={Y(p.y) - 6} fontSize={10} fontWeight={600} fill="hsl(var(--foreground))" stroke="hsl(var(--card))" strokeWidth={2.5} paintOrder="stroke">{(cfg.lab === 'name' || cfg.lab === 'both') ? p.s.name : ''}{cfg.lab === 'both' && p.v !== null ? ' · ' : ''}{(cfg.lab === 'value' || cfg.lab === 'both') && p.v !== null ? fmtV(p.v) : ''}</text>}
        </g>
      ))}
      <text x={16} y={22} fontSize={12} fontWeight={600} fill="hsl(var(--muted-foreground))">{opt.label}{cfg.layer ? ` · ${project.layers.find((l) => l.id === cfg.layer)?.name ?? ''}` : ''}{cfg.slice ? ` · z = ${fmtV(cfg.sz)} ± ${cfg.sh} m` : ''}</text>
      <SvgLegend opt={opt} lo={lo} hi={hi} log={log} bands={bands} n={n} x={W - 110} y={M + 10} />
      {ok(x0) && <g fontSize={9} fill="hsl(var(--muted-foreground))"><text x={M} y={H - 12}>{`${fmtV(x1 - x0)} m × ${fmtV(y1 - y0)} m`}</text></g>}
    </svg>
  )
}))
