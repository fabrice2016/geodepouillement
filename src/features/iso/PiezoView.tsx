import * as React from 'react'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import type { Project, Sondage } from '@/core/types'
import { fmtNum } from '@/lib/utils'
import { isolines, planGrid } from './field'
import { hull, nearHull, thinPlate } from './surface'

const lerp = (a: number[], b: number[], t: number) => a.map((x, k) => x + (b[k] - x) * t)
/** Niveau de nappe : du bleu très clair (bas) au bleu profond (haut) */
const LEVEL = [[222, 240, 252], [147, 197, 238], [37, 99, 200], [23, 37, 110]]
const rampLevel = (t: number) => { const u = Math.max(0, Math.min(1, t)) * (LEVEL.length - 1), i = Math.min(LEVEL.length - 2, Math.floor(u)); return lerp(LEVEL[i], LEVEL[i + 1], u - i) }
/** Gradient hydraulique : vert d'eau → jaune → orange → rouge sombre (comme les vents d'une carte météo) */
const GRAD = [[94, 200, 190], [250, 204, 21], [234, 120, 20], [153, 27, 27]]
const rampGrad = (t: number) => { const u = Math.max(0, Math.min(1, t)) * (GRAD.length - 1), i = Math.min(GRAD.length - 2, Math.floor(u)); return lerp(GRAD[i], GRAD[i + 1], u - i) }
const rgb = (c: number[]) => `rgb(${c.map((x) => Math.round(x)).join(',')})`

/** Isopièzes : niveau de la nappe (m NGF si les cotes sont connues, sinon m/TN) interpolé dans le plan (surface lisse), courbes de niveau, fond coloré et champ de flèches d'écoulement */
export const PiezoView = React.memo(React.forwardRef<SVGSVGElement, { project: Project; list: Sondage[]; fitW?: number; fitH?: number; mode?: 'iso' | 'arrows' | 'both'; fill?: boolean }>(function PiezoView({ project, list, fitW, fitH, mode = 'both', fill = true }, ref) {
  const W = fitW ? Math.max(480, fitW) : 940, H = fitH ? Math.max(320, fitH) : 640, M = 70
  const withW = list.filter((s) => ok(s.nappe))
  const ngf = withW.length > 0 && withW.every((s) => ok(s.zt))
  const P = withW.map((s) => ({ s, ...posOf(project, s), h: ngf ? (s.zt as number) - (s.nappe as number) : -(s.nappe as number) }))
  const allP = list.map((s) => ({ s, ...posOf(project, s) }))
  const xs = allP.map((p) => p.x), ys = allP.map((p) => p.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const sc = Math.min((W - 2 * M - 40) / ((x1 - x0) || 1), (H - 2 * M) / ((y1 - y0) || 1))
  const X = (x: number) => M + (x - x0) * sc, Y = (y: number) => H - M - (y - y0) * sc
  const hs = P.map((p) => p.h), lo = Math.min(...hs), hi = Math.max(...hs)
  const range = hi - lo
  const key = P.map((p) => `${p.s.id}${p.x}${p.y}${p.h}`).join(',')
  // surface lisse + grille masquée loin des sondages ; repli sur l'interpolation en 1/d² si les points sont alignés
  const surf = React.useMemo(() => {
    const pts = P.map((p) => ({ x: p.x, y: p.y, v: p.h })), f = thinPlate(pts)
    const g0 = planGrid(pts, { log: false, cell: Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 110) })
    if (!g0) return null
    if (!f) return { grid: g0, f: null as null | ((x: number, y: number) => number), thr: 0 }
    let nn = 0; pts.forEach((p, i) => { let d = Infinity; pts.forEach((q, j) => { if (i !== j) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)) }); nn = Math.max(nn, d) })
    const thr = nn * 0.75 + 1, vals = new Float32Array(g0.nx * g0.ny).fill(NaN), mn = lo - range * 0.1, mxv = hi + range * 0.1, H = hull(pts), margin = Math.max(2, thr * 0.45)
    for (let j = 0; j < g0.ny; j++) for (let i = 0; i < g0.nx; i++) {
      const gx = g0.x0 + ((i + 0.5) / g0.nx) * (g0.x1 - g0.x0), gy = g0.y0 + ((j + 0.5) / g0.ny) * (g0.y1 - g0.y0)
      if (!nearHull(H, gx, gy, margin)) continue // enveloppe des sondages + une marge : contour net, sans extrapoler loin des mesures
      vals[j * g0.nx + i] = Math.max(mn, Math.min(mxv, f(gx, gy)))
    }
    return { grid: { ...g0, vals }, f, thr }
  }, [key, x0, x1, y0, y1]) // eslint-disable-line react-hooks/exhaustive-deps
  const grid = surf?.grid ?? null
  const step = range <= 0 ? 1 : [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10].find((s) => range / s <= 12) ?? 10
  const levels: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) levels.push(+v.toFixed(6))
  const gw = grid ? (grid.x1 - grid.x0) * sc : 0, gh = grid ? (grid.y1 - grid.y0) * sc : 0
  const iso = grid ? isolines(grid.vals, grid.nx, grid.ny, levels, gw / grid.nx, gh / grid.ny) : []
  // fond coloré : image PNG intégrée (reste dans l'export SVG)
  const fillUrl = React.useMemo(() => {
    if (!grid || typeof document === 'undefined') return ''
    const c = document.createElement('canvas'); c.width = grid.nx; c.height = grid.ny
    const g = c.getContext('2d'); if (!g) return ''
    const im = g.createImageData(grid.nx, grid.ny)
    for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
      const v = grid.vals[(grid.ny - 1 - j) * grid.nx + i], o = (j * grid.nx + i) * 4 // l'axe y du plan monte, celui de l'image descend
      if (Number.isNaN(v)) continue
      const col = rampLevel(range > 0 ? (v - lo) / range : 0.5); im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 150
    }
    g.putImageData(im, 0, 0); return c.toDataURL('image/png')
  }, [grid, lo, range])
  // champ de flèches : sens = −gradient de la surface, couleur et longueur = pente (gradient hydraulique i)
  const arrows = React.useMemo(() => {
    if (!surf?.f || !grid || mode === 'iso') return null
    const f = surf.f, sp = 46, out: { px: number; py: number; dx: number; dy: number; i: number }[] = [], d = Math.max(0.2, 0.5 / sc * 4)
    for (let py = Y(grid.y1) + sp / 2; py < Y(grid.y0); py += sp) for (let px = X(grid.x0) + sp / 2; px < X(grid.x1); px += sp) {
      const gx = x0 + (px - M) / sc, gy = y0 + (H - M - py) / sc
      const ci = Math.floor(((gx - grid.x0) / (grid.x1 - grid.x0)) * grid.nx), cj = Math.floor(((gy - grid.y0) / (grid.y1 - grid.y0)) * grid.ny)
      if (ci < 0 || cj < 0 || ci >= grid.nx || cj >= grid.ny || Number.isNaN(grid.vals[cj * grid.nx + ci])) continue
      const hx = (f(gx + d, gy) - f(gx - d, gy)) / (2 * d), hy = (f(gx, gy + d) - f(gx, gy - d)) / (2 * d), g = Math.hypot(hx, hy)
      if (!(g > 1e-9)) continue
      out.push({ px, py, dx: -hx / g, dy: hy / g, i: g }) // dy en pixels : y du plan monte, celui de l'écran descend
    }
    return out
  }, [surf, grid, mode, sc, x0, y0, H]) // eslint-disable-line react-hooks/exhaustive-deps
  const gmax = arrows?.length ? Math.max(...arrows.map((a) => a.i)) : 0, gmin = arrows?.length ? Math.min(...arrows.map((a) => a.i)) : 0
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
  if (P.length < 3) return <div className="flex h-48 w-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Il faut au moins 3 sondages avec un niveau de nappe renseigné (page Sondages).</div>
  const col = (v: number) => rgb(rampLevel(range > 0 ? (v - lo) / range : 0.5))
  const lx = W - 196, ly = 14
  const arrow = (x: number, y: number, ux: number, uy: number, L: number, w: number, c: string) => { // tige + pointe pleine, centrée sur (x, y)
    const tx = x - ux * L / 2, ty = y - uy * L / 2, hx = x + ux * L / 2, hy = y + uy * L / 2, h = Math.min(L * 0.5, 4 + w * 2.2)
    return <g key={`${x}${y}`} stroke={c} fill={c} strokeWidth={w} strokeLinecap="round"><line x1={tx} y1={ty} x2={hx - ux * h * 0.6} y2={hy - uy * h * 0.6} /><path stroke="none" d={`M${hx} ${hy}L${hx - ux * h + uy * h * 0.45} ${hy - uy * h - ux * h * 0.45}L${hx - ux * h - uy * h * 0.45} ${hy - uy * h + ux * h * 0.45}z`} /></g>
  }
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Isopièzes de la nappe" className="max-w-none bg-card">
      {grid && fill && fillUrl && <image href={fillUrl} x={X(grid.x0)} y={Y(grid.y1)} width={gw} height={gh} preserveAspectRatio="none" style={{ imageRendering: 'auto' }} />}
      {grid && mode !== 'arrows' && <g transform={`translate(${X(grid.x0)},${Y(grid.y1)})`} strokeLinejoin="round" strokeLinecap="round">{iso.map((l) => { const major = Math.abs(Math.round(l.level / step) % 5) === 0; return <g key={l.level}><path d={l.d} fill="none" stroke="#1e3a8a" strokeOpacity={major ? 0.95 : 0.6} strokeWidth={major ? 1.7 : 0.9} />{l.lab && major && <text x={l.lab[0]} y={l.lab[1]} textAnchor="middle" fontSize={10} fontWeight={700} fill="#1e3a8a" stroke="#fff" strokeWidth={3} paintOrder="stroke">{fmtNum(l.level, step < 0.1 ? 2 : step < 1 ? 1 : 0)}</text>}</g> })}</g>}
      {arrows && arrows.map((a) => { const t = gmax > gmin ? (a.i - gmin) / (gmax - gmin) : 0.5; return arrow(a.px, a.py, a.dx, a.dy, 14 + 22 * Math.sqrt(t), 1.8, rgb(rampGrad(t))) })}
      {allP.filter((p) => !ok(p.s.nappe)).map((p) => <g key={p.s.id}><circle cx={X(p.x)} cy={Y(p.y)} r={4} fill="none" stroke="hsl(var(--muted-foreground))" strokeDasharray="2 2" /><text x={X(p.x) + 7} y={Y(p.y) - 5} fontSize={9.5} fill="hsl(var(--muted-foreground))" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">{p.s.name} (sans nappe)</text></g>)}
      {P.map((p) => <g key={p.s.id}><circle cx={X(p.x)} cy={Y(p.y)} r={5.5} fill={col(p.h)} stroke="#0f172a" strokeWidth={1.3}><title>{`${p.s.name} : ${fmtNum(p.h, 2)} ${ngf ? 'm NGF' : 'm (sous le TN)'} · nappe à ${fmtNum(p.s.nappe as number, 2)} m`}</title></circle>
        <text x={X(p.x) + 8} y={Y(p.y) - 6} fontSize={10} fontWeight={600} fill="#0f172a" stroke="#fff" strokeWidth={3} paintOrder="stroke">{p.s.name} · {fmtNum(p.h, 2)}</text></g>)}
      <text x={16} y={22} fontSize={12} fontWeight={600} fill="hsl(var(--muted-foreground))">{mode === 'arrows' ? 'Champ d’écoulement' : 'Isopièzes'} · {ngf ? 'niveau de nappe (m NGF)' : 'niveau de nappe (m, sous le TN : cotes des têtes de sondage non renseignées)'}{mode !== 'arrows' ? ` · équidistance ${fmtNum(step, step < 1 ? 2 : 0)} m` : ''}</text>
      <text x={16} y={40} fontSize={11} fill="hsl(var(--muted-foreground))">{P.length} sondage(s) avec nappe · de {fmtNum(lo, 2)} à {fmtNum(hi, 2)}{fit && fit.az !== null ? ` · gradient moyen i ≈ ${fmtNum(fit.i * 100, 2)} % · écoulement vers ${dirOf(fit.az)} (${fmtNum(fit.az, 0)}°)` : ''}</text>
      {/* légendes */}
      <g transform={`translate(${lx},${ly + 24})`}>
        {fit && fit.az !== null && <g><rect x={0} y={0} width={182} height={58} rx={8} fill="#fff" fillOpacity={0.92} stroke="#cbd5e1" />
          <text x={10} y={16} fontSize={10} fontWeight={600} fill="#0f766e">Écoulement moyen</text>
          {arrow(36, 38, fit.dx, -fit.dy, 40, 2.6, '#0f766e')}
          <text x={66} y={36} fontSize={10.5} fontWeight={600} fill="#0f172a">vers {dirOf(fit.az)}</text><text x={66} y={50} fontSize={9.5} fill="#475569">i ≈ {fmtNum(fit.i * 100, 2)} %</text></g>}
        {fill && <g transform={`translate(0,${fit && fit.az !== null ? 68 : 0})`}><rect x={0} y={0} width={182} height={46} rx={8} fill="#fff" fillOpacity={0.92} stroke="#cbd5e1" />
          <text x={10} y={15} fontSize={10} fontWeight={600} fill="#334155">Niveau de nappe ({ngf ? 'm NGF' : 'm'})</text>
          {Array.from({ length: 24 }, (_, k) => <rect key={k} x={10 + k * 6.5} y={22} width={6.6} height={8} fill={rgb(rampLevel(k / 23))} />)}
          <text x={10} y={42} fontSize={9.5} fill="#475569">{fmtNum(lo, 1)}</text><text x={172} y={42} fontSize={9.5} textAnchor="end" fill="#475569">{fmtNum(hi, 1)}</text></g>}
        {arrows && arrows.length > 0 && <g transform={`translate(0,${(fit && fit.az !== null ? 68 : 0) + (fill ? 56 : 0)})`}><rect x={0} y={0} width={182} height={46} rx={8} fill="#fff" fillOpacity={0.92} stroke="#cbd5e1" />
          <text x={10} y={15} fontSize={10} fontWeight={600} fill="#334155">Gradient hydraulique i</text>
          {Array.from({ length: 24 }, (_, k) => <rect key={k} x={10 + k * 6.5} y={22} width={6.6} height={8} fill={rgb(rampGrad(k / 23))} />)}
          <text x={10} y={42} fontSize={9.5} fill="#475569">{fmtNum(gmin * 100, 1)} %</text><text x={172} y={42} fontSize={9.5} textAnchor="end" fill="#475569">{fmtNum(gmax * 100, 1)} %</text></g>}
      </g>
      <text x={M} y={H - 12} fontSize={9} fill="hsl(var(--muted-foreground))">{`${fmtNum(x1 - x0, 0)} m × ${fmtNum(y1 - y0, 0)} m`}</text>
    </svg>
  )
}))
