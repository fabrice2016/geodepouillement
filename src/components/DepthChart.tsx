import * as React from 'react'
import type { Layer, Param, Row, Sondage } from '@/core/types'
import { ok } from '@/core/geocore'
import { depthMax } from '@/core/calc'
import { fmtP, pv } from '@/core/catalog'
import type { Project } from '@/core/types'

export interface Series { id: string; param: Param; testKey: string; color: string; continuous: boolean }

const niceStep = (span: number, n: number) => {
  const raw = span / Math.max(1, n), e = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / e
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e
}
const niceMax = (v: number) => {
  if (!(v > 0)) return 1
  const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e
}
const fmtTick = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 3 })
const fmtSci = (v: number) => (v >= 0.01 && v < 10000 ? fmtTick(v) : v.toExponential(0).replace('e', 'E'))
const fmtZ = (z: number) => z.toLocaleString('fr-FR', { maximumFractionDigits: 2 })

const MUTED = 'hsl(var(--muted-foreground))'
const BG = 'hsl(var(--card))'
const WATER = '#1d7fd1'

/** Profils en profondeur : colonne des couches, un panneau par série, axe vertical commun, strates en fond, valeurs étiquetées */
export function DepthChart({ project, sd, rows, series, height = 420, onPickRow }: { project: Project; sd: Sondage; rows: Row[]; series: Series[]; height?: number; onPickRow?: (i: number) => void }) {
  // les panneaux se partagent la largeur disponible (130 px au minimum)
  const box = React.useRef<HTMLDivElement>(null)
  const [avail, setAvail] = React.useState(0)
  React.useEffect(() => { const el = box.current; if (!el) return; const on = () => setAvail(el.clientWidth); on(); const ro = new ResizeObserver(on); ro.observe(el); return () => ro.disconnect() }, [])
  const dm = Math.max(1, depthMax(sd), ...rows.map((r) => r.z))
  const layer = (id: string): Layer | undefined => project.layers.find((l) => l.id === id)
  const hasStrata = sd.strata.length > 0
  // colonne des couches plus étroite quand la place manque
  const padT = 40, padB = 14, axis = 40, gap = 12
  const colW = !hasStrata ? 0 : avail && avail < 640 ? 92 : 118
  const left = axis + (hasStrata ? colW + gap : 0)
  const pw = Math.max(130, series.length && avail ? Math.floor((avail - left - 4) / series.length - gap) : 170)
  const plotH = height - padT - padB
  const y = (z: number) => padT + (z / dm) * plotH
  const ticks: number[] = []
  const step = dm > 40 ? 10 : dm > 15 ? 5 : dm > 6 ? 2 : 1
  for (let t = 0; t <= dm + 1e-9; t += step) ticks.push(t)
  const W = left + series.length * (pw + gap)
  const nappe = ok(sd.nappe) && (sd.nappe as number) <= dm ? (sd.nappe as number) : null

  return (
    <div ref={box} className="overflow-x-auto scroll-thin">
      <svg width={Math.max(W, 200)} height={height} className="block" role="img" aria-label="Profils des mesures en profondeur" fontFamily="inherit">
        {/* axe des profondeurs */}
        <text x={4} y={padT - 8} fontSize={10} fill={MUTED}>z (m)</text>
        {ticks.map((t) => (<g key={t}><text x={axis - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill={MUTED} className="tabular-nums">{fmtZ(t)}</text><line x1={axis} x2={W} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray="2 3" /></g>))}

        {/* colonne des couches : nom, épaisseur */}
        {hasStrata && (
          <g>
            <text x={axis} y={padT - 8} fontSize={10.5} fontWeight={600} fill="hsl(var(--foreground))">Couches</text>
            {sd.strata.map((t) => {
              const l = layer(t.layerId), y0 = y(t.top), h = Math.max(0, y(t.base) - y0)
              const name = l?.name ?? 'Couche'
              const maxCh = Math.floor((colW - 12) / 5.6)
              const label = name.length > maxCh ? name.slice(0, maxCh - 1) + '…' : name
              return (
                <g key={t.id}>
                  <title>{`${name} · ${fmtZ(t.top)} – ${fmtZ(t.base)} m`}</title>
                  <rect x={axis} y={y0} width={colW} height={h} fill={l?.color ?? '#ccc'} fillOpacity={0.55} />
                  <line x1={axis} x2={axis + colW} y1={y0} y2={y0} stroke="hsl(var(--foreground))" strokeOpacity={0.35} />
                  {h >= 13 && <text x={axis + 6} y={y0 + Math.min(h / 2, 22) + 4} fontSize={10.5} fontWeight={500} fill="hsl(var(--foreground))">{label}</text>}
                  {h >= 28 && <text x={axis + 6} y={y0 + Math.min(h / 2, 22) + 17} fontSize={9.5} fill="hsl(var(--foreground))" fillOpacity={0.65} className="tabular-nums">{`${fmtZ(t.top)} – ${fmtZ(t.base)} m`}</text>}
                </g>
              )
            })}
            <rect x={axis} y={padT} width={colW} height={plotH} fill="none" stroke="hsl(var(--border))" />
          </g>
        )}

        {series.map((s, i) => {
          const x0 = left + i * (pw + gap)
          const vals = rows.map((r) => ({ z: r.z, v: pv(s.testKey, s.param, r, { proj: project, sd }) })).filter((q): q is { z: number; v: number } => ok(q.v))
          const log = !!s.param.log && vals.length > 0 && vals.every((q) => q.v > 0)
          const max = Math.max(...vals.map((q) => q.v), 0)
          const min = Math.min(...vals.map((q) => q.v), 0)
          let lo: number, hi: number
          if (log) { lo = Math.pow(10, Math.floor(Math.log10(Math.min(...vals.map((q) => q.v), 1)))); hi = Math.pow(10, Math.ceil(Math.log10(max || 1))); if (hi <= lo) hi = lo * 10 }
          else { lo = min < 0 ? -niceMax(-min) : 0; hi = niceMax(max) }
          const inL = x0 + 8, inR = x0 + pw - 8
          const x = (v: number) => inL + (((log ? Math.log10(v) - Math.log10(lo) : v - lo) / (log ? Math.log10(hi) - Math.log10(lo) : hi - lo || 1)) * (inR - inL))
          // graduations horizontales
          const xt: number[] = []
          if (log) { for (let d = lo; d <= hi * 1.0001; d *= 10) xt.push(d) }
          else { const st = niceStep(hi - lo, pw >= 300 ? 5 : 4); for (let v = lo; v <= hi + st * 1e-6; v += st) xt.push(Math.round(v / st) * st) }
          // étiquettes des valeurs (points discrets) : à droite du point, à gauche près du bord ; on alterne si deux étiquettes voisines se chevauchent
          const labels: { x: number; y: number; anchor: 'start' | 'end'; t: string }[] = []
          if (!s.continuous) {
            let lastY = -99, lastSide: 'start' | 'end' = 'end'
            for (const q of [...vals].sort((a, b) => a.z - b.z)) {
              const cx = x(q.v), cy = y(q.z), t = fmtP(q.v, s.param), wTxt = t.length * 6 + 8
              let side: 'start' | 'end' = 'start'
              if (cy - lastY < 12 && side === lastSide) side = 'end'
              if (side === 'start' && cx + wTxt > inR + 6) side = 'end'
              if (side === 'end' && cx - wTxt < x0) side = 'start'
              labels.push({ x: side === 'start' ? cx + 7 : cx - 7, y: cy + 3.5, anchor: side, t })
              lastY = cy; lastSide = side
            }
          }
          return (
            <g key={s.id}>
              {/* en-tête : paramètre, unité, graduations */}
              <text x={x0} y={12} fontSize={11.5} fontWeight={600} fill={s.color}>{s.param.l}</text>
              <text x={x0 + pw} y={12} textAnchor="end" fontSize={10} fill={MUTED}>{s.param.u}</text>
              {xt.map((v, k) => <text key={k} x={x(v)} y={padT - 8} textAnchor={k === 0 ? 'start' : k === xt.length - 1 ? 'end' : 'middle'} fontSize={9.5} fill={MUTED} className="tabular-nums">{log ? fmtSci(v) : fmtTick(v)}</text>)}

              {/* fond : strates */}
              <rect x={x0} y={padT} width={pw} height={plotH} fill="hsl(var(--muted))" fillOpacity={0.35} />
              {sd.strata.map((t) => <rect key={t.id} x={x0} y={y(t.top)} width={pw} height={Math.max(0, y(t.base) - y(t.top))} fill={layer(t.layerId)?.color ?? '#ccc'} fillOpacity={0.22} />)}
              {sd.strata.map((t) => <line key={'b' + t.id} x1={x0} x2={x0 + pw} y1={y(t.top)} y2={y(t.top)} stroke="hsl(var(--foreground))" strokeOpacity={0.18} />)}
              {xt.map((v, k) => <line key={'g' + k} x1={x(v)} x2={x(v)} y1={padT} y2={padT + plotH} stroke="hsl(var(--foreground))" strokeOpacity={0.09} />)}
              <rect x={x0} y={padT} width={pw} height={plotH} fill="none" stroke="hsl(var(--border))" />

              {vals.length === 0 && <text x={x0 + pw / 2} y={padT + plotH / 2} textAnchor="middle" fontSize={11} fill={MUTED}>aucune valeur</text>}
              {s.continuous && vals.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth={1.5} strokeLinejoin="round" points={vals.map((q) => `${x(q.v)},${y(q.z)}`).join(' ')} />}
              {!s.continuous && vals.length > 1 && <polyline fill="none" stroke={s.color} strokeOpacity={0.55} strokeWidth={1.2} strokeLinejoin="round" points={[...vals].sort((a, b) => a.z - b.z).map((q) => `${x(q.v)},${y(q.z)}`).join(' ')} />}
              {!s.continuous && vals.map((q, k) => <circle key={k} cx={x(q.v)} cy={y(q.z)} r={4} fill={s.color} stroke={BG} strokeWidth={1.5} onClick={() => onPickRow?.(rows.findIndex((r) => r.z === q.z))} style={{ cursor: onPickRow ? 'pointer' : undefined }}><title>{`z = ${fmtZ(q.z)} m · ${s.param.l} = ${fmtP(q.v, s.param)} ${s.param.u}`}</title></circle>)}
              {labels.map((lb, k) => <text key={'l' + k} x={lb.x} y={lb.y} textAnchor={lb.anchor} fontSize={10} fontWeight={600} fill={s.color} stroke={BG} strokeWidth={3} paintOrder="stroke" strokeLinejoin="round" className="tabular-nums" pointerEvents="none">{lb.t}</text>)}
            </g>
          )
        })}

        {/* nappe mesurée */}
        {nappe !== null && (
          <g pointerEvents="none">
            <line x1={axis} x2={W - gap} y1={y(nappe)} y2={y(nappe)} stroke={WATER} strokeWidth={1.4} strokeDasharray="6 3" />
            <path d={`M ${W - gap - 74} ${y(nappe) - 10} l 8 0 l -4 7 z`} fill={WATER} />
            <text x={W - gap - 62} y={y(nappe) - 4} fontSize={10} fontWeight={600} fill={WATER} stroke={BG} strokeWidth={3} paintOrder="stroke">{`nappe ${fmtZ(nappe)} m`}</text>
          </g>
        )}
      </svg>
    </div>
  )
}
