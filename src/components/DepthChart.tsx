import * as React from 'react'
import type { Layer, Param, Row, Sondage } from '@/core/types'
import { ok } from '@/core/geocore'
import { depthMax } from '@/core/calc'
import { fmtP, pv } from '@/core/catalog'
import type { Project } from '@/core/types'

export interface Series { id: string; param: Param; testKey: string; color: string; continuous: boolean }

const niceMax = (v: number) => {
  if (!(v > 0)) return 1
  const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e
}

/** Profils en profondeur : un panneau par série, axe vertical commun, strates en fond */
export function DepthChart({ project, sd, rows, series, height = 420, onPickRow }: { project: Project; sd: Sondage; rows: Row[]; series: Series[]; height?: number; onPickRow?: (i: number) => void }) {
  // les panneaux se partagent la largeur disponible (150 px au minimum)
  const box = React.useRef<HTMLDivElement>(null)
  const [avail, setAvail] = React.useState(0)
  React.useEffect(() => { const el = box.current; if (!el) return; const on = () => setAvail(el.clientWidth); on(); const ro = new ResizeObserver(on); ro.observe(el); return () => ro.disconnect() }, [])
  const dm = Math.max(1, depthMax(sd), ...rows.map((r) => r.z))
  const padT = 34, padB = 12, left = 40, pw = Math.max(150, series.length && avail ? Math.floor((avail - left - 4) / series.length - 10) : 150)
  const y = (z: number) => padT + (z / dm) * (height - padT - padB)
  const ticks: number[] = []
  const step = dm > 40 ? 10 : dm > 15 ? 5 : dm > 6 ? 2 : 1
  for (let t = 0; t <= dm; t += step) ticks.push(t)
  const W = left + series.length * (pw + 10)
  const layer = (id: string): Layer | undefined => project.layers.find((l) => l.id === id)

  return (
    <div ref={box} className="overflow-x-auto scroll-thin">
      <svg width={Math.max(W, 200)} height={height} className="block" role="img" aria-label="Profils des mesures en profondeur">
        {ticks.map((t) => (<g key={t}><text x={left - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{t}</text><line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray="2 3" /></g>))}
        <text x={4} y={14} fontSize={10} fill="hsl(var(--muted-foreground))">z (m)</text>
        {series.map((s, i) => {
          const x0 = left + i * (pw + 10)
          const vals = rows.map((r) => ({ z: r.z, v: pv(s.testKey, s.param, r, { proj: project, sd }) })).filter((q): q is { z: number; v: number } => ok(q.v))
          const log = !!s.param.log && vals.every((q) => q.v > 0)
          const max = Math.max(...vals.map((q) => q.v), 0)
          const min = Math.min(...vals.map((q) => q.v), 0)
          let lo: number, hi: number
          if (log) { lo = Math.pow(10, Math.floor(Math.log10(Math.min(...vals.map((q) => q.v), 1)))); hi = Math.pow(10, Math.ceil(Math.log10(max || 1))); if (hi <= lo) hi = lo * 10 }
          else { lo = min < 0 ? -niceMax(-min) : 0; hi = niceMax(max) }
          const x = (v: number) => x0 + 6 + (((log ? Math.log10(v) - Math.log10(lo) : v - lo) / (log ? Math.log10(hi) - Math.log10(lo) : hi - lo || 1)) * (pw - 12))
          return (
            <g key={s.id}>
              <rect x={x0} y={padT} width={pw} height={height - padT - padB} fill="hsl(var(--muted))" fillOpacity={0.35} rx={4} />
              {sd.strata.map((t) => <rect key={t.id} x={x0} y={y(t.top)} width={pw} height={Math.max(0, y(t.base) - y(t.top))} fill={layer(t.layerId)?.color ?? '#ccc'} fillOpacity={0.28} />)}
              {vals.length === 0 && <text x={x0 + pw / 2} y={height / 2} textAnchor="middle" fontSize={11} fill="hsl(var(--muted-foreground))">aucune valeur</text>}
              {s.continuous && vals.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth={1.4} strokeLinejoin="round" points={vals.map((q) => `${x(q.v)},${y(q.z)}`).join(' ')} />}
              {!s.continuous && vals.length > 1 && <polyline fill="none" stroke={s.color} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="3 3" points={vals.map((q) => `${x(q.v)},${y(q.z)}`).join(' ')} />}
              {!s.continuous && vals.map((q, k) => <circle key={k} cx={x(q.v)} cy={y(q.z)} r={4} fill={s.color} stroke="hsl(var(--background))" strokeWidth={1.5} onClick={() => onPickRow?.(rows.findIndex((r) => r.z === q.z))} style={{ cursor: onPickRow ? 'pointer' : undefined }}><title>{`z = ${q.z} m · ${s.param.l} = ${fmtP(q.v, s.param)} ${s.param.u}`}</title></circle>)}
              <text x={x0 + 2} y={13} fontSize={11} fontWeight={600} fill={s.color}>{s.param.l}</text>
              <text x={x0 + pw} y={13} textAnchor="end" fontSize={9.5} fill="hsl(var(--muted-foreground))">{s.param.u}</text>
              <text x={x0 + 6} y={28} fontSize={9.5} fill="hsl(var(--muted-foreground))">{log ? lo.toExponential(0) : lo}</text>
              <text x={x0 + pw - 6} y={28} textAnchor="end" fontSize={9.5} fill="hsl(var(--muted-foreground))">{log ? hi.toExponential(0) : hi}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
