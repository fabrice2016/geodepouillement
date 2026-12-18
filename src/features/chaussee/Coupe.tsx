import * as React from 'react'

/** Matériaux du catalogue de structures : libellé, catégorie et teinte (inspirée des coupes-types des guides chaussées) */
export interface MatInfo { label: string; short: string; cat: 'surface' | 'assise'; fill: string; pat?: 'bit' | 'gb3' | 'eme' | 'gc' | 'gnt'; light?: boolean }
export const MATS: Record<string, MatInfo> = {
  BBSG: { label: 'Béton bitumineux semi-grenu (roulement)', short: 'BBSG', cat: 'surface', fill: '#1b1b1f', pat: 'bit' },
  EME2: { label: 'Enrobé à module élevé (EME2)', short: 'EME2', cat: 'assise', fill: '#c2410c', pat: 'eme' },
  GB3: { label: 'Grave-bitume (GB3)', short: 'GB3', cat: 'assise', fill: '#d97a2b', pat: 'gb3' },
  GC: { label: 'Grave traitée au ciment (GC)', short: 'GC', cat: 'assise', fill: '#bfb9ab', pat: 'gc', light: true },
  GNT: { label: 'Grave non traitée (GNT)', short: 'GNT', cat: 'assise', fill: '#dfc785', pat: 'gnt', light: true },
  GNT2: { label: 'Grave non traitée (GNT 2)', short: 'GNT 2', cat: 'assise', fill: '#dfc785', pat: 'gnt', light: true },
}
export const matOf = (m: string): MatInfo => MATS[m] ?? { label: m, short: m, cat: 'assise', fill: '#c9a66b' }

export interface CoupeLayer { mat: string; cm: number }

/** Motifs de remplissage (bitume, enrobés, grave traitée, cailloux) */
function Patterns({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={`${id}-bit`} width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#1b1b1f" /><circle cx="2" cy="2" r="0.9" fill="#3a3a42" /><circle cx="6.5" cy="6" r="1.1" fill="#2c2c33" /></pattern>
      <pattern id={`${id}-gb3`} width="11" height="11" patternUnits="userSpaceOnUse"><rect width="11" height="11" fill="#d97a2b" /><circle cx="3" cy="3" r="1.4" fill="#fff" fillOpacity="0.25" /><circle cx="8" cy="7.5" r="1.8" fill="#000" fillOpacity="0.2" /><circle cx="2.5" cy="9" r="1" fill="#fff" fillOpacity="0.18" /></pattern>
      <pattern id={`${id}-eme`} width="11" height="11" patternUnits="userSpaceOnUse"><rect width="11" height="11" fill="#c2410c" /><circle cx="3" cy="3" r="1.4" fill="#fff" fillOpacity="0.25" /><circle cx="8" cy="7.5" r="1.8" fill="#000" fillOpacity="0.2" /><circle cx="2.5" cy="9" r="1" fill="#fff" fillOpacity="0.18" /></pattern>
      <pattern id={`${id}-gc`} width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#bfb9ab" /><path d="M0 12L12 0M-3 3L3 -3M9 15L15 9" stroke="#8d8778" strokeWidth="0.8" /></pattern>
      <pattern id={`${id}-gnt`} width="22" height="18" patternUnits="userSpaceOnUse"><rect width="22" height="18" fill="#dfc785" /><ellipse cx="5" cy="5" rx="3.6" ry="2.6" fill="#f4ecd0" stroke="#8c7a4a" strokeWidth="0.7" /><ellipse cx="16" cy="9" rx="4" ry="2.8" fill="#efe3bd" stroke="#8c7a4a" strokeWidth="0.7" /><ellipse cx="8" cy="14" rx="3" ry="2.2" fill="#f7f0d8" stroke="#8c7a4a" strokeWidth="0.7" /></pattern>
      <pattern id={`${id}-forme`} width="24" height="20" patternUnits="userSpaceOnUse"><rect width="24" height="20" fill="#cfd2d6" /><path d="M3 6l5-3 5 3-1 5-6 1z" fill="#eef0f2" stroke="#7b818a" strokeWidth="0.8" /><path d="M14 14l5-3 4 4-3 4-6-1z" fill="#e6e8eb" stroke="#7b818a" strokeWidth="0.8" /><path d="M1 17l4-2 3 3-2 3z" fill="#f4f5f6" stroke="#7b818a" strokeWidth="0.8" /></pattern>
    </defs>
  )
}
const fillOf = (id: string, m: MatInfo) => (m.pat ? `url(#${id}-${m.pat})` : m.fill)

/** Légende de la coupe : sigle (BBSG, GC…) et désignation de chaque matériau, couche de forme, accotement et sol support */
export interface LegItem { kind: 'mat' | 'forme' | 'rive' | 'soil'; mat?: string; fill?: string; name: string; desc: string }
export function legendItems(o: { layers: CoupeLayer[]; forme?: number | null; formeLabel?: string; soilColor?: string; soilLabel?: string }): LegItem[] {
  const seen = new Set<string>(), out: LegItem[] = []
  o.layers.forEach((l) => { const m = matOf(l.mat); if (seen.has(m.short)) return; seen.add(m.short); out.push({ kind: 'mat', mat: l.mat, name: m.short, desc: m.label.replace(` (${m.short})`, '').replace(/ \(GNT 2\)$/, '') }) })
  if (o.forme) out.push({ kind: 'forme', name: 'Couche de forme', desc: o.formeLabel ? (o.formeLabel === 'MIDND' ? 'MIDND (matériaux issus de la déconstruction)' : o.formeLabel[0].toUpperCase() + o.formeLabel.slice(1)) : 'Grave' })
  if (o.layers.length) out.push({ kind: 'rive', name: 'Accotement', desc: 'Matériau de rive (grave non traitée)' })
  out.push({ kind: 'soil', fill: o.soilColor ?? '#8b6b4a', name: 'Sol support', desc: (o.soilLabel ?? '').replace(/^Sol support : /, '') || 'Terrain en place' })
  return out
}
const legFill = (id: string, it: LegItem) => (it.kind === 'mat' ? fillOf(id, matOf(it.mat!)) : it.kind === 'forme' ? `url(#${id}-forme)` : it.kind === 'rive' ? `url(#${id}-gnt)` : it.fill!)
/** Pastille de légende (même motif que la coupe) */
export function MatSwatch({ item, w = 30, h = 16 }: { item: LegItem; w?: number; h?: number }) {
  const id = React.useId().replace(/:/g, '')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0">
      <Patterns id={id} />
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} fill={legFill(id, item)} stroke="#0f172a" strokeOpacity={0.55} />
      {item.kind === 'soil' && <rect x={0.5} y={0.5} width={w - 1} height={h - 1} fill="#000" fillOpacity={0.18} />}
    </svg>
  )
}

/** Mini-coupe à l'échelle d'une structure (épaisseurs en cm) : une colonne de bandes colorées */
export function MiniCoupe({ layers, scale = 1.5, w = 34 }: { layers: CoupeLayer[]; scale?: number; w?: number }) {
  const id = React.useId().replace(/:/g, ''), tot = layers.reduce((a, l) => a + l.cm, 0), h = Math.max(10, tot * scale)
  let y = 0
  return (
    <svg width={w} height={h + 2} viewBox={`0 0 ${w} ${h + 2}`} role="img" aria-label={`Coupe : ${layers.map((l) => `${l.cm} cm ${matOf(l.mat).short}`).join(', ')}`} className="shrink-0">
      <Patterns id={id} />
      {layers.map((l, i) => { const m = matOf(l.mat), t = l.cm * scale, y0 = y; y += t
        return <g key={i} style={{ color: m.fill }}><rect x={0.5} y={y0 + 0.5} width={w - 1} height={t} fill={fillOf(id, m)} stroke="#0f172a" strokeOpacity={0.55} strokeWidth={0.8} />{t >= 11 && <text x={w / 2} y={y0 + t / 2 + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={m.light ? '#1f2937' : '#fff'} stroke={m.light ? '#fff' : '#000'} strokeOpacity={0.45} strokeWidth={2} paintOrder="stroke">{l.cm}</text>}</g> })}
    </svg>
  )
}

/** Coupe-type de la chaussée retenue : couches à l'échelle, couche de forme, sol support, accotement et accolades de familles de couches */
export const CoupeChaussee = React.forwardRef<SVGSVGElement, { layers: CoupeLayer[]; forme: number | null; formeLabel?: string; soilColor?: string; soilLabel?: string; pf?: string; legend?: boolean; title?: string; subtitle?: string }>(function CoupeChaussee({ layers, forme, formeLabel, soilColor, soilLabel, pf, legend, title, subtitle }, ref) {
  const id = React.useId().replace(/:/g, '')
  const W = 700, soilCm = 60, formeCm = forme ?? 0, tot = layers.reduce((a, l) => a + l.cm, 0) + formeCm + soilCm
  const s = Math.max(1.0, Math.min(2.6, 270 / tot)), top = title ? 34 + (subtitle ? 40 : 26) : 34, R = 392 // abscisse du bord droit de la coupe
  const yPF = top + layers.reduce((a, l) => a + l.cm, 0) * s, yAr = yPF + formeCm * s, yEnd = yAr + soilCm * s
  const leg = legend ? legendItems({ layers, forme, formeLabel, soilColor, soilLabel }) : [], legRows = Math.ceil(leg.length / 2), yLeg = yEnd + 46
  const H = legend ? yLeg + 22 + legRows * 22 + 8 : yEnd + 40
  const ys: { l: CoupeLayer; y0: number; y1: number; m: ReturnType<typeof matOf>; x0: number }[] = []
  let y = top; layers.forEach((l, i) => { const t = l.cm * s; ys.push({ l, y0: y, y1: y + t, m: matOf(l.mat), x0: 118 - 11 * i }); y += t })
  const edge = (y0: number, y1: number) => { const n = 7, pts: string[] = []; for (let k = 0; k <= n; k++) pts.push(`${R + (k % 2 ? 7 : -3)},${y0 + ((y1 - y0) * k) / n}`); return pts.join(' ') } // bord droit « arraché »
  const groups: { name: string; y0: number; y1: number; note?: string }[] = []
  const surf = ys.filter((q) => q.m.cat === 'surface'), ass = ys.filter((q) => q.m.cat !== 'surface')
  if (surf.length) groups.push({ name: 'Couche de surface', y0: surf[0].y0, y1: surf[surf.length - 1].y1 })
  if (ass.length) groups.push({ name: 'Couches d’assise', y0: ass[0].y0, y1: ass[ass.length - 1].y1 })
  if (formeCm > 0) groups.push({ name: 'Couche de forme', y0: yPF, y1: yAr })
  groups.push({ name: 'Sol support', y0: yAr, y1: yEnd, note: '≈ 1 m' })
  const xTalus = 118 - 11 * Math.max(0, ys.length - 1) // bord gauche de l'assise la plus profonde
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }} role="img" aria-label="Coupe-type de la structure de chaussée retenue" className="text-foreground" fontFamily="Inter, Arial, Helvetica, sans-serif">
      <Patterns id={id} />
      {title && <text x={14} y={22} fontSize={14} fontWeight={700} fill="currentColor">{title}</text>}
      {title && subtitle && <text x={14} y={40} fontSize={11.5} fill="currentColor" opacity={0.75}>{subtitle}</text>}
      {/* sol support */}
      <path d={`M${xTalus - 30},${yAr} L${R},${yAr} L${R},${yEnd} L${xTalus - 52},${yEnd}z`} fill={soilColor ?? '#8b6b4a'} />
      <path d={`M${xTalus - 30},${yAr} L${R},${yAr} L${R},${yEnd} L${xTalus - 52},${yEnd}z`} fill="#000" fillOpacity={0.18} />
      {/* couche de forme : trapèze élargi vers le bas, bord gauche en talus */}
      {formeCm > 0 && <path d={`M${xTalus + 4},${yPF} L${R},${yPF} L${R},${yAr} L${xTalus - 30},${yAr}z`} fill={`url(#${id}-forme)`} stroke="#0f172a" strokeOpacity={0.5} strokeWidth={0.9} />}
      {/* accotement : matériau de rive à gauche de l'assise, bord extérieur en talus */}
      {ys.length > 0 && <path d={`M${ys[0].x0 - 30},${top + 6} L${ys[0].x0},${top} ${ys.map((q) => `L${q.x0},${q.y0} L${q.x0},${q.y1}`).join(' ')} L${xTalus + 4},${yPF} L${xTalus - 30},${yAr}z`} fill={`url(#${id}-gnt)`} stroke="#0f172a" strokeOpacity={0.5} strokeWidth={0.9} />}
      {ys.map((q, i) => <g key={i} style={{ color: q.m.fill }}><rect x={q.x0} y={q.y0} width={R - q.x0} height={q.y1 - q.y0} fill={fillOf(id, q.m)} stroke="#0f172a" strokeOpacity={0.6} strokeWidth={0.9} /></g>)}
      {/* bord droit arraché */}
      <polyline points={edge(top, yEnd)} fill="none" stroke="hsl(var(--card))" strokeWidth={5} />
      {/* repères horizontaux */}
      <g fontSize={11} fill="currentColor" stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke"><line x1={14} x2={R + 8} y1={yPF} y2={yPF} stroke="currentColor" strokeWidth={1} strokeOpacity={0.45} strokeDasharray="4 3" /><text x={14} y={yPF - 4} opacity={0.8}>Plate-forme support de chaussée{pf ? ` (${pf})` : ''}</text>
        <line x1={14} x2={R + 8} y1={yAr} y2={yAr} stroke="currentColor" strokeWidth={1} strokeOpacity={0.45} strokeDasharray="4 3" /><text x={14} y={yAr - 4} opacity={0.8}>Arase de terrassement</text></g>
      {/* étiquettes : épaisseur et matériau, écartées d'au moins 15 px pour rester lisibles sur les couches fines */}
      {(() => {
        const L = [...ys.map((q) => ({ cy: (q.y0 + q.y1) / 2, t: `${q.l.cm} cm · ${q.m.short}` })), ...(formeCm > 0 ? [{ cy: (yPF + yAr) / 2, t: `≈ ${formeCm} cm${formeLabel ? ` · ${formeLabel}` : ''}` }] : []), { cy: (yAr + yEnd) / 2, t: (() => { const t = (soilLabel ?? '').replace(/^Sol support : /, '').replace(/ \(PST\d\)$/, '') || 'Sol support'; return t.length > 24 ? t.slice(0, 23).trimEnd() + '…' : t })() }]
        const ly: number[] = []; L.forEach((l, i) => { ly.push(i ? Math.max(l.cy, ly[i - 1] + 15) : l.cy) })
        return L.map((l, i) => <g key={i} fontSize={11.5} fill="currentColor"><polyline points={`${R - 14},${l.cy} ${R + 4},${l.cy} ${R + 16},${ly[i]}`} fill="none" stroke="currentColor" strokeOpacity={0.6} /><circle cx={R - 14} cy={l.cy} r={2.2} /><text x={R + 22} y={ly[i] + 4} fontWeight={600}>{l.t}</text></g>)
      })()}
      {/* accolades des familles de couches */}
      {groups.map((g, i) => <g key={i}><path d={`M${R + 188},${g.y0 + 1.5} h5 v${Math.max(2, g.y1 - g.y0 - 3)} h-5`} fill="none" stroke="currentColor" strokeOpacity={0.6} />
        <rect x={R + 200} y={(g.y0 + g.y1) / 2 - 13} width={W - R - 204} height={26} rx={5} fill="hsl(var(--card))" stroke="hsl(var(--border))" /><text x={R + 200 + (W - R - 204) / 2} y={(g.y0 + g.y1) / 2 + (g.note ? -1 : 4)} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="currentColor">{g.name}</text>{g.note && <text x={R + 200 + (W - R - 204) / 2} y={(g.y0 + g.y1) / 2 + 10} textAnchor="middle" fontSize={9.5} fill="currentColor" opacity={0.7}>{g.note}</text>}</g>)}
      <text x={14} y={yEnd + 24} fontSize={10.5} fill="currentColor" opacity={0.7}>Épaisseurs à l’échelle (sol support raccourci) · catalogue, à valider par le dimensionnement</text>
      {legend && <g fontSize={11} fill="currentColor">
        <text x={14} y={yLeg} fontSize={12} fontWeight={700}>Légende</text>
        {leg.map((it, i) => { const x = 14 + (i % 2) * 343, y = yLeg + 12 + Math.floor(i / 2) * 22
          return <g key={i}><rect x={x} y={y} width={30} height={15} fill={legFill(id, it)} stroke="#0f172a" strokeOpacity={0.55} />{it.kind === 'soil' && <rect x={x} y={y} width={30} height={15} fill="#000" fillOpacity={0.18} />}
            <text x={x + 38} y={y + 11.5}><tspan fontWeight={700}>{it.name}</tspan><tspan opacity={0.8}>{` : ${it.desc}`}</tspan></text></g> })}
      </g>}
    </svg>
  )
})
