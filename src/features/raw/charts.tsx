import * as React from 'react'
import { fmtNum } from '@/lib/utils'
import { useInk, ink } from '@/lib/ink'

export interface XY { x: number; y: number }
const niceTicks = (lo: number, hi: number, n = 5) => {
  const span = hi - lo || 1
  const raw = span / n
  const e = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / e
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10))
  return out
}

/** Nuage de points / courbe X-Y avec axes, échelle log possible et repères verticaux */
export function XYChart({ series, xLabel, yLabel, logX, width = 440, height = 300, vlines = [], hlines = [], invertY, handles = [], bands = [], marks = [] }: {
  series: { name?: string; pts: XY[]; color: string; line?: boolean; dots?: boolean; hi?: number[] }[]
  xLabel: string; yLabel: string; logX?: boolean; width?: number; height?: number; invertY?: boolean
  handles?: { x: number; label: string; color: string; onDrag: (x: number) => void }[]
  vlines?: { x: number; label: string; color?: string }[]; hlines?: { y: number; label: string; color?: string }[]
  /** plages repérées (ex. saturation) : bande teintée et flèche légendée au pied du graphique */
  bands?: { x0: number; x1: number; label: string; color: string }[]
  /** points repérés (ex. début de l'essai) : pastille légendée */
  marks?: { x: number; y: number; label: string; color: string }[]
}) {
  const { ink: inkT, line: ln } = useInk()
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [dragI, setDragI] = React.useState<number | null>(null)
  const [hov, setHov] = React.useState<{ si: number; i: number } | null>(null) // point survolé : info-bulle
  const all = series.flatMap((s) => s.pts).filter((p) => isFinite(p.x) && isFinite(p.y) && (!logX || p.x > 0))
  if (!all.length) return <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">Pas de relevés à tracer.</div>
  const L = 52, R = 14, T = 14, B = 38
  const tx = (x: number) => (logX ? Math.log10(x) : x)
  let x0 = Math.min(...all.map((p) => tx(p.x))), x1 = Math.max(...all.map((p) => tx(p.x)))
  vlines.forEach((v) => { if (!logX || v.x > 0) { x0 = Math.min(x0, tx(v.x)); x1 = Math.max(x1, tx(v.x)) } })
  if (logX) { x0 = Math.floor(x0); x1 = Math.ceil(x1); if (x1 === x0) x1 = x0 + 1 } else { const m = (x1 - x0) * 0.04 || 1; x0 = Math.min(0, x0 - 0 * m); x1 += m }
  let y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y))
  hlines.forEach((h) => { y0 = Math.min(y0, h.y); y1 = Math.max(y1, h.y) })
  const ym = (y1 - y0) * 0.06 || 1
  y0 = y0 >= 0 && y0 - ym < 0 ? 0 : y0 - ym; y1 += ym
  const X = (x: number) => L + ((tx(x) - x0) / (x1 - x0 || 1)) * (width - L - R)
  const Y = (y: number) => (invertY ? T + ((y - y0) / (y1 - y0 || 1)) * (height - T - B) : height - B - ((y - y0) / (y1 - y0 || 1)) * (height - T - B))
  const xt = logX ? Array.from({ length: x1 - x0 + 1 }, (_, i) => Math.pow(10, x0 + i)) : niceTicks(x0, x1, 6)
  const yt = niceTicks(y0, y1, 5)
  const xFromClient = (cx: number) => {
    const r = svgRef.current!.getBoundingClientRect()
    const px = ((cx - r.left) / r.width) * width
    const t = x0 + ((px - L) / (width - L - R)) * (x1 - x0)
    return logX ? Math.pow(10, t) : t
  }
  /** Point le plus proche du pointeur (dans un rayon de 16 unités du graphique) */
  const onHover = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragI !== null) { setHov(null); return }
    const r = svgRef.current!.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * width, py = ((e.clientY - r.top) / r.height) * height
    let best: { si: number; i: number } | null = null, bd = 16 * 16
    series.forEach((s, si) => s.pts.forEach((p, i) => {
      if (!isFinite(p.x) || !isFinite(p.y) || (logX && p.x <= 0)) return
      const d = (X(p.x) - px) ** 2 + (Y(p.y) - py) ** 2
      if (d < bd) { bd = d; best = { si, i } }
    }))
    setHov((h) => (h?.si === (best as any)?.si && h?.i === (best as any)?.i ? h : best))
  }
  const fmtX = (v: number) => (logX ? (v >= 1 ? String(v) : v.toString()) : fmtNum(v, v % 1 ? 2 : 0))
  return (
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="h-auto w-full max-w-[560px] touch-none" role="img" onPointerMove={onHover} onPointerLeave={() => setHov(null)}>
      {yt.map((v) => <g key={'y' + v}><line x1={L} x2={width - R} y1={Y(v)} y2={Y(v)} stroke="hsl(var(--border))" /><text x={L - 6} y={Y(v) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{fmtNum(v, v % 1 ? 2 : 0)}</text></g>)}
      {xt.map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={T} y2={height - B} stroke="hsl(var(--border))" /><text x={X(v)} y={height - B + 14} textAnchor="middle" fontSize={10} fill="hsl(var(--muted-foreground))">{fmtX(v)}</text></g>)}
      <rect x={L} y={T} width={width - L - R} height={height - T - B} fill="none" stroke="hsl(var(--border))" />
      {bands.map((b, i) => { const a = X(Math.min(b.x0, b.x1)), z = X(Math.max(b.x0, b.x1)), yb = height - B - 8 - i * 14; return (
        <g key={'b' + i} pointerEvents="none">
          <rect x={a} y={T} width={Math.max(0, z - a)} height={height - T - B} fill={ln(b.color)} opacity={0.08} />
          <line x1={a} x2={z} y1={yb} y2={yb} stroke={ln(b.color)} strokeWidth={1.6} />
          <circle cx={a} cy={yb} r={3} fill={ln(b.color)} /><path d={`M${z},${yb} l-6,-3.5 v7 z`} fill={ln(b.color)} />
          <text x={(a + z) / 2} y={yb - 4} textAnchor="middle" fontSize={9.5} fill={inkT(b.color)}>{b.label}</text>
        </g>) })}
      {vlines.map((v, i) => (!logX || v.x > 0) && <g key={'v' + i}><line x1={X(v.x)} x2={X(v.x)} y1={T} y2={height - B} stroke={v.color ? ln(v.color) : 'hsl(var(--foreground))'} strokeDasharray="4 3" opacity={0.75} /><text x={X(v.x) + 3} y={T + 10 + i * 11} fontSize={9.5} fill={v.color ? inkT(v.color) : 'hsl(var(--foreground))'}>{v.label}</text></g>)}
      {hlines.map((h, i) => <g key={'h' + i}><line x1={L} x2={width - R} y1={Y(h.y)} y2={Y(h.y)} stroke={h.color ? ln(h.color) : 'hsl(var(--foreground))'} strokeDasharray="4 3" opacity={0.75} /><text x={width - R - 3} y={Y(h.y) - 3} textAnchor="end" fontSize={9.5} fill={h.color ? inkT(h.color) : 'hsl(var(--foreground))'}>{h.label}</text></g>)}
      {series.map((s, si) => {
        const pts = s.pts.filter((p) => isFinite(p.x) && isFinite(p.y) && (!logX || p.x > 0))
        return (
          <g key={si}>
            {s.line !== false && pts.length > 1 && <polyline fill="none" stroke={ln(s.color)} strokeWidth={1.8} strokeLinejoin="round" points={pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} />}
            {s.dots !== false && pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={s.hi?.includes(i) ? 4.5 : 3.2} fill={s.hi?.includes(i) ? ln(s.color) : 'hsl(var(--background))'} stroke={ln(s.color)} strokeWidth={1.6} />)}
          </g>
        )
      })}
      {marks.map((m, i) => isFinite(m.x) && isFinite(m.y) && (
        <g key={'m' + i} pointerEvents="none">
          <circle cx={X(m.x)} cy={Y(m.y)} r={4.5} fill={ln(m.color)} stroke="hsl(var(--background))" strokeWidth={1.5} />
          <text x={X(m.x) + 7} y={Math.max(T + 10, Y(m.y) - 6)} fontSize={9.5} fontWeight={600} fill={inkT(m.color)}>{m.label}</text>
        </g>
      ))}
      {handles.map((h, i) => (
        <g key={'hd' + i} style={{ cursor: 'ew-resize', touchAction: 'none', outline: 'none' }} className="gd-handle" tabIndex={0} role="slider"
          aria-label={`${h.label} : flèches gauche/droite pour déplacer`} aria-valuenow={+h.x.toFixed(4)}
          onKeyDown={(e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); const xs = Array.from(new Set(series.flatMap((s) => s.pts.map((p) => p.x)))).sort((a, b) => a - b); const d = e.key === 'ArrowRight' ? 1 : -1; const nx = e.shiftKey ? h.x + d * (Math.max(...xs) - Math.min(...xs)) / 200 : d > 0 ? xs.find((v) => v > h.x + 1e-9) : [...xs].reverse().find((v) => v < h.x - 1e-9); if (nx !== undefined) h.onDrag(nx) }}
          onPointerCancel={() => setDragI(null)} onLostPointerCapture={() => setDragI(null)}
          onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); setDragI(i) }}
          onPointerMove={(e) => { if (dragI === i) h.onDrag(xFromClient(e.clientX)) }}
          onPointerUp={(e) => { try { (e.currentTarget as Element).releasePointerCapture(e.pointerId) } catch { /* ignoré */ } setDragI(null) }}>
          <rect x={X(h.x) - 8} y={T} width={16} height={height - T - B} fill="transparent" />
          <line x1={X(h.x)} x2={X(h.x)} y1={T} y2={height - B} stroke={ln(h.color)} strokeWidth={dragI === i ? 3 : 2} />
          <rect x={X(h.x) - 14} y={height - B - 20} width={28} height={16} rx={4} fill={ink(h.color, false, 5.4)} />
          <text x={X(h.x)} y={height - B - 8} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fff" pointerEvents="none">{h.label}</text>
        </g>
      ))}
      {hov && (() => {
        const s = series[hov.si], p = s?.pts[hov.i]
        if (!p) return null
        const cx = X(p.x), cy = Y(p.y)
        const lines = [...(s.name ? [s.name] : []), `${xLabel} = ${fmtNum(p.x, 3)}`, `${yLabel} = ${fmtNum(p.y, 3)}`, `point n° ${hov.i + 1}`]
        const w = Math.max(...lines.map((l) => l.length)) * 5.6 + 14, h = lines.length * 13 + 8
        const bx = cx + 12 + w > width - 2 ? cx - 12 - w : cx + 12, by = Math.max(2, Math.min(height - h - 2, cy - h / 2))
        return (
          <g pointerEvents="none">
            <circle cx={cx} cy={cy} r={6.5} fill="none" stroke={ln(s.color)} strokeWidth={2} />
            <rect x={bx} y={by} width={w} height={h} rx={5} fill="hsl(var(--popover))" stroke="hsl(var(--border))" />
            {lines.map((l, k) => <text key={k} x={bx + 7} y={by + 14 + k * 13} fontSize={10.5} fontWeight={k === 0 && s.name ? 700 : 400} fill="hsl(var(--popover-foreground))">{l}</text>)}
          </g>
        )
      })()}
      <text x={(L + width - R) / 2} y={height - 5} textAnchor="middle" fontSize={11} fill="hsl(var(--foreground))">{xLabel}</text>
      <text transform={`translate(12 ${(T + height - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} fill="hsl(var(--foreground))">{yLabel}</text>
    </svg>
  )
}

/** Profils en profondeur d'une série de lignes {z, …} : un panneau par grandeur */
export function RowsProfile({ rows, cols, height = 380 }: { rows: Record<string, number | null>[]; cols: { k: string; l: string; u?: string; color: string }[]; height?: number }) {
  const { ink: inkT, line: ln } = useInk()
  const zs = rows.map((r) => r.z).filter((z): z is number => typeof z === 'number')
  if (!zs.length) return null
  const zmax = Math.max(...zs, 1)
  const top = 34, pw = 150, left = 36
  const y = (z: number) => top + (z / zmax) * (height - top - 10)
  const step = zmax > 40 ? 10 : zmax > 15 ? 5 : zmax > 6 ? 2 : 1
  const ticks: number[] = []
  for (let t = 0; t <= zmax; t += step) ticks.push(t)
  return (
    <div className="overflow-x-auto scroll-thin">
      <svg width={left + cols.length * (pw + 10)} height={height}>
        {ticks.map((t) => <g key={t}><text x={left - 5} y={y(t) + 3} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{t}</text><line x1={left} x2={left + cols.length * (pw + 10)} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray="2 3" /></g>)}
        {cols.map((c, i) => {
          const pts = rows.filter((r) => typeof r.z === 'number' && typeof r[c.k] === 'number').map((r) => ({ z: r.z as number, v: r[c.k] as number }))
          const max = Math.max(...pts.map((p) => p.v), 0), min = Math.min(...pts.map((p) => p.v), 0)
          const hi = niceTicks(min, max, 4).slice(-1)[0] ?? max, lo = min < 0 ? niceTicks(min, max, 4)[0] : 0
          const x0 = left + i * (pw + 10)
          const X = (v: number) => x0 + 6 + ((v - lo) / (hi - lo || 1)) * (pw - 12)
          return (
            <g key={c.k}>
              <rect x={x0} y={top} width={pw} height={height - top - 10} fill="hsl(var(--muted))" fillOpacity={0.35} rx={4} />
              <polyline fill="none" stroke={ln(c.color)} strokeWidth={1.3} points={pts.map((p) => `${X(p.v)},${y(p.z)}`).join(' ')} />
              <text x={x0 + 2} y={13} fontSize={11} fontWeight={600} fill={inkT(c.color)}>{c.l}</text>
              <text x={x0 + pw} y={13} textAnchor="end" fontSize={9.5} fill="hsl(var(--muted-foreground))">{c.u}</text>
              <text x={x0 + 6} y={27} fontSize={9.5} fill="hsl(var(--muted-foreground))">{fmtNum(lo, 0)}</text>
              <text x={x0 + pw - 6} y={27} textAnchor="end" fontSize={9.5} fill="hsl(var(--muted-foreground))">{fmtNum(hi, hi % 1 ? 1 : 0)}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
