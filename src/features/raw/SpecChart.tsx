import * as React from 'react'
import { ink, useInk } from '@/lib/ink'
import { cn } from '@/lib/utils'

/** Spécification de graphique produite par le moteur de dépouillement (vues d'un essai) */
export interface Handle { id: string; label: string; val?: string; s?: number; idx?: number; cont?: boolean; x?: number; y?: number; color?: string }
export interface Spec {
  id: string; title: string; xl: string; yl: string; y2l?: string; xmin?: number; xmax?: number; ymin?: number; xlog?: boolean; hideTitle?: boolean
  series: { pts: number[][]; line?: boolean; dots?: boolean; color: string; r?: number; w?: number; dash?: string; y2?: boolean }[]
  vlines?: { x: number }[]; hlines?: { y: number; label: string }[]; marks?: { x: number; y: number; label: string }[]
  bands?: { x0: number; x1: number; fill: string }[]; handles?: Handle[]; legend?: [string, string][]
}
type Dom = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; mt: number }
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
  // courbes masquées depuis la légende (par couleur), mémorisées par graphique
  const hideKey = 'gd-spec-hide-' + spec.id
  const [hid, setHid] = React.useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(hideKey) || '[]')) } catch { return new Set() } })
  const togHid = (c: string) => setHid((h) => { const n = new Set(h); if (n.has(c)) n.delete(c); else n.add(c); try { localStorage.setItem(hideKey, JSON.stringify([...n])) } catch { /* stockage indisponible */ } return n })
  const box = React.useRef<HTMLDivElement>(null)
  const [drag, setDrag] = React.useState<string | null>(null)
  const [zoom, setZoom] = React.useState<{ x0: number; x1: number; y0: number; y1: number } | null>(null)
  const [brush, setBrush] = React.useState(false)
  const [sel, setSel] = React.useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null)
  const [tip, setTip] = React.useState<{ px: number; py: number; col: string; lines: string[] } | null>(null)
  const view = React.useRef<Dom | null>(null)
  const anim = React.useRef(0)
  const [, force] = React.useReducer((x: number) => x + 1, 0)
  const uid = React.useId().replace(/:/g, '')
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
  const hs = (spec.handles ?? []).map((h) => ({ ...h }))
  const hsP = hs.filter((h) => h.val)
  const xOf = (h: Handle) => (h.cont ? (h.x as number) : spec.series[h.s as number].pts[h.idx as number][0])
  const pw = (h: Handle) => 22 + ((h.label?.length ?? 0) + 1 + (h.val?.length ?? 0)) * 6.6

  /* ---- domaine : ajusté aux points mesurés (séries à points), p1/p2/pf compris ; courbes extrapolées, VL et pLM hors cadre signalées au bord */
  const xs: number[] = [], ys: number[] = [], ys2: number[] = []
  const dotted = spec.series.filter((q) => q.dots)
  ;(dotted.length ? dotted : spec.series).forEach((q) => q.pts.forEach((p) => { if (ok(p[0]) && ok(p[1])) { xs.push(p[0]); (q.y2 ? ys2 : ys).push(p[1]) } }))
  spec.series.filter((q) => q.y2 && !q.dots).forEach((q) => q.pts.forEach((p) => { if (ok(p[1]) && !dotted.some((d) => d.y2)) ys2.push(p[1]) }))
  hs.forEach((h) => { const x = h.cont ? h.x : spec.series[h.s as number]?.pts[h.idx as number]?.[0]; if (ok(x)) xs.push(x); if (ok(h.y) && h.cont) ys.push(h.y as number) })
  ;(spec.vlines ?? []).forEach((v) => xs.push(v.x))
  if (!ys.length) spec.series.filter((q) => !q.y2).forEach((q) => q.pts.forEach((p) => { if (ok(p[1])) ys.push(p[1]) }))
  const empty = !xs.length || !ys.length
  const nb = (lo: number, hi: number, n: number) => { // bornes « rondes » : multiples du pas des graduations
    if (!(hi > lo)) return [lo, lo + 1]
    const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), fr = raw / mag, st = (fr < 1.5 ? 1 : fr < 3 ? 2 : fr < 7 ? 5 : 10) * mag
    return [Math.floor(lo / st + 1e-9) * st, Math.ceil(hi / st - 1e-9) * st]
  }
  const nX = Math.max(3, Math.floor(W / 90))
  let tgt: Dom = { x0: 0, x1: 1, y0: 0, y1: 1, z0: 0, z1: 1, mt: m.t }
  if (!empty) {
    const xlo = spec.xmin ?? Math.min(...xs), xhi = spec.xmax ?? Math.max(...xs), padX = (xhi - xlo) * 0.03
    const [a0, a1] = spec.xlog ? [xlo, xhi] : nb(spec.xmin ?? xlo - padX, spec.xmax ?? xhi + padX, nX)
    const ylo = spec.ymin ?? Math.min(...ys), yhi = Math.max(...ys)
    const [b0, b1] = nb(spec.ymin ?? ylo - (yhi - ylo) * 0.04, yhi + (yhi - ylo) * 0.06, 5)
    const [, c1] = nb(0, Math.max(1, ...ys2) * 1.05, 5)
    tgt = { x0: spec.xmin ?? a0, x1: spec.xmax ?? a1, y0: spec.ymin ?? b0, y1: b1, z0: 0, z1: c1, mt: m.t }
    if (zoom) { const fz = (v: number) => tgt.z0 + ((v - tgt.y0) / (tgt.y1 - tgt.y0)) * (tgt.z1 - tgt.z0); tgt = { ...tgt, ...zoom, z0: fz(zoom.y0), z1: fz(zoom.y1) } }
    // rangées des pastilles calculées sur le domaine cible
    const Xt = (x: number) => m.l + ((x - tgt.x0) / (tgt.x1 - tgt.x0)) * (W - m.l - m.r)
    const ends: number[] = []
    ;[...hsP].sort((a, b) => Xt(xOf(a)) - Xt(xOf(b))).forEach((h) => { const l = Xt(xOf(h)) - pw(h) / 2; let k = ends.findIndex((e) => l >= e + 6); if (k < 0) { k = ends.length; ends.push(l + pw(h)) } else ends[k] = l + pw(h) })
    if (hsP.length) tgt.mt = 14 + Math.max(1, ends.length) * 26
  }
  const tkey = [tgt.x0, tgt.x1, tgt.y0, tgt.y1, tgt.z0, tgt.z1, tgt.mt].map((v) => v.toPrecision(6)).join('|')
  // transition douce vers le nouveau domaine ; pendant un glissement, l'échelle est figée (pas de saut)
  React.useEffect(() => {
    if (drag) return
    const from = view.current, to = tgt
    if (!from) { view.current = to; force(); return }
    const t0 = performance.now(), dur = 260
    cancelAnimationFrame(anim.current)
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3)
      view.current = Object.fromEntries((Object.keys(to) as (keyof Dom)[]).map((q) => [q, from[q] + (to[q] - from[q]) * e])) as unknown as Dom
      force()
      if (k < 1) anim.current = requestAnimationFrame(step)
    }
    anim.current = requestAnimationFrame(step)
  }, [tkey, drag]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => () => cancelAnimationFrame(anim.current), [])
  if (empty) return <div ref={box} className="flex h-24 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">{spec.title} : aucune donnée</div>
  const D = view.current ?? tgt
  const { x0, x1, y0, y1, z0, z1 } = D
  m.t = D.mt
  const X = (x: number) => m.l + ((x - x0) / (x1 - x0)) * (W - m.l - m.r)
  const rowOf = new Map<string, number>()
  {
    const ends: number[] = []
    ;[...hsP].sort((a, b) => X(xOf(a)) - X(xOf(b))).forEach((h) => { const l = X(xOf(h)) - pw(h) / 2; let k = ends.findIndex((e) => l >= e + 6); if (k < 0) { k = ends.length; ends.push(l + pw(h)) } else ends[k] = l + pw(h); rowOf.set(h.id, k) })
  }
  const Y = (y: number) => H - m.b - ((y - y0) / (y1 - y0)) * (H - m.t - m.b)
  const Y2 = (y: number) => H - m.b - ((y - z0) / (z1 - z0)) * (H - m.t - m.b)
  const tx = spec.xlog ? logTicks(x0, x1) : niceTicks(x0, x1, nX)
  const lab = (tx as { lab?: (v: number) => string }).lab
  const ty = niceTicks(y0, y1, 5)
  const inX = (v: number) => v >= x0 - 1e-9 && v <= x1 + 1e-9, inY = (v: number) => v >= y0 - 1e-9 && v <= y1 + 1e-9
  const pxToData = (px: number, py: number) => ({ x: x0 + ((px - m.l) / (W - m.l - m.r)) * (x1 - x0), y: y0 + ((H - m.b - py) / (H - m.t - m.b)) * (y1 - y0) })
  const svgPt = (ev: React.PointerEvent) => { const r = (local.current as SVGSVGElement).getBoundingClientRect(); return { x: ((ev.clientX - r.left) * W) / r.width, y: ((ev.clientY - r.top) * H) / r.height } }
  // infobulle : point mesuré le plus proche du curseur (rayon 14 px), nom de la courbe, abscisse et ordonnée
  const onHover = (ev: React.PointerEvent) => {
    if (drag || sel || brush) { if (tip) setTip(null); return }
    const q = svgPt(ev); let best: { d: number; px: number; py: number; s: Spec['series'][number]; p: number[] } | null = null
    spec.series.forEach((sr) => {
      if (!sr.dots || hid.has(sr.color)) return
      const YY = sr.y2 ? Y2 : Y
      sr.pts.forEach((p) => { if (!ok(p[0]) || !ok(p[1])) return; const px = X(p[0]), py = YY(p[1]), d = Math.hypot(px - q.x, py - q.y); if (d <= 14 && (!best || d < best.d)) best = { d, px, py, s: sr, p } })
    })
    if (!best) { if (tip) setTip(null); return }
    const b = best as { px: number; py: number; s: Spec['series'][number]; p: number[] }
    const name = spec.legend?.find(([c]) => c === b.s.color)?.[1]
    setTip({ px: b.px, py: b.py, col: b.s.color, lines: [...(name ? [name] : []), `${spec.xl} : ${f(b.p[0], 3)}`, `${(b.s.y2 ? spec.y2l : spec.yl) ?? ''} : ${f(b.p[1], Math.abs(b.p[1]) < 10 ? 2 : 1)}`] })
  }
  const clip = 'clip-' + uid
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

  // sélection d'une zone à agrandir (mode loupe)
  const pw0 = W - m.l - m.r, ph0 = H - m.t - m.b
  const clampP = (q: { x: number; y: number }) => ({ x: Math.max(m.l, Math.min(W - m.r, q.x)), y: Math.max(m.t, Math.min(H - m.b, q.y)) })
  const brushProps = {
    style: { cursor: 'crosshair', touchAction: 'none' } as React.CSSProperties,
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId); const q = clampP(svgPt(e)); setSel({ a: q, b: q }) },
    onPointerMove: (e: React.PointerEvent) => { if (sel) setSel({ a: sel.a, b: clampP(svgPt(e)) }) },
    onPointerUp: () => {
      if (sel && Math.abs(sel.b.x - sel.a.x) > 8 && Math.abs(sel.b.y - sel.a.y) > 8) {
        const p = pxToData(Math.min(sel.a.x, sel.b.x), Math.max(sel.a.y, sel.b.y)), q = pxToData(Math.max(sel.a.x, sel.b.x), Math.min(sel.a.y, sel.b.y))
        setZoom({ x0: p.x, x1: q.x, y0: p.y, y1: q.y }); setBrush(false)
      }
      setSel(null)
    },
    onPointerCancel: () => setSel(null),
  }
  const edge = (txt: string, col: string, x: number, y: number, dir: 'u' | 'd' | 'l' | 'r') => {
    const tri = { u: `M${x} ${y - 5}l5 8h-10z`, d: `M${x} ${y + 5}l5 -8h-10z`, l: `M${x - 5} ${y}l8 -5v10z`, r: `M${x + 5} ${y}l-8 -5v10z` }[dir]
    const tx0 = dir === 'r' ? x - 9 : x + 9, anc = dir === 'r' ? 'end' : 'start', ty0 = dir === 'u' ? y + 14 : dir === 'd' ? y - 6 : y + 4
    return <g key={'e' + txt}><path d={tri} fill={ln(col)} /><text x={dir === 'u' || dir === 'd' ? x + 8 : tx0} y={ty0} textAnchor={anc} fontWeight={650} fill={inkT(col)}>{txt}</text></g>
  }

  return (
    <div ref={box}>
      <div className="mb-1 flex justify-end gap-1">
        <button type="button" onClick={() => { setBrush((b) => !b); setSel(null) }} aria-pressed={brush} title="Zoomer sur une zone : tracez un rectangle sur la courbe"
          className={'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs ' + (brush ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5M8 11h6M11 8v6" /></svg>
          <span className="hidden sm:inline">{brush ? 'Tracez la zone' : 'Zoom'}</span>
        </button>
        {zoom && <button type="button" onClick={() => setZoom(null)} className="inline-flex h-7 items-center rounded-md border bg-card px-2 text-xs text-muted-foreground hover:text-foreground">Vue entière</button>}
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none" role="img" aria-label={spec.title} style={{ fontSize: 11, fill: 'hsl(var(--foreground))' }} onPointerMove={onHover} onPointerLeave={() => setTip(null)}>
        <defs><clipPath id={clip}><rect x={m.l} y={m.t} width={pw0} height={ph0} /></clipPath></defs>
        {!spec.hideTitle && <text x={m.l} y={15} fontWeight={650} fontSize={12.5}>{spec.title}</text>}
        {tx.t.map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={m.t} y2={H - m.b} stroke="hsl(var(--border))" /><text x={X(v)} y={H - m.b + 14} textAnchor="middle" fill="hsl(var(--muted-foreground))">{lab ? lab(v) : f(v, tx.dec)}</text></g>)}
        {ty.t.map((v) => <g key={'y' + v}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="hsl(var(--border))" /><text x={m.l - 5} y={Y(v) + 4} textAnchor="end" fill="hsl(var(--muted-foreground))">{f(v, ty.dec)}</text></g>)}
        <g clipPath={`url(#${clip})`}>
        {(spec.bands ?? []).filter((b) => !hid.has(b.fill)).map((b, i) => <rect key={i} x={X(b.x0)} y={m.t} width={Math.max(0, X(b.x1) - X(b.x0))} height={H - m.t - m.b} fill={b.fill} opacity={0.11} />)}
        </g>
        <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} fill="none" stroke="hsl(var(--border))" />
        {has2 && niceTicks(z0, z1, 5).t.map((v) => <text key={'y2' + v} x={W - m.r + 5} y={Y2(v) + 4} fill={inkT(PAL.c5)}>{f(v, 0)}</text>)}
        {has2 && <text x={W - 8} y={(m.t + H - m.b) / 2} textAnchor="middle" fill={inkT(PAL.c5)} transform={`rotate(90 ${W - 8} ${(m.t + H - m.b) / 2})`}>{spec.y2l}</text>}
        <text x={(m.l + W - m.r) / 2} y={H - 5} textAnchor="middle" fill="hsl(var(--muted-foreground))">{spec.xl}</text>
        <text x={12} y={(m.t + H - m.b) / 2} textAnchor="middle" fill="hsl(var(--muted-foreground))" transform={`rotate(-90 12 ${(m.t + H - m.b) / 2})`}>{spec.yl}</text>
        <g clipPath={`url(#${clip})`}>
        {(spec.hlines ?? []).filter((h) => inY(h.y)).map((h, i) => <g key={'h' + i}><line x1={m.l} x2={W - m.r} y1={Y(h.y)} y2={Y(h.y)} stroke={ln(PAL.c4)} strokeDasharray="6 4" opacity={0.8} /><text x={m.l + 5} y={Y(h.y) - 3} fill={inkT(PAL.c4)}>{h.label}</text></g>)}
        {(spec.vlines ?? []).map((v, i) => <line key={'v' + i} x1={X(v.x)} x2={X(v.x)} y1={m.t} y2={H - m.b} stroke={ln(PAL.c1)} strokeDasharray="3 3" opacity={0.6} />)}
        {spec.series.map((s, si) => {
          if (hid.has(s.color)) return null
          const pp = s.pts.filter((p) => ok(p[0]) && ok(p[1])), YY = s.y2 ? Y2 : Y
          return (
            <g key={si}>
              {s.line && pp.length > 1 && <polyline fill="none" stroke={ln(s.color)} strokeWidth={s.w || 2} strokeDasharray={s.dash} strokeLinejoin="round" points={pp.map((p) => `${X(p[0]).toFixed(1)},${YY(p[1]).toFixed(1)}`).join(' ')} />}
              {s.dots && pp.map((p, i) => <circle key={i} cx={X(p[0])} cy={YY(p[1])} r={s.r || 3} fill={ln(s.color)} />)}
            </g>
          )
        })}
        {(spec.marks ?? []).filter((p) => inX(p.x) && inY(p.y)).map((p, i) => <g key={'m' + i}><path d={`M${X(p.x)} ${Y(p.y) - 7}l7 7l-7 7l-7 -7z`} fill={ln(PAL.c2)} stroke="hsl(var(--card))" /><text x={X(p.x) > W - 90 ? X(p.x) - 10 : X(p.x) + 9} y={Y(p.y) + 4} textAnchor={X(p.x) > W - 90 ? 'end' : 'start'} fontWeight={700} fill={inkT(PAL.c3)}>{p.label}</text></g>)}
        </g>
        {(spec.hlines ?? []).filter((h) => !inY(h.y)).map((h) => edge(`${h.label} (${f(h.y, 0)})`, PAL.c4, m.l + 8, h.y > y1 ? m.t + 6 : H - m.b - 6, h.y > y1 ? 'u' : 'd'))}
        {(spec.marks ?? []).filter((p) => !(inX(p.x) && inY(p.y))).map((p) => {
          const cx = Math.max(m.l + 8, Math.min(W - m.r - 8, X(p.x))), cy = Math.max(m.t + 8, Math.min(H - m.b - 8, Y(p.y)))
          return edge(p.label, PAL.c2, cx, cy, p.x > x1 ? 'r' : p.x < x0 ? 'l' : p.y > y1 ? 'u' : 'd')
        })}
        {hs.map((h, k) => {
          if (!inX(xOf(h))) return null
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
        {tip && (() => {
          const w = Math.max(...tip.lines.map((l) => l.length)) * 6 + 16, h = tip.lines.length * 15 + 8
          const tx0 = tip.px + 12 + w > W - 4 ? tip.px - 12 - w : tip.px + 12, ty0 = Math.max(4, Math.min(H - h - 4, tip.py - h - 8))
          return <g pointerEvents="none"><circle cx={tip.px} cy={tip.py} r={6} fill="none" stroke={ln(tip.col)} strokeWidth={2} /><rect x={tx0} y={ty0} width={w} height={h} rx={5} fill="hsl(var(--popover))" stroke="hsl(var(--border))" />{tip.lines.map((l, i) => <text key={i} x={tx0 + 8} y={ty0 + 15 + i * 15} fontWeight={i === 0 && tip.lines.length > 2 ? 650 : 400} style={{ fill: 'hsl(var(--popover-foreground))' }}>{l}</text>)}</g>
        })()}
        {brush && <rect x={m.l} y={m.t} width={pw0} height={ph0} fill="transparent" {...brushProps} />}
        {sel && <rect x={Math.min(sel.a.x, sel.b.x)} y={Math.min(sel.a.y, sel.b.y)} width={Math.abs(sel.b.x - sel.a.x)} height={Math.abs(sel.b.y - sel.a.y)} fill="hsl(var(--primary) / 0.12)" stroke="hsl(var(--primary))" strokeDasharray="4 3" pointerEvents="none" />}
      </svg>
      {spec.legend && <div className="mt-1 flex flex-wrap gap-x-1 gap-y-0.5 text-xs text-muted-foreground">{spec.legend.map(([c, l]) => { const off = hid.has(c); return <button key={l} type="button" aria-pressed={!off} title={off ? 'Afficher cette courbe' : 'Masquer cette courbe'} onClick={() => togHid(c)} className={cn('inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-accent hover:text-foreground', off && 'opacity-45 line-through')}><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: off ? 'transparent' : ln(c), boxShadow: `inset 0 0 0 1.5px ${ln(c)}` }} />{l}</button> })}</div>}
    </div>
  )
}
