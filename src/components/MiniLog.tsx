import type { Layer, Sondage } from '@/core/types'
import { depthMax } from '@/core/calc'

/** Colonne lithologique miniature (lecture seule) */
export function MiniLog({ sd, layers, height = 280, width = 64 }: { sd: Sondage; layers: Layer[]; height?: number; width?: number }) {
  const dm = Math.max(1, depthMax(sd))
  const pad = 14
  const y = (z: number) => pad + (z / dm) * (height - pad * 2)
  const ticks: number[] = []
  const step = dm > 40 ? 10 : dm > 15 ? 5 : dm > 6 ? 2 : 1
  for (let t = 0; t <= dm; t += step) ticks.push(t)
  return (
    <svg width={width + 34} height={height} role="img" aria-label={`Coupe de ${sd.name}`}>
      {ticks.map((t) => (<g key={t}><line x1={26} x2={32} y1={y(t)} y2={y(t)} stroke="currentColor" opacity={0.4} /><text x={22} y={y(t) + 3} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.6}>{t}</text></g>))}
      {sd.strata.map((t) => {
        const l = layers.find((x) => x.id === t.layerId)
        return <rect key={t.id} x={34} y={y(t.top)} width={width} height={Math.max(1, y(t.base) - y(t.top))} fill={l?.color ?? '#ccc'} stroke="hsl(var(--foreground) / 0.35)" strokeWidth={0.6}><title>{l?.name} {t.top}–{t.base} m</title></rect>
      })}
      {sd.nappe !== undefined && <g><line x1={30} x2={34 + width} y1={y(sd.nappe)} y2={y(sd.nappe)} stroke="#2563eb" strokeWidth={1.5} strokeDasharray="4 2" /><path d={`M${34 + width + 4} ${y(sd.nappe) - 4} l6 0 l-3 5 z`} fill="#2563eb" /></g>}
    </svg>
  )
}
