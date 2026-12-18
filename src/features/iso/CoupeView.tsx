import * as React from 'react'
import { ValLabels, espaces } from './StratiView'
import { depthMax, groupColor } from '@/core/calc'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { buildField, colorOf, isolines, levelAt, pointsOf, rampCss, tOf, type PtFilter } from './field'
import { canvasUrl, fmtV, SvgLegend, type ViewProps } from './shared'

/** Coupe d'iso-valeurs : champ interpolé entre les sondages du profil, isolignes, points, courbes */
export const CoupeView = React.memo(React.forwardRef<SVGSVGElement, ViewProps>(function CoupeView({ project, list: cols, opt, cfg, fitW, fitH }, ref) {
  const log = !!opt.param.log
  const COLW = 90, L = 70, R = 60, T = 52, B = 20
  const filt: PtFilter = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const xs = React.useMemo(() => {
    const kx = fitW && cols.length > 1 ? Math.max(1, (fitW - L - R - 130) / ((cols.length - 1) * COLW)) : 1 // occupe la largeur
    if (!cfg.real) return cols.map((_, i) => i * COLW * kx)
    let acc = 0; const out = [0]
    for (let i = 1; i < cols.length; i++) { const a = posOf(project, cols[i - 1]), b = posOf(project, cols[i]); acc += Math.hypot(a.x - b.x, a.y - b.y); out.push(acc) }
    const tot = out[out.length - 1] || 1
    return out.map((v) => (v / tot) * (cols.length - 1) * COLW * kx)
  }, [cols, cfg.real, project, fitW])
  const depths = cols.map((s) => Math.max(2, depthMax(s)))
  const zmax = Math.ceil(Math.max(...depths) + 0.5)
  const xmax = xs[xs.length - 1] || 1
  const pxm = fitH ? Math.min(60, Math.max(4, (fitH - T - B) / zmax)) : cfg.pxm // hauteur ajustée à la fenêtre
  const W = L + xmax + R + 130, H = T + zmax * pxm + B
  const pts = React.useMemo(() => cols.map((s) => pointsOf(project, s, opt, 0.5, filt)), [cols, project, opt, filt])
  const field = React.useMemo(() => buildField({ xs, depth: depths, pts }, { x0: 0, x1: xmax, zmax, nx: Math.max(12, Math.round(xmax / 4)), nz: Math.max(12, Math.round((zmax * pxm) / 4)), rz: cfg.fdist, rxFactor: cfg.rxf, log, lin: cfg.fint === 'lin' }), [xs, pts, zmax, pxm, cfg.fdist, cfg.rxf, cfg.fint]) // eslint-disable-line react-hooks/exhaustive-deps
  const bands = cfg.fmode === 'bands', n = Math.max(3, cfg.nlev)
  const lo = field.min, hi = field.max
  const img = React.useMemo(() => {
    if (cfg.fmode === 'layer') return ''
    return canvasUrl((ctx) => {
      const im = ctx.createImageData(field.w, field.h)
      for (let i = 0; i < field.vals.length; i++) { const v = field.vals[i]; if (Number.isNaN(v)) continue; const [r, g, b] = colorOf(v, lo, hi, log, bands, n); im.data.set([r, g, b, Math.round(cfg.fop * 255)], i * 4) }
      ctx.putImageData(im, 0, 0)
    }, field.w, field.h)
  }, [field, bands, n, cfg.fop, cfg.fmode, cfg.pal, cfg.palRev]) // eslint-disable-line react-hooks/exhaustive-deps
  const y = (z: number) => T + z * pxm
  const cw = (xmax + 0) / field.w, ch = (zmax * pxm) / field.h
  const iso = React.useMemo(() => (cfg.lines && cfg.fmode !== 'layer' ? isolines(field.vals, field.w, field.h, Array.from({ length: n - 1 }, (_, k) => levelAt(k + 1, n, lo, hi, log)), cw, ch) : []), [field, cfg.lines, cfg.fmode, n]) // eslint-disable-line react-hooks/exhaustive-deps
  const half = (i: number) => [i === 0 ? 0 : (xs[i] - xs[i - 1]) / 2, i === cols.length - 1 ? 0 : (xs[i + 1] - xs[i]) / 2]
  const mean = (i: number, a: number, b: number) => { const v = pts[i].filter((p) => p.z >= a - 1e-9 && p.z <= b + 1e-9).map((p) => p.v); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null }
  const tick = pxm >= 14 ? 2 : 5
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Iso-valeurs de ${opt.label}`} className="max-w-none bg-card">
      {Array.from({ length: Math.floor(zmax / tick) + 1 }, (_, i) => i * tick).map((z) => <g key={z}><line x1={L - 4} x2={L + xmax + 30} y1={y(z)} y2={y(z)} stroke="hsl(var(--border))" /><text x={L - 8} y={y(z) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{z}</text></g>)}
      <text x={L - 8} y={T - 10} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">m/TN</text>
      {img && <image href={img} x={L} y={T} width={xmax || 1} height={zmax * pxm} preserveAspectRatio="none" />}
      {cfg.fmode === 'layer' && cols.map((s, i) => { const [a, b] = half(i); return s.strata.map((t) => { const m = mean(i, t.top, t.base); if (m === null) return null; return <rect key={s.id + t.id} x={L + xs[i] - a} y={y(t.top)} width={a + b || 8} height={Math.max(1, y(t.base) - y(t.top))} fill={rampCss(tOf(m, lo, hi, log))} fillOpacity={cfg.fop}><title>{`${s.name} · ${fmtV(m)} ${opt.unit}`}</title></rect> }) })}
      <g transform={`translate(${L},${T})`}>{iso.map((l) => <g key={l.level}><path d={l.d} fill="none" stroke="hsl(var(--foreground) / 0.55)" strokeWidth={0.8} />{l.lab && <text x={l.lab[0]} y={l.lab[1]} textAnchor="middle" fontSize={9} fontWeight={700} fill="hsl(var(--foreground))" stroke="hsl(var(--card))" strokeWidth={2.5} paintOrder="stroke">{fmtV(l.level)}</text>}</g>)}</g>
      {cfg.slice && <rect x={L - 4} y={y(Math.max(0, cfg.sz - cfg.sh))} width={xmax + 38} height={Math.max(1, cfg.sh * 2 * pxm)} fill="hsl(var(--primary) / 0.14)" stroke="hsl(var(--primary))" strokeDasharray="4 3" />}
      {cols.map((s, i) => {
        const x = L + xs[i]
        const vv = pts[i]
        const sc = (COLW * 0.42) / ((hi - lo) || 1)
        return (
          <g key={s.id}>
            <text x={x} y={T - 20} textAnchor="middle" fontSize={11} fontWeight={700} fill="hsl(var(--foreground))">{s.name}</text>{s.grp && <text x={x} y={T - 33} textAnchor="middle" fontSize={9} fontWeight={600} fill={groupColor(project, s.grp)}>{s.grp}</text>}
            {s.strata.map((t) => <rect key={t.id} x={x - 4} y={y(t.top)} width={8} height={Math.max(1, y(t.base) - y(t.top))} fill={project.layers.find((l) => l.id === t.layerId)?.color ?? '#ccc'} stroke="hsl(var(--foreground) / 0.5)" strokeWidth={0.6} opacity={cfg.layer && t.layerId !== cfg.layer ? 0.35 : 1} />)}
            {cfg.curves && vv.length > 1 && <polyline fill="none" stroke="hsl(var(--foreground))" strokeWidth={1.2} points={vv.map((p) => `${x + 8 + (log ? (Math.log10(p.v) - Math.log10(lo)) * (COLW * 0.42) / (Math.log10(hi) - Math.log10(lo) || 1) : (p.v - lo) * sc)},${y(p.z)}`).join(' ')} />}
            {cfg.pts && vv.map((p, k) => <circle key={k} cx={x + 11} cy={y(p.z)} r={2.4} fill={rampCss(tOf(p.v, lo, hi, log))} stroke="hsl(var(--background))" strokeWidth={0.8}><title>{`${s.name} · z=${fmtV(p.z)} m · ${fmtV(p.v)} ${opt.unit}`}</title></circle>)}
            {cfg.pts && cfg.ptVal && <ValLabels pts={espaces(vv, y, 10)} x={x + 16} />}
            {ok(s.nappe) && <line x1={x - 9} x2={x + 9} y1={y(s.nappe)} y2={y(s.nappe)} stroke="#2563eb" strokeWidth={2} />}
          </g>
        )
      })}
      <SvgLegend opt={opt} lo={lo} hi={hi} log={log} bands={bands} n={n} x={L + xmax + 56} y={T + 12} />
    </svg>
  )
}))
