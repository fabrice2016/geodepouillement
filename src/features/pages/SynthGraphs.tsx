import * as React from 'react'
import { Card } from '@/components/ui/card'
import { RefBadge } from '@/components/common'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { paramsOf, pv } from '@/core/catalog'
import { stats } from '@/core/calc'
import { layerAt, ok, stress } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { paramOptions, pointsOf, type ParamOpt } from '@/features/iso/field'
import { SvgCard } from '@/features/raw/LabExtra'
import { fmtNum } from '@/lib/utils'

/**
 * Graphiques de synthèse : boîtes à moustaches et histogramme par couche (valeur caractéristique), nuage de corrélation avec régression,
 * diagrammes de référence EM – p*LM (Ménard) et qc – Rf (CPT), états hydriques (w, wL, wP) en fonction de la profondeur.
 */
interface P { sd: string; z: number; v: number; layer: string; col: string }
const GREY = '#9ca3af'
const qt = (a: number[], q: number) => { const v = a.slice().sort((x, y) => x - y), i = (v.length - 1) * q, lo = Math.floor(i); return v[lo] + (v[Math.min(v.length - 1, lo + 1)] - v[lo]) * (i - lo) }
const nice = (lo: number, hi: number, n = 6) => { const raw = (hi - lo || 1) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag, st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag; const t: number[] = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) t.push(+v.toFixed(10)); return t }
const logTicks = (lo: number, hi: number) => { const t: number[] = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); if (v >= lo * 0.999 && v <= hi * 1.001) t.push(v) } return t }

function collect(project: Project, list: Sondage[], o: ParamOpt, bin = 0): P[] {
  return list.flatMap((sd) => pointsOf(project, sd, o, bin).map((p) => { const l = layerAt(project, sd, p.z); return { sd: sd.name, z: p.z, v: p.v, layer: l?.name ?? '—', col: l?.color ?? GREY } }))
}

export function SynthGraphsCard({ project, list, grp = 'couche' }: { project: Project; list: Sondage[]; /** libellés : regroupement par faciès ou par formation */ grp?: 'couche' | 'formation' }) {
  const base = React.useMemo(() => paramOptions(project, list), [project, list])
  const opts = React.useMemo(() => {
    const out = [...base]
    for (const [t, id] of [['cpt', 'Rf']] as const) {
      const P = paramsOf(t).find((q) => q.id === id)
      if (P && !out.some((o) => o.id === `${t}.${id}`)) { const o: ParamOpt = { id: `${t}.${id}`, test: t, param: P, label: `CPT · ${P.l}`, unit: P.u, n: 0 }; if (list.some((sd) => pointsOf(project, sd, o, 0).length >= 3)) out.push(o) }
    }
    return out
  }, [base, project, list])
  const [tab, setTab] = React.useState('box')
  if (!opts.length) return null
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-base font-semibold">Graphiques de synthèse</h2><RefBadge kind="emp" note="Robertson, Ménard, régressions : lecture indicative. La valeur caractéristique moyenne − σ/2 est un usage courant, pas une règle de l’Eurocode 7." />
        <Tabs value={tab} onValueChange={setTab}><TabsList className="h-auto flex-wrap"><TabsTrigger value="box">Boîtes et histogramme</TabsTrigger><TabsTrigger value="corr">Corrélation</TabsTrigger><TabsTrigger value="em">EM – p*LM</TabsTrigger><TabsTrigger value="rf">qc – Rf</TabsTrigger><TabsTrigger value="rob">Robertson Qtn–Fr</TabsTrigger><TabsTrigger value="etat">États (w, wL, wP)</TabsTrigger></TabsList></Tabs></div>
      {tab === 'box' && <BoxHist project={project} list={list} opts={opts} grp={grp} />}
      {tab === 'corr' && <Corr project={project} list={list} opts={opts} />}
      {tab === 'em' && <Corr key="em" project={project} list={list} opts={opts} preset={{ x: 'pressio.Pls', y: 'pressio.EM', log: true, ref: 'em' }} />}
      {tab === 'rf' && <Corr key="rf" project={project} list={list} opts={opts} preset={{ x: 'cpt.Rf', y: 'cpt.qc', log: true, ref: 'rf' }} />}
      {tab === 'rob' && <Robertson project={project} list={list} />}
      {tab === 'etat' && <Etat project={project} list={list} opts={opts} />}
    </div>
  )
}

function ParamSelect({ value, onChange, opts, label }: { value: string; onChange: (v: string) => void; opts: ParamOpt[]; label: string }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger className="h-8 w-64" aria-label={label}><SelectValue /></SelectTrigger><SelectContent>{opts.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}{o.unit ? ` (${o.unit})` : ''}</SelectItem>)}</SelectContent></Select>
}
const Empty = ({ t }: { t: string }) => <Card className="p-6 text-center text-sm text-muted-foreground">{t}</Card>

/* ---- boîtes à moustaches par couche + histogramme ---- */
function BoxHist({ project, list, opts, grp }: { project: Project; list: Sondage[]; opts: ParamOpt[]; grp: 'couche' | 'formation' }) {
  const [id, setId] = React.useState(opts[0].id)
  const o = opts.find((q) => q.id === id) ?? opts[0]
  const pts = React.useMemo(() => collect(project, list, o), [project, list, o])
  const order = project.layers.map((l) => l.name)
  const layers = [...new Set(pts.map((p) => p.layer))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999))
  if (pts.length < 3) return <Empty t="Pas assez de mesures pour ce paramètre." />
  const log = !!o.param.log && pts.every((p) => p.v > 0)
  const T = (v: number) => (log ? Math.log10(v) : v)
  const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v))
  const a = log ? lo * 0.8 : lo - (hi - lo) * 0.05 - (lo >= 0 && lo - (hi - lo) * 0.05 < 0 ? lo - (hi - lo) * 0.05 : 0), b = log ? hi * 1.25 : hi + (hi - lo) * 0.05 || 1
  const W = 1000, rowH = 44, L = 170, R = 150, Tp = 30, H1 = Tp + layers.length * rowH + 40
  const X = (v: number) => L + ((T(v) - T(a)) / (T(b) - T(a) || 1)) * (W - L - R)
  const ticks = log ? logTicks(a, b) : nice(a, b)
  const rows = layers.map((l) => { const v = pts.filter((p) => p.layer === l).map((p) => p.v); const s = stats(v)!; return { l, v, s, col: pts.find((p) => p.layer === l)!.col, q1: qt(v, 0.25), md: qt(v, 0.5), q3: qt(v, 0.75), kc: s.std !== null ? s.mean - s.std / 2 : null } })
  // histogramme empilé par couche
  const nb = Math.max(6, Math.min(20, Math.ceil(Math.log2(pts.length) + 1)))
  const e0 = T(lo), e1 = T(hi), bw = (e1 - e0 || 1) / nb
  const bins = Array.from({ length: nb }, (_, i) => ({ i, by: new Map<string, number>(), n: 0 }))
  pts.forEach((p) => { const i = Math.min(nb - 1, Math.floor((T(p.v) - e0) / bw)); const q = bins[i]; q.n++; q.by.set(p.layer, (q.by.get(p.layer) ?? 0) + 1) })
  const nmax = Math.max(...bins.map((q) => q.n)), H2 = 260, Tp2 = 20, Bp2 = 40
  const HX = (t: number) => L + ((t - e0) / (e1 - e0 || 1)) * (W - L - R), HY = (n: number) => Tp2 + (1 - n / nmax) * (H2 - Tp2 - Bp2)
  const u = o.unit ? ` (${o.unit})` : ''
  const f = (v: number) => fmtNum(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)
  const tk2 = log ? logTicks(lo, hi).map((v) => ({ v, x: HX(Math.log10(v)) })) : nice(lo, hi).map((v) => ({ v, x: HX(v) }))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><span className="text-sm">Paramètre</span><ParamSelect value={o.id} onChange={setId} opts={opts} label="Paramètre" /><span className="text-xs text-muted-foreground">{pts.length} valeurs · {layers.length} {grp === 'couche' ? 'faciès' : 'formation(s)'}{log ? ' · échelle logarithmique' : ''}</span></div>
      <SvgCard title={`Boîtes à moustaches par ${grp === 'couche' ? 'faciès' : grp} · ${o.param.l}${u}`} sub="Boîte = quartiles Q1–Q3, trait = médiane, moustaches = min–max, losange = moyenne, repère rouge = valeur caractéristique (moyenne − σ/2)" w={W} h={H1} name={`boites_${o.param.l}.svg`}>
        {ticks.map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={Tp} y2={H1 - 30} stroke="#888" strokeDasharray="3 4" opacity={0.4} /><text x={X(v)} y={H1 - 14} textAnchor="middle" fontSize={11}>{f(v)}</text></g>)}
        {rows.map((r, i) => { const y = Tp + i * rowH + rowH / 2; return (
          <g key={r.l}>
            <rect x={8} y={y - 6} width={11} height={11} rx={2} fill={r.col} stroke="#555" strokeWidth={0.5} /><text x={26} y={y + 4} fontSize={12} fontWeight={600}>{r.l.length > 20 ? r.l.slice(0, 19) + '…' : r.l}</text><text x={26} y={y + 17} fontSize={10} opacity={0.7}>n = {r.s.n}</text>
            <line x1={X(r.s.min)} x2={X(r.s.max)} y1={y} y2={y} stroke="#444" strokeWidth={1.4} /><line x1={X(r.s.min)} x2={X(r.s.min)} y1={y - 6} y2={y + 6} stroke="#444" /><line x1={X(r.s.max)} x2={X(r.s.max)} y1={y - 6} y2={y + 6} stroke="#444" />
            <rect x={X(r.q1)} y={y - 13} width={Math.max(1.5, X(r.q3) - X(r.q1))} height={26} fill={r.col} fillOpacity={0.55} stroke="#333" /><line x1={X(r.md)} x2={X(r.md)} y1={y - 13} y2={y + 13} stroke="#111" strokeWidth={2.2} />
            <path d={`M${X(r.s.mean)} ${y - 5}l5 5l-5 5l-5 -5z`} fill="#fff" stroke="#111" />
            {r.kc !== null && r.kc > 0 && (!log || r.kc > 0) && <g><line x1={X(Math.max(a, r.kc))} x2={X(Math.max(a, r.kc))} y1={y - 17} y2={y + 17} stroke="#dc2626" strokeWidth={2} /></g>}
            <text x={W - R + 10} y={y - 2} fontSize={11}>moy. {f(r.s.mean)}</text><text x={W - R + 10} y={y + 12} fontSize={11} fill="#dc2626">{r.kc !== null ? `Xk ≈ ${f(r.kc)}` : '—'}</text>
            <title>{`${r.l} : n = ${r.s.n} · min ${f(r.s.min)} · Q1 ${f(r.q1)} · médiane ${f(r.md)} · Q3 ${f(r.q3)} · max ${f(r.s.max)} · moyenne ${f(r.s.mean)}`}</title>
          </g>) })}
        <text x={(L + W - R) / 2} y={H1 - 1} textAnchor="middle" fontSize={11.5} fontWeight={600}>{o.param.l}{u}</text>
      </SvgCard>
      <SvgCard title={`Histogramme · ${o.param.l}${u}`} sub={`Effectifs par classe, empilés par ${grp === 'couche' ? 'faciès' : grp}`} w={W} h={H2} name={`histogramme_${o.param.l}.svg`}>
        {bins.map((q) => { let acc = 0; return <g key={q.i}>{[...q.by.entries()].map(([l, n]) => { const y1 = HY(acc + n), y0 = HY(acc); acc += n; return <rect key={l} x={HX(e0 + q.i * bw) + 1} y={y1} width={Math.max(1, HX(e0 + (q.i + 1) * bw) - HX(e0 + q.i * bw) - 2)} height={y0 - y1} fill={pts.find((p) => p.layer === l)!.col} stroke="#444" strokeWidth={0.5}><title>{`${l} : ${n}`}</title></rect> })}{q.n > 0 && <text x={(HX(e0 + q.i * bw) + HX(e0 + (q.i + 1) * bw)) / 2} y={HY(q.n) - 4} textAnchor="middle" fontSize={10}>{q.n}</text>}</g> })}
        <line x1={L} x2={W - R} y1={H2 - Bp2} y2={H2 - Bp2} stroke="#444" />
        {tk2.map((t) => <g key={t.v}><line x1={t.x} x2={t.x} y1={H2 - Bp2} y2={H2 - Bp2 + 4} stroke="#444" /><text x={t.x} y={H2 - Bp2 + 17} textAnchor="middle" fontSize={11}>{f(t.v)}</text></g>)}
        <text x={(L + W - R) / 2} y={H2 - 6} textAnchor="middle" fontSize={11.5} fontWeight={600}>{o.param.l}{u}</text>
      </SvgCard>
    </div>
  )
}

/* ---- corrélation entre deux paramètres ---- */
interface Preset { x: string; y: string; log: boolean; ref?: 'em' | 'rf' }
function Corr({ project, list, opts, preset }: { project: Project; list: Sondage[]; opts: ParamOpt[]; preset?: Preset }) {
  const has = (id: string) => opts.some((o) => o.id === id)
  const [xi, setXi] = React.useState(preset && has(preset.x) ? preset.x : opts[0].id)
  const [yi, setYi] = React.useState(preset && has(preset.y) ? preset.y : (opts[1] ?? opts[0]).id)
  const [log, setLog] = React.useState(preset?.log ?? false)
  const ox = opts.find((o) => o.id === xi) ?? opts[0], oy = opts.find((o) => o.id === yi) ?? opts[0]
  const pairs = React.useMemo(() => {
    const out: { sd: string; z: number; x: number; y: number; layer: string; col: string }[] = []
    for (const sd of list) {
      const A = pointsOf(project, sd, ox, 0), B = pointsOf(project, sd, oy, 0)
      if (!A.length || !B.length) continue
      const tol = ox.test === oy.test ? 0.05 : 0.5
      for (const p of A) {
        let best: (typeof B)[number] | null = null
        for (const q of B) if (Math.abs(q.z - p.z) <= tol && (!best || Math.abs(q.z - p.z) < Math.abs(best.z - p.z))) best = q
        if (best) { const l = layerAt(project, sd, p.z); out.push({ sd: sd.name, z: p.z, x: p.v, y: best.v, layer: l?.name ?? '—', col: l?.color ?? GREY }) }
      }
    }
    return out
  }, [project, list, ox, oy])
  const sel = (
    <div className="flex flex-wrap items-center gap-2"><span className="text-sm">X</span><ParamSelect value={xi} onChange={setXi} opts={opts} label="Paramètre X" /><span className="text-sm">Y</span><ParamSelect value={yi} onChange={setYi} opts={opts} label="Paramètre Y" />
      <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} />Échelles logarithmiques</label><span className="text-xs text-muted-foreground">{pairs.length} couple(s) à moins de {ox.test === oy.test ? '5 cm' : '50 cm'} de profondeur</span></div>
  )
  const okP = pairs.filter((p) => !log || (p.x > 0 && p.y > 0))
  if (okP.length < 3) return <div className="space-y-3">{sel}<Empty t="Moins de 3 couples de valeurs à la même profondeur : choisissez deux paramètres mesurés dans les mêmes sondages." /></div>
  const T = (v: number) => (log ? Math.log10(v) : v)
  const xs = okP.map((p) => p.x), ys = okP.map((p) => p.y)
  const ext = (v: number[]): [number, number] => { const lo = Math.min(...v), hi = Math.max(...v); return log ? [lo * 0.7, hi * 1.4] : [lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.06 || 1] }
  const [x0, x1] = ext(xs), [y0, y1] = ext(ys)
  const W = 1000, H = 560, L = 76, R = 24, Tp = 24, B = 56
  const X = (v: number) => L + ((T(v) - T(x0)) / (T(x1) - T(x0) || 1)) * (W - L - R), Y = (v: number) => H - B - ((T(v) - T(y0)) / (T(y1) - T(y0) || 1)) * (H - Tp - B)
  // régression linéaire (sur les valeurs transformées si log)
  const n = okP.length, tx = okP.map((p) => T(p.x)), ty = okP.map((p) => T(p.y)), mx = tx.reduce((s, v) => s + v, 0) / n, my = ty.reduce((s, v) => s + v, 0) / n
  const sxx = tx.reduce((s, v) => s + (v - mx) ** 2, 0), sxy = tx.reduce((s, v, i) => s + (v - mx) * (ty[i] - my), 0), syy = ty.reduce((s, v) => s + (v - my) ** 2, 0)
  const sl = sxx > 0 ? sxy / sxx : 0, ic = my - sl * mx, r2 = sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0
  const yAt = (x: number) => (log ? Math.pow(10, ic + sl * Math.log10(x)) : ic + sl * x)
  const f = (v: number) => fmtNum(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)
  const xt = log ? logTicks(x0, x1) : nice(x0, x1), yt = log ? logTicks(y0, y1) : nice(y0, y1)
  const eq = log ? `${oy.param.l} = ${f(Math.pow(10, ic))} · ${ox.param.l}^${fmtNum(sl, 2)}` : `${oy.param.l} = ${fmtNum(sl, 3)} · ${ox.param.l} ${ic < 0 ? '−' : '+'} ${fmtNum(Math.abs(ic), 3)}`
  const layers = [...new Map(okP.map((p) => [p.layer, p.col])).entries()]
  const ref = preset?.ref
  const clipY = (y: number) => Math.min(Math.max(y, y0), y1)
  return (
    <div className="space-y-3">{sel}
      <SvgCard title={`${oy.label} en fonction de ${ox.label}`} sub={`n = ${n} · régression ${log ? 'log–log' : 'linéaire'} : ${eq} · R² = ${fmtNum(r2, 2)}`} w={W} h={H} name={`correlation_${oy.param.l}_${ox.param.l}.svg`}>
        <rect x={L} y={Tp} width={W - L - R} height={H - Tp - B} fill="none" stroke="#444" />
        {xt.map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={Tp} y2={H - B} stroke="#888" strokeDasharray="3 4" opacity={0.35} /><text x={X(v)} y={H - B + 16} textAnchor="middle" fontSize={11}>{f(v)}</text></g>)}
        {yt.map((v) => <g key={'y' + v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#888" strokeDasharray="3 4" opacity={0.35} /><text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize={11}>{f(v)}</text></g>)}
        <text x={(L + W - R) / 2} y={H - 12} textAnchor="middle" fontSize={12} fontWeight={600}>{ox.label}{ox.unit ? ` (${ox.unit})` : ''}</text>
        <text transform={`translate(18 ${(Tp + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={600}>{oy.label}{oy.unit ? ` (${oy.unit})` : ''}</text>
        {ref === 'em' && [[8, 'EM / p*LM = 8'], [15, 'EM / p*LM = 15']].map(([k, t]) => { const xa = Math.max(x0, y0 / (k as number)), xb = Math.min(x1, y1 / (k as number)); return xa < xb ? <g key={k as number}><line x1={X(xa)} x2={X(xb)} y1={Y((k as number) * xa)} y2={Y((k as number) * xb)} stroke="#2563eb" strokeWidth={1.6} strokeDasharray="7 4" /><text x={X(xb) - 6} y={Y((k as number) * xb) + 14} textAnchor="end" fontSize={11} fill="#2563eb">{t as string}</text></g> : null })}
        {ref === 'em' && <text x={L + 8} y={Tp + 16} fontSize={11} fill="#2563eb">8 à 15 : sol normalement consolidé · &gt; 15 : surconsolidé ou altéré · &lt; 8 : sous-consolidé ou remanié</text>}
        {ref === 'rf' && ([[1, 'sables propres'], [2, 'sables limoneux'], [4, 'limons'], [8, 'argiles']] as [number, string][]).map(([k, t], i, a) => k >= x0 && k <= x1 ? <g key={k as number}><line x1={X(k as number)} x2={X(k as number)} y1={Tp} y2={H - B} stroke="#2563eb" strokeWidth={1.6} strokeDasharray="7 4" /><text x={X(k as number) - 5} y={Tp + 15 + (i % 2) * 14} textAnchor="end" fontSize={11} fill="#2563eb">{t as string}</text>{i === a.length - 1 && <text x={X(k as number) + 5} y={Tp + 15} fontSize={11} fill="#2563eb">sols organiques</text>}</g> : null)}
        {sl !== 0 && <line x1={X(x0)} x2={X(x1)} y1={Y(clipY(yAt(x0)))} y2={Y(clipY(yAt(x1)))} stroke="#dc2626" strokeWidth={2} />}
        {okP.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={4.6} fill={p.col} fillOpacity={0.85} stroke="#333" strokeWidth={0.8}><title>{`${p.sd} · ${fmtNum(p.z, 2)} m · ${p.layer} · ${f(p.x)} ; ${f(p.y)}`}</title></circle>)}
        {layers.map(([l, c], i) => <g key={l}><circle cx={W - R - 150} cy={Tp + 16 + i * 16} r={4.5} fill={c} stroke="#333" strokeWidth={0.8} /><text x={W - R - 140} y={Tp + 20 + i * 16} fontSize={11}>{l.length > 22 ? l.slice(0, 21) + '…' : l}</text></g>)}
      </SvgCard>
    </div>
  )
}

/* ---- états hydriques : w, wL, wP en fonction de la profondeur ---- */
function Etat({ project, list, opts }: { project: Project; list: Sondage[]; opts: ParamOpt[] }) {
  const series = [['w.w', 'w', '#2563eb'], ['atterberg.wL', 'wL', '#dc2626'], ['atterberg.wP', 'wP', '#16a34a']].map(([id, l, c]) => ({ l, c, o: opts.find((o) => o.id === id) })).filter((s) => s.o) as { l: string; c: string; o: ParamOpt }[]
  const data = series.map((s) => ({ ...s, pts: collect(project, list, s.o) }))
  const all = data.flatMap((d) => d.pts)
  if (all.length < 3) return <Empty t="Il faut des teneurs en eau (w) et des limites d’Atterberg (wL, wP) dans les sondages." />
  const W = 760, H = 640, L = 56, R = 20, Tp = 36, B = 44
  const zmax = Math.max(2, Math.ceil(Math.max(...all.map((p) => p.z)))), vmax = Math.max(10, Math.ceil(Math.max(...all.map((p) => p.v)) / 10) * 10)
  const X = (v: number) => L + (v / vmax) * (W - L - R), Y = (z: number) => Tp + (z / zmax) * (H - Tp - B)
  return (
    <SvgCard title="États hydriques en fonction de la profondeur" sub="Teneur en eau naturelle w comparée aux limites de liquidité wL et de plasticité wP : w proche de wL = sol mou, w proche de wP = sol ferme" w={W} h={H} name="etats_w_wL_wP.svg">
      <rect x={L} y={Tp} width={W - L - R} height={H - Tp - B} fill="none" stroke="#444" />
      {nice(0, vmax).map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={Tp} y2={H - B} stroke="#888" strokeDasharray="3 4" opacity={0.35} /><text x={X(v)} y={H - B + 16} textAnchor="middle" fontSize={11}>{v}</text></g>)}
      {nice(0, zmax).map((v) => <g key={'y' + v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#888" strokeDasharray="3 4" opacity={0.35} /><text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize={11}>{v}</text></g>)}
      <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize={12} fontWeight={600}>Teneur en eau et limites (%)</text>
      <text transform={`translate(16 ${(Tp + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={600}>Profondeur (m)</text>
      {data.map((d, k) => d.pts.map((p, i) => { const x = X(p.v), y = Y(p.z); return <g key={d.l + i}>{k === 0 ? <circle cx={x} cy={y} r={4.3} fill={d.c} stroke="#fff" strokeWidth={0.8} /> : k === 1 ? <path d={`M${x} ${y - 5}l5 9h-10z`} fill={d.c} stroke="#fff" strokeWidth={0.8} /> : <rect x={x - 4} y={y - 4} width={8} height={8} fill={d.c} stroke="#fff" strokeWidth={0.8} />}<title>{`${d.l} = ${fmtNum(p.v, 1)} % · ${p.sd} · ${fmtNum(p.z, 2)} m · ${p.layer}`}</title></g> }))}
      {data.map((d, i) => <g key={d.l}><circle cx={L + 12 + i * 70} cy={Tp - 14} r={4.5} fill={d.c} /><text x={L + 22 + i * 70} y={Tp - 10} fontSize={12} fontWeight={600}>{d.l}</text></g>)}
    </SvgCard>
  )
}

/* ---- Robertson (2009) : Qtn – Fr et indice de comportement Ic ---- */
const ZONES: { to: number; l: string; c: string }[] = [
  { to: 1.31, l: 'Sables graveleux à sables denses', c: '#f59e0b' }, { to: 2.05, l: 'Sables : propres à limoneux', c: '#facc15' }, { to: 2.6, l: 'Mélanges sableux : sables limoneux à limons sableux', c: '#a3e635' },
  { to: 2.95, l: 'Mélanges limoneux : limons argileux à argiles limoneuses', c: '#34d399' }, { to: 3.6, l: 'Argiles : argiles limoneuses à argiles', c: '#60a5fa' }, { to: 99, l: 'Sols organiques : tourbes', c: '#a78bfa' },
]
const zoneOf = (ic: number) => ZONES.findIndex((z) => ic < z.to)
function Robertson({ project, list }: { project: Project; list: Sondage[] }) {
  const data = React.useMemo(() => {
    const out: { sd: string; z: number; Q: number; F: number; ic: number; layer: string; col: string }[] = []
    const Pq = paramsOf('cpt').find((q) => q.id === 'qt')
    for (const sd of list) for (const r of sd.data.cpt ?? []) {
      if (!ok(r.qc) || !ok(r.fs) || r.z <= 0.2) continue
      const st = stress(project, sd, r.z); if (!st || st.eff <= 0) continue
      const qtv = (Pq ? pv('cpt', Pq, r, { proj: project, sd }) : null) ?? r.qc
      const qn = (qtv as number) * 1000 - st.sv
      if (qn <= 0 || (r.fs as number) <= 0) continue
      const F = ((r.fs as number) * 1000 / qn) * 100
      let n = 1, Q = 0, ic = 0
      for (let i = 0; i < 20; i++) {
        Q = (qn / 100) * Math.pow(100 / st.eff, n)
        ic = Math.sqrt((3.47 - Math.log10(Q)) ** 2 + (Math.log10(F) + 1.22) ** 2)
        const nn = Math.min(1, 0.381 * ic + 0.05 * (st.eff / 100) - 0.15)
        if (Math.abs(nn - n) < 0.005) { n = nn; break }
        n = nn
      }
      Q = (qn / 100) * Math.pow(100 / st.eff, n)
      if (!(Q > 0) || !(F > 0)) continue
      const l = layerAt(project, sd, r.z)
      out.push({ sd: sd.name, z: r.z, Q, F, ic, layer: l?.name ?? '—', col: l?.color ?? GREY })
    }
    return out
  }, [project, list])
  const [by, setBy] = React.useState<'zone' | 'layer'>('zone')
  if (data.length < 5) return <Empty t="Il faut des mesures CPT (qc et fs) avec des faciès pour calculer σ'v0 : renseignez les poids volumiques et la nappe." />
  const step = Math.ceil(data.length / 3000), pts = data.filter((_, i) => i % step === 0)
  const W = 1000, H = 640, L = 72, R = 24, Tp = 20, B = 56
  const fx0 = 0.1, fx1 = 10, qy0 = 1, qy1 = 1000
  const X = (v: number) => L + ((Math.log10(v) - Math.log10(fx0)) / (Math.log10(fx1) - Math.log10(fx0))) * (W - L - R)
  const Y = (v: number) => H - B - ((Math.log10(v) - Math.log10(qy0)) / (Math.log10(qy1) - Math.log10(qy0))) * (H - Tp - B)
  // courbes Ic = constante : (3,47 − log Q)² + (log F + 1,22)² = Ic²
  const arc = (ic: number) => { const pp: string[] = []; for (let a = -Math.PI / 2; a <= Math.PI / 2 + 1e-9; a += Math.PI / 120) { const lf = -1.22 + ic * Math.sin(a), lq = 3.47 - ic * Math.cos(a), F = Math.pow(10, lf), Q = Math.pow(10, lq); if (F >= fx0 && F <= fx1 && Q >= qy0 && Q <= qy1) pp.push(`${X(F)},${Y(Q)}`) } return pp.join(' ') }
  const cnt = ZONES.map(() => 0); data.forEach((p) => cnt[zoneOf(p.ic)]++)
  const layers = [...new Map(pts.map((p) => [p.layer, p.col])).entries()]
  const zc = (ic: number) => ZONES[zoneOf(ic)].c
  const lab: [number, number, number][] = [[1.1, 0, 0], [1.7, 0, 0], [2.3, 0, 0], [2.78, 0, 0], [3.3, 0, 0], [3.8, 0, 0]]
  void lab
  const legX = W - R - 330
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm"><span>Couleur des points :</span>
        <Select value={by} onValueChange={(v) => setBy(v as 'zone' | 'layer')}><SelectTrigger className="h-8 w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="zone">Zone de comportement (Ic)</SelectItem><SelectItem value="layer">Faciès</SelectItem></SelectContent></Select>
        <span className="text-xs text-muted-foreground">{data.length} points CPT · σv0 et u0 du modèle (poids volumiques des faciès, nappe du sondage)</span></div>
      <SvgCard title="Classification de Robertson (2009) : Qtn – Fr" sub={`Qtn = [(qt − σv0)/Pa]·(Pa/σ'v0)ⁿ avec n ajusté par itération sur Ic ; Fr = fs/(qt − σv0). ${ZONES.map((z, i) => ({ p: Math.round((cnt[i] / data.length) * 100), t: z.l.split(':')[0].toLowerCase() })).filter((x) => x.p > 0).map((x) => `${x.p} % ${x.t}`).join(' · ')}`} w={W} h={H} name="robertson_Qtn_Fr.svg">
        <defs><clipPath id="robclip"><rect x={L} y={Tp} width={W - L - R} height={H - Tp - B} /></clipPath></defs>
        <rect x={L} y={Tp} width={W - L - R} height={H - Tp - B} fill="#fff" />
        <g clipPath="url(#robclip)">
          {ZONES.map((z, i) => { const outer = i === 0 ? null : arc(ZONES[i - 1].to); const inner = i === ZONES.length - 1 ? null : arc(z.to); void outer; void inner
            // zone = disque Ic<to moins disque Ic<to précédent, tracée par remplissage évenodd de deux secteurs
            const disk = (ic: number) => { const pp: string[] = []; for (let a = 0; a <= 2 * Math.PI + 1e-9; a += Math.PI / 90) pp.push(`${X(Math.pow(10, -1.22 + ic * Math.sin(a)))},${Y(Math.pow(10, 3.47 - ic * Math.cos(a)))}`); return 'M' + pp.join('L') + 'Z' }
            const d = (i === ZONES.length - 1 ? `M${L},${Tp}H${W - R}V${H - B}H${L}Z` : disk(z.to)) + (i === 0 ? '' : disk(ZONES[i - 1].to))
            return <path key={i} d={d} fill={z.c} fillOpacity={0.35} fillRule="evenodd" />
          })}
          {ZONES.slice(0, -1).map((z) => <polyline key={z.to} points={arc(z.to)} fill="none" stroke="#555" strokeWidth={1.2} />)}
        </g>
        <rect x={L} y={Tp} width={W - L - R} height={H - Tp - B} fill="none" stroke="#444" />
        {[0.1, 0.2, 0.5, 1, 2, 5, 10].map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={Tp} y2={H - B} stroke="#888" strokeDasharray="3 4" opacity={0.3} /><text x={X(v)} y={H - B + 16} textAnchor="middle" fontSize={11}>{v}</text></g>)}
        {[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((v) => <g key={'y' + v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#888" strokeDasharray="3 4" opacity={0.3} /><text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize={11}>{v}</text></g>)}
        <text x={(L + W - R) / 2} y={H - 12} textAnchor="middle" fontSize={12} fontWeight={600}>Rapport de frottement normalisé Fr (%)</text>
        <text transform={`translate(18 ${(Tp + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={600}>Résistance de pointe normalisée Qtn</text>
        {pts.map((p, i) => <circle key={i} cx={X(Math.min(fx1, Math.max(fx0, p.F)))} cy={Y(Math.min(qy1, Math.max(qy0, p.Q)))} r={2.6} fill={by === 'zone' ? zc(p.ic) : p.col} fillOpacity={0.8} stroke="#222" strokeWidth={0.4}><title>{`${p.sd} · ${fmtNum(p.z, 2)} m · ${p.layer} · Qtn ${fmtNum(p.Q, 1)} · Fr ${fmtNum(p.F, 2)} % · Ic ${fmtNum(p.ic, 2)}`}</title></circle>)}
        <rect x={legX} y={Tp + 6} width={316} height={by === 'zone' ? 118 : 12 + 16 * layers.length} fill="#fff" fillOpacity={0.9} stroke="#999" />
        {by === 'zone' ? ZONES.map((z, i) => <g key={i}><rect x={legX + 8} y={Tp + 14 + i * 18} width={14} height={11} fill={z.c} stroke="#555" strokeWidth={0.5} /><text x={legX + 28} y={Tp + 24 + i * 18} fontSize={10.5} fill="#111">{`Ic ${i === 0 ? '< 1,31' : i === ZONES.length - 1 ? '> 3,60' : `${ZONES[i - 1].to.toLocaleString('fr-FR')} à ${z.to.toLocaleString('fr-FR')}`} : ${z.l.length > 44 ? z.l.slice(0, 43) + '…' : z.l}`}</text></g>)
          : layers.map(([l, c], i) => <g key={l}><circle cx={legX + 14} cy={Tp + 20 + i * 16} r={4.5} fill={c} stroke="#333" strokeWidth={0.8} /><text x={legX + 26} y={Tp + 24 + i * 16} fontSize={11} fill="#111">{l.length > 36 ? l.slice(0, 35) + '…' : l}</text></g>)}
      </SvgCard>
    </div>
  )
}
