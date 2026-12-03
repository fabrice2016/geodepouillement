import * as React from 'react'
import { ink, useInk } from '@/lib/ink'

/** Spécification de graphique produite par le moteur de dépouillement (vues d'un essai) */
export interface Handle { id: string; label: string; val?: string; s?: number; idx?: number; cont?: boolean; x?: number; y?: number; color?: string }
export interface Spec {
  id: string; title: string; xl: string; yl: string; y2l?: string; xmin?: number; xmax?: number; ymin?: number; xlog?: boolean; hideTitle?: boolean
  series: { pts: number[][]; line?: boolean; dots?: boolean; color: string; r?: number; w?: number; dash?: string; y2?: boolean }[]
  vlines?: { x: number }[]; hlines?: { y: number; label: string }[]; marks?: { x: number; y: number; label: string }[]
  bands?: { x0: number; x1: number; fill: string }[]; handles?: Handle[]; legend?: [string, string][]
}
export const PAL = { c1: '#2563eb', c2: '#D96B27', c3: '#1E6091', c4: '#7c3aed', c5: '#16a34a', hf: '#fde8d9', bg: '#ffffff' }
const ok = (v: unknown): v is number => typeof v === 'number' && isFinite(v)
const f = (v: number, d: number) => v.toFixed(d).replace('.', ',')

function niceTicks(lo: number, hi: number, n: number) {
  const span = hi - lo
  if (!(span > 0)) return { t: [lo], dec: 0 }
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), fr = raw / mag
  const step = (fr < 1.5 ? 1 : fr < 3 ? 2 : fr < 7 ? 5 : 10) * mag
  const t: number[] = []
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) t.push(+v.toPrecision(12))
  return { t, dec: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) }
}
function logTicks(x0: number, x1: number) {
  const t: number[] = []
  for (let d = Math.floor(x0) - 1; d <= Math.ceil(x1); d++) [1, 2, 5].forEach((m) => { const v = d + Math.log10(m); if (v >= x0 - 1e-9 && v <= x1 + 1e-9) t.push(v) })
  const keep = t.length > 9 ? t.filter((v) => Math.abs(v - Math.round(v)) < 1e-9) : t
  return { t: keep.length ? keep : [x0, x1], dec: 0, lab: (v: number) => { const p = Math.pow(10, v); return (p >= 1 ? String(Math.round(p)) : String(+p.toPrecision(2))).replace('.', ',') } }
}

/** Rendu d'un graphique du moteur de dépouillement (même géométrie que l'ancienne application), avec poignées déplaçables */
export function SpecChart({ spec, width = 640, height, onHandle, svgRef }: { spec: Spec; width?: number; height?: number; onHandle?: (h: Handle, x: number, spec: Spec) => void; svgRef?: React.Ref<SVGSVGElement> }) {
  const { ink: inkT, line: ln, tint: tn } = useInk()
  const local = React.useRef<SVGSVGElement>(null)
  const box = React.useRef<HTMLDivElement>(null)
  const [drag, setDrag] = React.useState<string | null>(null)
  const raf = React.useRef(0)
  const pend = React.useRef<{ h: Handle; x: number } | null>(null)
  React.useEffect(() => () => cancelAnimationFrame(raf.current), [])
  const [meas, setMeas] = React.useState(0)
  React.useEffect(() => {
    const el = box.current
    if (!el) return
    const on = () => setMeas(Math.max(280, Math.round(el.clientWidth)))
    on()
    const ro = new ResizeObserver(on)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const has2 = spec.series.some((s) => s.y2)
  const W = meas || width
  const H = height ?? Math.round(Math.max(215, Math.min(has2 ? 470 : 340, W * (has2 ? 0.52 : 0.6))))
  const m = { l: 48, r: has2 ? 46 : 12, t: 26, b: 38 }
  const xs: number[] = [], ys: number[] = [], ys2: number[] = []
  spec.series.forEach((s) => s.pts.forEach((p) => { if (ok(p[0]) && ok(p[1])) { xs.push(p[0]); (s.y2 ? ys2 : ys).push(p[1]) } }))
  ;(spec.vlines ?? []).forEach((v) => xs.push(v.x)); (spec.hlines ?? []).forEach((h) => ys.push(h.y)); (spec.marks ?? []).forEach((p) => { xs.push(p.x); ys.push(p.y) })
  if (!xs.length) return <div ref={box} className="flex h-24 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">{spec.title} : aucune donnée</div>
  let x0 = spec.xmin ?? Math.min(...xs), x1 = spec.xmax ?? Math.max(...xs)
  const y0 = spec.ymin ?? Math.min(...ys)
  let y1 = Math.max(...ys) * 1.07
  if (!(x1 > x0)) x1 = x0 + 1
  if (!(y1 > y0)) y1 = y0 + 1
  const hs = (spec.handles ?? []).map((h) => ({ ...h }))
  const hsP = hs.filter((h) => h.val)
  const xOf = (h: Handle) => (h.cont ? (h.x as number) : spec.series[h.s as number].pts[h.idx as number][0])
  const pw = (h: Handle) => 22 + ((h.label?.length ?? 0) + 1 + (h.val?.length ?? 0)) * 6.6
  const X = (x: number) => m.l + ((x - x0) / (x1 - x0)) * (W - m.l - m.r)
  // pastilles p1 / p2 / pf alignées sur une même ligne ; une pastille ne descend d'un rang que si elle en chevaucherait une autre
  const rowOf = new Map<string, number>()
  const ends: number[] = []
  ;[...hsP].sort((a, b) => X(xOf(a)) - X(xOf(b))).forEach((h) => {
    const l = X(xOf(h)) - pw(h) / 2, r = l + pw(h)
    let k = ends.findIndex((e) => l >= e + 6)
    if (k < 0) { k = ends.length; ends.push(r) } else ends[k] = r
    rowOf.set(h.id, k)
  })
  if (hsP.length) m.t = 14 + Math.max(1, ends.length) * 26
  const Y = (y: number) => H - m.b - ((y - y0) / (y1 - y0)) * (H - m.t - m.b)
  const z1 = Math.max(1, ...ys2) * 1.1
  const Y2 = (y: number) => H - m.b - (y / z1) * (H - m.t - m.b)
  const tx = spec.xlog ? logTicks(x0, x1) : niceTicks(x0, x1, Math.max(3, Math.floor(W / 90)))
  const lab = (tx as { lab?: (v: number) => string }).lab
  const ty = niceTicks(y0, y1, 5)
  const toX = (clientX: number) => {
    const sv = (local.current as SVGSVGElement), r = sv.getBoundingClientRect()
    const px = ((clientX - r.left) * W) / r.width
    return x0 + ((px - m.l) / (W - m.l - m.r)) * (x1 - x0)
  }
  const ref = (n: SVGSVGElement | null) => { (local as React.MutableRefObject<SVGSVGElement | null>).current = n; if (typeof svgRef === 'function') svgRef(n); else if (svgRef) (svgRef as React.MutableRefObject<SVGSVGElement | null>).current = n }
  const stopDrag = () => { if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0 } const q = pend.current; pend.current = null; if (q) onHandle?.(q.h, q.x, spec); setDrag(null) }
  // déplacement au clavier : ← → passent au palier voisin, Maj + ← → déplacent finement
  const stops = Array.from(new Set(spec.series.flatMap((s) => s.pts.map((p) => p[0])).filter(ok))).sort((a, b) => a - b)
  const keyMove = (h: Handle, ev: React.KeyboardEvent) => {
    if (!onHandle || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return
    ev.preventDefault()
    const cur = xOf(h), dir = ev.key === 'ArrowRight' ? 1 : -1
    let nx: number | undefined
    if (ev.shiftKey || !stops.length) nx = cur + dir * (x1 - x0) / 200
    else nx = dir > 0 ? stops.find((v) => v > cur + 1e-9) : [...stops].reverse().find((v) => v < cur - 1e-9)
    if (nx !== undefined && ok(nx)) onHandle(h, nx, spec)
  }
  const dragProps = (h: Handle) => ({
    style: { cursor: 'ew-resize', touchAction: 'none', outline: 'none' } as React.CSSProperties,
    tabIndex: onHandle && (h.cont || h.val) ? 0 : -1,
    role: 'slider',
    'aria-label': `${h.label}${h.val ? ' = ' + h.val + (/\d/.test(h.val) ? ' MPa' : '') : ''} : flèches gauche/droite pour déplacer, Maj pour un pas fin`,
    'aria-valuenow': ok(xOf(h)) ? +xOf(h).toFixed(4) : undefined,
    'aria-valuetext': h.val,
    className: 'gd-handle',
    onKeyDown: (ev: React.KeyboardEvent) => keyMove(h, ev),
    onPointerCancel: stopDrag,
    onLostPointerCapture: () => { if (drag === h.id) stopDrag() },
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId); setDrag(h.id) },
    onPointerMove: (e: React.PointerEvent) => {
      if (drag !== h.id) return
      // un seul recalcul par image : les mouvements intermédiaires de la souris sont regroupés
      pend.current = { h, x: toX(e.clientX) }
      if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; const q = pend.current; pend.current = null; if (q) onHandle?.(q.h, q.x, spec) })
    },
    onPointerUp: (e: React.PointerEvent) => { try { (e.currentTarget as Element).releasePointerCapture(e.pointerId) } catch { /* ignoré */ } setDrag(null) },
  })

  return (
    <div ref={box}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none" role="img" aria-label={spec.title} style={{ fontSize: 11, fill: 'hsl(var(--foreground))' }}>
        {!spec.hideTitle && <text x={m.l} y={15} fontWeight={650} fontSize={12.5}>{spec.title}</text>}
        {tx.t.map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={m.t} y2={H - m.b} stroke="hsl(var(--border))" /><text x={X(v)} y={H - m.b + 14} textAnchor="middle" fill="hsl(var(--muted-foreground))">{lab ? lab(v) : f(v, tx.dec)}</text></g>)}
        {ty.t.map((v) => <g key={'y' + v}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="hsl(var(--border))" /><text x={m.l - 5} y={Y(v) + 4} textAnchor="end" fill="hsl(var(--muted-foreground))">{f(v, ty.dec)}</text></g>)}
        {(spec.bands ?? []).map((b, i) => <rect key={i} x={X(b.x0)} y={m.t} width={Math.max(0, X(b.x1) - X(b.x0))} height={H - m.t - m.b} fill={b.fill} opacity={0.11} />)}
        <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} fill="none" stroke="hsl(var(--border))" />
        {has2 && niceTicks(0, z1, 5).t.map((v) => <text key={'y2' + v} x={W - m.r + 5} y={Y2(v) + 4} fill={inkT(PAL.c5)}>{f(v, 0)}</text>)}
        {has2 && <text x={W - 8} y={(m.t + H - m.b) / 2} textAnchor="middle" fill={inkT(PAL.c5)} transform={`rotate(90 ${W - 8} ${(m.t + H - m.b) / 2})`}>{spec.y2l}</text>}
        <text x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle" fill="hsl(var(--muted-foreground))">{spec.xl}</text>
        <text x={12} y={(m.t + H - m.b) / 2} textAnchor="middle" fill="hsl(var(--muted-foreground))" transform={`rotate(-90 12 ${(m.t + H - m.b) / 2})`}>{spec.yl}</text>
        {(spec.hlines ?? []).map((h, i) => <g key={'h' + i}><line x1={m.l} x2={W - m.r} y1={Y(h.y)} y2={Y(h.y)} stroke={ln(PAL.c4)} strokeDasharray="6 4" opacity={0.8} /><text x={m.l + 5} y={Y(h.y) - 3} fill={inkT(PAL.c4)}>{h.label}</text></g>)}
        {(spec.vlines ?? []).map((v, i) => <line key={'v' + i} x1={X(v.x)} x2={X(v.x)} y1={m.t} y2={H - m.b} stroke={ln(PAL.c1)} strokeDasharray="3 3" opacity={0.6} />)}
        {spec.series.map((s, si) => {
          const pp = s.pts.filter((p) => ok(p[0]) && ok(p[1])), YY = s.y2 ? Y2 : Y
          return (
            <g key={si}>
              {s.line && pp.length > 1 && <polyline fill="none" stroke={ln(s.color)} strokeWidth={s.w || 2} strokeDasharray={s.dash} strokeLinejoin="round" points={pp.map((p) => `${X(p[0]).toFixed(1)},${YY(p[1]).toFixed(1)}`).join(' ')} />}
              {s.dots && pp.map((p, i) => <circle key={i} cx={X(p[0])} cy={YY(p[1])} r={s.r || 3} fill={ln(s.color)} />)}
            </g>
          )
        })}
        {(spec.marks ?? []).map((p, i) => <g key={'m' + i}><path d={`M${X(p.x)} ${Y(p.y) - 7}l7 7l-7 7l-7 -7z`} fill={ln(PAL.c2)} stroke="hsl(var(--card))" /><text x={X(p.x) > W - 90 ? X(p.x) - 10 : X(p.x) + 9} y={Y(p.y) + 4} textAnchor={X(p.x) > W - 90 ? 'end' : 'start'} fontWeight={700} fill={inkT(PAL.c3)}>{p.label}</text></g>)}
        {hs.map((h, k) => {
          if (h.val) {
            const px = X(xOf(h)), col = ln(h.color || PAL.c2), pill = ink(h.color || PAL.c2, false, 5.4), w = pw(h), fy = 8 + (rowOf.get(h.id) ?? 0) * 26 + 11, by = H - m.b
            return (
              <g key={'hd' + h.id}>
                <line x1={px} x2={px} y1={fy + 11} y2={by} stroke={col} strokeWidth={1.6} />
                {ok(h.y) && <circle cx={px} cy={Y(h.y)} r={6} fill="hsl(var(--card))" stroke={col} strokeWidth={2.4} />}
                <g {...dragProps(h)}>
                  <rect x={px - w / 2} y={fy - 11} width={w} height={22} rx={11} fill={pill} />
                  <text x={px} y={fy + 4} textAnchor="middle" fontWeight={650} fontSize={11.5} style={{ fill: '#fff', fontVariantNumeric: 'tabular-nums' }}>{h.label} {h.val}</text>
                  <circle cx={px} cy={by} r={11} fill="hsl(var(--card))" stroke={col} strokeWidth={2.2} />
                  <path d={`M${px - 5} ${by}h10M${px - 5} ${by}l2.5 -2.5M${px - 5} ${by}l2.5 2.5M${px + 5} ${by}l-2.5 -2.5M${px + 5} ${by}l-2.5 2.5`} stroke={col} strokeWidth={1.5} fill="none" strokeLinecap="round" />
                </g>
              </g>
            )
          }
          const p = h.cont ? [h.x as number, h.y as number] : spec.series[h.s as number]?.pts[h.idx as number]
          if (!p) return null
          const px = X(p[0]), py = ok(p[1]) ? Y(p[1]) : H - m.b, fy = m.t + 12 + k * 22
          return (
            <g key={'hd' + h.id}>
              <line x1={px} x2={px} y1={fy} y2={py} stroke={ln(PAL.c2)} strokeWidth={1.5} />
              {!(h.cont && !ok(h.y)) && <circle cx={px} cy={py} r={6} fill="hsl(var(--card))" stroke={ln(PAL.c2)} strokeWidth={2.5} />}
              <g {...dragProps(h)}><circle cx={px} cy={fy} r={11} fill={tn(PAL.hf)} stroke={ln(PAL.c2)} strokeWidth={2} /><text x={px} y={fy + 4} textAnchor="middle" fontWeight={700} style={{ fill: inkT(PAL.c3) }}>{h.label}</text></g>
            </g>
          )
        })}
      </svg>
      {spec.legend && <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">{spec.legend.map(([c, l]) => <span key={l} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ln(c) }} />{l}</span>)}</div>}
    </div>
  )
}
