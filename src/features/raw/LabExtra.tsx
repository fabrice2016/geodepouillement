import * as React from 'react'
import { Download } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ok } from '@/core/geocore'
import type { Essai, RawResult } from '@/core/raw/api'
import { useProject } from '@/store/project'
import { download } from '@/lib/io'
import { fmtNum } from '@/lib/utils'
import { useProjetAffiche } from '@/lib/useAffiche'

/* Fiches visuelles natives (SVG) : CBR / IPI, Proctor, scissomètre de chantier */

const INK = 'hsl(var(--foreground))', MUT = 'hsl(var(--muted-foreground))', LINE = 'hsl(var(--border))'
const fx = (v: unknown, d = 1) => (ok(v) ? fmtNum(v as number, d) : '—')

export function SvgCard({ title, sub, w, h, name, children }: { title: string; sub?: string; w: number; h: number; name: string; children: React.ReactNode }) {
  const ref = React.useRef<SVGSVGElement>(null)
  const save = () => { const sv = ref.current; if (!sv) return; download('<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(sv).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" font-family="Arial, sans-serif" ').replace(/hsl\(var\(--foreground\)\)/g, '#1f2937').replace(/hsl\(var\(--[a-z-]+\)\)/g, '#9ca3af'), name, 'image/svg+xml') }
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0 pb-2"><div><CardTitle className="text-sm">{title}</CardTitle>{sub && <CardDescription>{sub}</CardDescription>}</div>
        <Button variant="ghost" size="icon-sm" aria-label="Télécharger (SVG)" title="Télécharger (SVG)" onClick={save}><Download /></Button></CardHeader>
      <CardContent><svg ref={ref} viewBox={`0 0 ${w} ${h}`} className="mx-auto block h-auto w-full max-w-[1000px]" style={{ fontSize: 11, fill: INK }} role="img" aria-label={title}>{children}</svg></CardContent>
    </Card>
  )
}

/** Échelle de classes horizontale avec curseur sur la valeur */
function ClassBar({ x, y, w, v, max, cls, unit, label }: { x: number; y: number; w: number; v: number | null; max: number; cls: { to: number; l: string; c: string }[]; unit: string; label: string }) {
  const X = (q: number) => x + (Math.min(q, max) / max) * w
  let a = 0
  return (
    <g>
      <text x={x} y={y - 52} fontWeight={700}>{label}</text>
      {cls.map((c, i) => { const x0 = X(a), x1 = X(Math.min(c.to, max)); a = c.to; return (
        <g key={i}><rect x={x0} y={y - 16} width={Math.max(0, x1 - x0)} height={22} fill={c.c} stroke="#fff" />
          {x1 - x0 > c.l.length * 5.2 + 4 && <text x={(x0 + x1) / 2} y={y - 1} textAnchor="middle" fontSize={9.5} fill="#1f2937">{c.l}</text>}<title>{c.l}</title>
          {i < cls.length - 1 && c.to < max && <text x={x1} y={y + 18} textAnchor="middle" fontSize={9.5} style={{ fill: MUT }}>{fmtNum(c.to, 0)}</text>}</g>) })}
      {ok(v) && <g><path d={`M${X(v as number)} ${y - 20} l-6 -10 h12 z`} fill="#dc2626" /><text x={X(v as number)} y={y - 34} textAnchor="middle" fontWeight={700} fill="#dc2626">{fmtNum(v as number, 1)} {unit}</text></g>}
    </g>
  )
}

/* ---------- CBR / IPI ---------- */
export function CbrViz({ e, R }: { e: Essai; R: RawResult }) {
  const type = (e.par?.type as string) ?? 'IPI'
  const ipi = type === 'IPI', soak = type === 'CBRs'
  const D = (R.det ?? {}) as { i25?: number; i50?: number; f25?: number; f50?: number }
  const v = (ipi ? R.out?.IPI : R.out?.CBR) ?? null
  // indice du PV retenu à la place du calcul : I(2,5) et I(5) du PV aussi, le calcul sur la courbe en rappel
  const pvL = (e as any).pvLu as { i25?: number; i50?: number } | undefined, pvI = !!(R as any).pvI && ok(pvL?.i25) && ok(pvL?.i50)
  const i25 = pvI ? pvL!.i25 : D.i25, i50 = pvI ? pvL!.i50 : D.i50
  const W = 760, H = 300
  // schéma : moule, sol, disques de surcharge, poinçon, comparateur ; eau si immersion
  const mx = 40, my = 70, mw = 170, mh = 170
  const cls = ipi
    ? [{ to: 3, l: 'très faible', c: '#fca5a5' }, { to: 8, l: 'faible', c: '#fdba74' }, { to: 15, l: 'moyen', c: '#fde68a' }, { to: 30, l: 'bon', c: '#bef264' }, { to: 60, l: 'très bon', c: '#86efac' }]
    : [{ to: 3, l: 'très faible', c: '#fca5a5' }, { to: 6, l: 'faible', c: '#fdba74' }, { to: 10, l: 'moyen', c: '#fde68a' }, { to: 20, l: 'bon', c: '#bef264' }, { to: 60, l: 'excellent', c: '#86efac' }]
  return (
    <SvgCard title={ipi ? 'Indice portant immédiat (IPI)' : soak ? 'CBR après immersion' : 'CBR immédiat'} sub="Schéma de l’essai et classe de portance indicative (à rapprocher du GTR et des objectifs de plate-forme)" w={W} h={H} name={`cbr_${fx(e.z, 2).replace(',', '_')}m.svg`}>
      {/* eau d'immersion */}
      {soak && <rect x={mx - 18} y={my + 20} width={mw + 36} height={mh} rx={6} fill="#bfdbfe" opacity={0.7} />}
      {/* moule */}
      <rect x={mx} y={my + 20} width={mw} height={mh - 10} fill="none" stroke={INK} strokeWidth={3} />
      <rect x={mx + 3} y={my + 60} width={mw - 6} height={mh - 53} fill="#c8a97a" />
      {Array.from({ length: 18 }, (_, i) => <circle key={i} cx={mx + 12 + ((i * 37) % (mw - 24))} cy={my + 75 + ((i * 23) % (mh - 75))} r={2} fill="#8b6b3e" />)}
      <rect x={mx - 6} y={my + mh + 8} width={mw + 12} height={8} fill={INK} />
      {/* surcharges annulaires */}
      {!ipi && [0, 1].map((k) => <rect key={k} x={mx + 10} y={my + 48 - k * 8} width={mw - 20} height={7} fill="#6b7280" stroke="#fff" />)}
      {/* poinçon */}
      <rect x={mx + mw / 2 - 12} y={my - 30} width={24} height={ipi ? 92 : 78} fill="#9ca3af" stroke={INK} />
      <path d={`M${mx + mw / 2} ${my - 52} v18`} stroke={INK} strokeWidth={2} /><path d={`M${mx + mw / 2 - 6} ${my - 42} l6 8 l6 -8`} fill="none" stroke={INK} strokeWidth={2} />
      <text x={mx + mw / 2 + 18} y={my - 38}>poinçon Ø 49,6 mm · 1,27 mm/min</text>
      <text x={mx} y={my + mh + 34} style={{ fill: MUT }}>{ipi ? 'sans surcharge, juste après compactage' : soak ? 'surcharges · 4 jours d’immersion' : 'surcharges, sans immersion'}</text>
      {/* résultats */}
      <g transform="translate(300 60)">
        <text fontWeight={700} fontSize={13}>{ipi ? 'IPI' : 'CBR'} = {fx(v)} %</text>
        <text y={22} style={{ fill: MUT }}>I(2,5 mm) = {fx(i25)} % · I(5 mm) = {fx(i50)} %{pvI ? ` (PV ; calcul sur la courbe : ${fx(D.i25)} · ${fx(D.i50)} %)` : ''}</text>
        <text y={40} style={{ fill: MUT }}>F(2,5) = {fx(D.f25, 2)} kN · F(5) = {fx(D.f50, 2)} kN</text>
        <text y={58} style={{ fill: MUT }}>{ok(i25) && ok(i50) ? (i50! > i25! ? 'valeur retenue à 5 mm (I5 > I2,5)' : 'valeur retenue à 2,5 mm') + (pvI ? ', lue sur le PV' : '') : ''}</text>
        {soak && ok(e.par?.gonf) && <text y={76} style={{ fill: MUT }}>gonflement linéaire = {fx(e.par.gonf)} %</text>}
      </g>
      <ClassBar x={300} y={230} w={430} v={v} max={60} cls={cls} unit="%" label={ipi ? 'Traficabilité / portance immédiate (indicatif)' : 'Portance du sol (indicatif)'} />
    </SvgCard>
  )
}

/* ---------- Proctor ---------- */
export function ProctorViz({ e, R }: { e: Essai; R: RawResult }) {
  const opm = e.par?.mode === 'OPM'
  const wopt = R.out?.wopt ?? null, rdm = R.out?.rhodmax ?? null
  const W = 760, H = 340, mx = 50, my = 105, mw = 130, mh = 150, nl = opm ? 5 : 3
  const tg = (q: number) => (ok(rdm) ? fmtNum((rdm as number) * q, 3) : '—')
  return (
    <SvgCard title={`Essai Proctor ${opm ? 'modifié (OPM)' : 'normal (OPN)'}`} sub="Schéma du compactage et objectifs de densification usuels (GTR / NF P 98-331, indicatifs)" w={W} h={H} name={`proctor_${fx(e.z, 2).replace(',', '_')}m.svg`}>
      {/* dame */}
      <rect x={mx + mw / 2 - 4} y={my - 70} width={8} height={70} fill="#9ca3af" />
      <rect x={mx + mw / 2 - 26} y={my - 14} width={52} height={22} rx={3} fill="#6b7280" stroke={INK} />
      <path d={`M${mx + mw / 2 + 36} ${my - 60} v46`} stroke="#dc2626" strokeWidth={1.5} strokeDasharray="4 3" /><text x={mx + mw / 2 + 42} y={my - 34} fontSize={10} fill="#dc2626">{opm ? '45,7 cm' : '30,5 cm'}</text>
      <text x={mx + mw / 2 - 30} y={my - 76} fontSize={10}>dame {opm ? '4,54 kg' : '2,49 kg'}</text>
      {/* moule et couches */}
      <rect x={mx} y={my + 10} width={mw} height={mh} fill="none" stroke={INK} strokeWidth={3} />
      {Array.from({ length: nl }, (_, i) => { const hh = (mh - 6) / nl; return <rect key={i} x={mx + 3} y={my + 13 + i * hh} width={mw - 6} height={hh - 1} fill={i % 2 ? '#d6b98a' : '#c8a97a'} /> })}
      <rect x={mx - 8} y={my + mh + 10} width={mw + 16} height={8} fill={INK} />
      <text x={mx} y={my + mh + 36} style={{ fill: MUT }}>{nl} couches · {opm ? '55' : '25'} coups par couche (moule Proctor)</text>
      {/* résultats */}
      <g transform="translate(260 50)">
        <text fontWeight={700} fontSize={13}>w{opm ? 'OPM' : 'OPN'} = {fx(wopt)} % · ρd max = {fx(rdm, 3)} Mg/m³</text>
        <text y={22} style={{ fill: MUT }}>γd max ≈ {ok(rdm) ? fmtNum((rdm as number) * 9.81, 1) : '—'} kN/m³</text>
      </g>
      <g transform="translate(260 110)">
        <text fontWeight={700}>Objectifs de densification (ρd en Mg/m³)</text>
        {[['q3', '98,5 %', 0.985, '96 %', 0.96, 'couche de forme, PST'], ['q4', '95 %', 0.95, '92 %', 0.92, 'remblai : partie supérieure'], ['q5', '—', 0, '—', 0, 'remblai courant (q4 en partie haute)']].map(([q, a, fa, b, fb, d], i) => (
          <g key={q as string} transform={`translate(0 ${26 + i * 40})`}>
            <rect x={0} y={-15} width={460} height={36} rx={4} fill={i % 2 ? 'transparent' : 'hsl(var(--muted))'} />
            <text x={8} y={1} fontWeight={700}>{q}</text>
            <text x={44} y={1}>{fa ? `moyenne ≥ ${a} OPN → ρd ≥ ${tg(fa as number)}` : 'pas d’objectif de densité moyenne'}</text>
            <text x={290} y={1}>{fb ? `fond ≥ ${b} → ${tg(fb as number)}` : ''}</text>
            <text x={44} y={15} style={{ fill: MUT }} fontSize={9.5}>{d}</text>
          </g>
        ))}
      </g>
    </SvgCard>
  )
}

/* ---------- Scissomètre de chantier ---------- */
const CU_CLS = [{ to: 12.5, l: 'très mou', c: '#fee2e2' }, { to: 25, l: 'mou', c: '#ffedd5' }, { to: 50, l: 'ferme', c: '#fef9c3' }, { to: 100, l: 'raide', c: '#ecfccb' }, { to: 200, l: 'très raide', c: '#dcfce7' }, { to: 1e9, l: 'dur', c: '#d1fae5' }]
const ST_CLS = [{ to: 2, l: 'peu sensible', c: '#ecfeff' }, { to: 4, l: 'moy. sensible', c: '#e0f2fe' }, { to: 8, l: 'sensible', c: '#fef3c7' }, { to: 16, l: 'très sensible', c: '#fde68a' }, { to: 1e9, l: 'extra-sensible', c: '#fca5a5' }]

export function ScissoViz({ e, R }: { e: Essai; R: RawResult }) {
  const sd = useProject((s) => s.project.sondages.find((x) => x.id === e.sd))
  const layers = useProjetAffiche(useProject((s) => s.project)).layers // formation en mode Stratigraphie
  const rows = ((R.rows ?? []) as Record<string, number | null>[]).filter((r) => ok(r.z) && ok(r.cu)).sort((a, b) => (a.z as number) - (b.z as number))
  const [hov, setHov] = React.useState<number | null>(null)
  if (rows.length < 1) return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Aucune mesure : saisissez les couples Tmax et Tr dans l’onglet Relevés bruts.</p>
  const zs = rows.map((r) => r.z as number)
  const z0 = Math.max(0, Math.floor(Math.min(...zs) - 1)), z1 = Math.ceil(Math.max(...zs) + 1)
  const W = 980, H = Math.max(360, Math.min(620, (z1 - z0) * 70)), mt = 48, mb = 16, lx = 60, lw = 26
  const t1x = lx + lw + 18, t1w = 520, t2x = t1x + t1w + 30, t2w = W - t2x - 12
  const cuMax = (() => { const m = Math.max(...rows.map((r) => Math.max(r.cu as number, (r.cur as number) || 0))) * 1.15; const p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p })()
  const sts = rows.filter((r) => ok(r.St)), stMax = Math.max(10, Math.ceil(Math.max(0, ...sts.map((r) => r.St as number)) * 1.2))
  const Y = (z: number) => mt + ((z - z0) / (z1 - z0)) * (H - mt - mb)
  const X1 = (v: number) => t1x + (v / cuMax) * t1w, X2 = (v: number) => t2x + (v / stMax) * t2w
  const bands = (cls: typeof CU_CLS, X: (v: number) => number, x0: number, w: number, max: number) => { let a = 0; return cls.map((c, i) => { const xa = X(a), xb = X(Math.min(c.to, max)); a = c.to; return xb > xa ? <g key={i}><rect x={xa} y={mt} width={Math.min(xb, x0 + w) - xa} height={H - mt - mb} fill={c.c} /><text x={(xa + Math.min(xb, x0 + w)) / 2} y={mt + 12} textAnchor="middle" fontSize={9} style={{ fill: MUT }}>{c.l}</text></g> : null }) }
  const zt = Array.from({ length: z1 - z0 + 1 }, (_, i) => z0 + i)
  const tk = (max: number) => [0, 0.25, 0.5, 0.75, 1].map((t) => t * max)
  const poly = (k: string, X: (v: number) => number) => rows.filter((r) => ok(r[k])).map((r) => `${X(r[k] as number).toFixed(1)},${Y(r.z as number).toFixed(1)}`).join(' ')
  return (
    <SvgCard title="Profil scissométrique" sub="cu de pic et résiduelle, sensibilité St ; fonds : classes de consistance et de sensibilité (indicatives)" w={W} h={H} name={`scissometre_${sd?.name ?? ''}.svg`}>
      {/* lithologie */}
      {(sd?.strata ?? []).map((q) => { if (q.base <= z0 || q.top >= z1) return null; const l = layers.find((x) => x.id === q.layerId); const ya = Y(Math.max(q.top, z0)), yb = Y(Math.min(q.base, z1)); return <g key={q.id}><rect x={lx} y={ya} width={lw} height={yb - ya} fill={l?.color ?? '#ddd'} stroke="#555" strokeWidth={0.5} /><title>{l?.name}</title></g> })}
      <text x={lx + lw / 2} y={mt - 8} textAnchor="middle" fontSize={9.5} style={{ fill: MUT }}>litho.</text>
      {zt.map((z) => <g key={z}><line x1={lx - 4} x2={W - 12} y1={Y(z)} y2={Y(z)} stroke={LINE} opacity={0.6} /><text x={lx - 8} y={Y(z) + 3.5} textAnchor="end" fontSize={10} style={{ fill: MUT }}>{z}</text></g>)}
      <text x={14} y={(mt + H) / 2} transform={`rotate(-90 14 ${(mt + H) / 2})`} textAnchor="middle" fontSize={10} style={{ fill: MUT }}>z (m)</text>
      {/* piste cu */}
      {bands(CU_CLS, X1, t1x, t1w, cuMax)}
      <rect x={t1x} y={mt} width={t1w} height={H - mt - mb} fill="none" stroke={LINE} />
      {tk(cuMax).map((v) => <g key={v}><line x1={X1(v)} x2={X1(v)} y1={mt} y2={H - mb} stroke={LINE} strokeDasharray="2 3" /><text x={X1(v)} y={mt - 4} textAnchor="middle" fontSize={10} style={{ fill: MUT }}>{fmtNum(v, 0)}</text></g>)}
      <text x={t1x + t1w / 2} y={mt - 20} textAnchor="middle" fontWeight={700}>cu (kPa) <tspan fill="#2563eb">● pic</tspan> <tspan fill="#ea580c">◆ résiduelle</tspan></text>
      {rows.length > 1 && <polyline points={poly('cu', X1)} fill="none" stroke="#2563eb" strokeWidth={2} />}
      {rows.length > 1 && rows.some((r) => ok(r.cur)) && <polyline points={poly('cur', X1)} fill="none" stroke="#ea580c" strokeWidth={1.6} strokeDasharray="5 3" />}
      {rows.map((r, i) => (
        <g key={i} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}>
          {ok(r.cur) && <><line x1={X1(r.cur as number)} x2={X1(r.cu as number)} y1={Y(r.z as number)} y2={Y(r.z as number)} stroke="#94a3b8" strokeWidth={1} /><path d={`M${X1(r.cur as number)} ${Y(r.z as number) - 5} l5 5 l-5 5 l-5 -5 z`} fill="#ea580c" /></>}
          <circle cx={X1(r.cu as number)} cy={Y(r.z as number)} r={hov === i ? 6 : 4.5} fill="#2563eb" stroke="#fff" strokeWidth={1.5} />
          <text x={X1(r.cu as number) + 9} y={Y(r.z as number) + 3.5} fontSize={10} fontWeight={600}>{fmtNum(r.cu as number, 0)}</text>
          <title>{`z = ${fmtNum(r.z as number)} m · cu = ${fx(r.cu)} kPa · cu rés. = ${fx(r.cur)} kPa · St = ${fx(r.St)}`}</title>
        </g>
      ))}
      {/* piste St */}
      {bands(ST_CLS, X2, t2x, t2w, stMax)}
      <rect x={t2x} y={mt} width={t2w} height={H - mt - mb} fill="none" stroke={LINE} />
      {tk(stMax).map((v) => <g key={v}><line x1={X2(v)} x2={X2(v)} y1={mt} y2={H - mb} stroke={LINE} strokeDasharray="2 3" /><text x={X2(v)} y={mt - 4} textAnchor="middle" fontSize={10} style={{ fill: MUT }}>{fmtNum(v, 0)}</text></g>)}
      <text x={t2x + t2w / 2} y={mt - 20} textAnchor="middle" fontWeight={700} fill="#16a34a">St = cu / cu rés.</text>
      {sts.length > 1 && <polyline points={poly('St', X2)} fill="none" stroke="#16a34a" strokeWidth={1.8} />}
      {sts.map((r, i) => <g key={i}><rect x={X2(r.St as number) - 4} y={Y(r.z as number) - 4} width={8} height={8} fill="#16a34a" stroke="#fff" /><text x={X2(r.St as number) + 8} y={Y(r.z as number) + 3.5} fontSize={10}>{fmtNum(r.St as number, 1)}</text></g>)}
      {/* schéma de la pale */}
      <g transform={`translate(${t1x + t1w - 70} ${H - mb - 92})`} opacity={0.9}>
        <rect x={-10} y={-8} width={78} height={92} rx={6} fill="hsl(var(--card))" stroke={LINE} />
        <line x1={29} x2={29} y1={-2} y2={22} stroke={INK} strokeWidth={2} />
        <rect x={13} y={22} width={32} height={48} fill="none" stroke={INK} strokeWidth={1.5} /><line x1={29} x2={29} y1={22} y2={70} stroke={INK} strokeWidth={1.5} />
        <text x={29} y={80} textAnchor="middle" fontSize={8.5} style={{ fill: MUT }}>pale {fx(e.par?.D, 0)}×{fx(e.par?.H, 0)} mm</text>
      </g>
    </SvgCard>
  )
}
