import * as React from 'react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Download, Info, Lock, RotateCcw, Send, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Field, NumInput } from '@/components/common'
import { CAT, PE_METHODES, computeEssai, depOf, engine, sondeCalc, type Essai, type RawResult } from '@/core/raw/api'
import { ok, p0Auto } from '@/core/geocore'
import { download } from '@/lib/io'
import { rawActions, sondeActions } from '@/store/raw'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn, fmtNum } from '@/lib/utils'
import { ChampInput, Releves, condOk } from './RawPage'
import { PAL, SpecChart, type Handle, type Spec } from './SpecChart'
import { applyBorne, qcItems } from './pressio'
import { confirm } from '@/components/confirm'

const M = () => engine.METHODES.pressio
const fx = (v: number | null | undefined, d = 2) => (ok(v) ? (v as number).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—')

/** Dépouillement d'un essai pressiométrique : résultats, courbes à poignées p1/p2/pf, plage, sonde, calculs, contrôles, profil, notes */
export function PressioBody({ e, R }: { e: Essai; R: RawResult }) {
  const project = useProject((s) => s.project)
  const [view, setView] = React.useState<'corr' | 'brute' | 'inv'>('corr')
  const [snap, setSnap] = React.useState(false)
  const [tab, setTab] = React.useState('releves')
  const svgRef = React.useRef<SVGSVGElement | null>(null)
  const sd = project.sondages.find((s) => s.id === e.sd)
  const { essais, sondes } = depOf(project)
  const sonde = sondes.find((s) => s.id === e.sonde)
  const C = CAT.pressio
  const n = R.n as number

  const move = (id: 'i1' | 'i2' | 'pf', val: number, libre: boolean) => rawActions.patch(e.id, (d) => applyBorne(d, R, id, val, libre, snap ? 'always' : libre ? 'never' : 'near'), 'lazy')
  const specs = React.useMemo<Spec[]>(() => { try { return M().vues(e, R) } catch { return [] } }, [e, R])
  const spec: Spec | undefined = React.useMemo(() => {
    if (view === 'inv') { const q = specs.find((s) => s.id === 'inv'); return q ? { ...q, id: 'vp', handles: [] } : undefined }
    if (view === 'brute') {
      const U = (C as unknown as { unitesP: Record<string, number> }).unitesP?.[e.par.unitP] ?? 1
      const rows = e.brut.filter((r) => ok(r.p) && ok(r.v60)).slice().sort((a, b) => (a.p as number) - (b.p as number))
      return { id: 'vp', title: 'Courbe brute V(p) lue (sans correction)', xl: 'p lue (MPa)', yl: 'V (cm³)', xmin: 0, ymin: 0, series: [{ pts: rows.map((r) => [(r.p as number) * U, r.v60 as number]), line: true, dots: true, color: PAL.c1, r: 3.5 }, { pts: rows.filter((r) => ok(r.v30)).map((r) => [(r.p as number) * U, r.v30 as number]), dots: true, color: '#9aa7b5', r: 2.5 }], legend: [[PAL.c1, 'V 60 s lu'], ['#9aa7b5', 'V 30 s lu']] }
    }
    return specs.find((s) => s.id === 'vp')
  }, [view, specs, e])

  const onHandle = (h: Handle, x: number) => { if (h.cont) move(h.id as 'i1' | 'i2' | 'pf', x, h.id !== 'pf') }
  const out = R.out as Record<string, number>
  const pl = R.pl as { mode: string; retenue?: string; methods?: Record<string, any> } | undefined
  const plMeth = pl?.retenue ? ({ inv: 'Méthode 1/V', dh: 'Double hyperbole' } as Record<string, string>)[pl.retenue] : pl?.mode === 'directe' ? 'Lecture directe sur la courbe' : ''
  const qc = qcItems(e, R, sonde)
  const nOk = qc.filter((q) => q.ok).length

  const qcFix = () => {
    const fixed: string[] = [], left: string[] = []
    const needSonde = qc.some((x) => !x.ok && /Étalonnage sonde/.test(x.t))
    if (needSonde) {
      const c = sondes.map((s) => ({ s, o: sondeCalc(project, s) })).filter((q) => ok(q.o.Vc) && q.o.Vc > 0).sort((a, b) => (b.s.cal?.rows?.length ?? 0) - (a.s.cal?.rows?.length ?? 0))
      if (c.length) { rawActions.patch(e.id, (d) => { d.sonde = c[0].s.id }); fixed.push(`sonde « ${c[0].s.nom} » rattachée`) } else left.push('aucune sonde avec étalonnage valide : complétez la page Sondes')
    }
    if (qc.some((x) => !x.ok && /Plage pseudo/.test(x.t)) && R.manuel) { rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null } }); fixed.push('plage remise en automatique') }
    qc.filter((x) => !x.ok && !/Étalonnage sonde|Plage pseudo/.test(x.t)).forEach((x) => left.push(x.t))
    toast(fixed.length ? `Corrigé : ${fixed.join(', ')}.` : 'Rien à corriger automatiquement.', { description: left.length ? `À vérifier : ${left.join(' ; ')}.` : undefined })
  }

  const kpis = [
    { k: 'EM', l: <>E<sub>M</sub> · Module</>, v: out.EM, d: 2, s: ok(R.p2) ? `Plage p1 → p2 · ${(R.nseg as number) + 1} paliers` : '', lock: !!R.manuel, c: '#D96B27' },
    { k: 'Pl', l: <>p<sub>LM</sub> · Pression limite</>, v: out.Pl, d: 2, s: plMeth ?? '', net: ok(out.Pl) && ok(out.p0) ? out.Pl - out.p0 : null, nl: <>p*<sub>LM</sub></>, tag: pl?.mode === 'extrapolée' ? 'extrapolée' : '', c: '#d9731f' },
    { k: 'Pf', l: <>p<sub>fM</sub> · Pression de fluage</>, v: out.Pf, d: 2, s: R.pfManuel ? 'Imposée' : 'Intersection droites de fluage', net: ok(out.Pf) && ok(out.p0) ? out.Pf - out.p0 : null, nl: <>p*<sub>fM</sub></>, c: '#1E6091' },
    { k: 'p0', l: <>σ<sub>hs</sub> (p0) · Contrainte</>, v: out.p0, d: 3, s: e.p0?.mode === 'saisi' ? 'Saisie' : 'Calculée (K0, σ′v0, nappe)', c: '#8a948f' },
  ]
  const chip = (l: string, v: string) => <span key={l} className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs">{l} <b className="num">{v}</b></span>

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.k} className={cn('rounded-xl border bg-card p-3', !ok(k.v) && 'opacity-60')} style={{ borderTopColor: k.c, borderTopWidth: 3 }}>
              <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{k.l}</span>{k.lock && <Lock className="h-3.5 w-3.5" aria-label="Réglage manuel" />}</div>
              <div className="mt-1 flex items-baseline gap-1.5"><b className="num text-2xl">{fx(k.v, k.d)}</b><span className="text-xs text-muted-foreground">MPa</span>{k.tag && <em className="ml-1 rounded bg-warning/15 px-1.5 text-[10px] font-medium not-italic text-warning">{k.tag}</em>}</div>
              {k.nl && <div className="text-xs text-muted-foreground">{k.nl} = <b className="num text-foreground">{fx(k.net, 2)}</b> MPa</div>}
              <div className="mt-0.5 text-xs text-muted-foreground">{k.s}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className={cn('rounded-md px-2 py-0.5 text-xs font-medium', R.manuel ? 'bg-warning/15 text-warning' : 'bg-secondary')}>{R.manuel ? 'réglage manuel' : 'calcul automatique'}</span>
          {pl && chip('pLM', pl.mode)}
          {ok(out.Pl) && ok(out.p0) && chip('pLM*', fx(out.Pl - out.p0) + ' MPa')}
          {ok(out.EM) && ok(out.Pl) && chip('EM/pLM', fx(out.EM / out.Pl, 1))}
          {ok(out.EM) && ok(out.Pl) && ok(out.p0) && out.Pl - out.p0 > 0 && chip('EM/pLM*', fx(out.EM / (out.Pl - out.p0), 1))}
          {ok(R.p2) && <>{chip('p1', `${fx(R.p1 as number)} MPa · V1 ${fx(R.V1 as number, 0)}`)}{chip('p2', `${fx(R.p2 as number)} MPa · V2 ${fx(R.V2 as number, 0)}`)}{ok(R.VL) && chip('VL', fx(R.VL as number, 0) + ' cm³')}{ok(R.pfMi) && chip('pfMi', fx(R.pfMi as number) + ' MPa')}</>}
        </div>

        <Card>
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0 pb-2">
            <div><CardTitle className="text-sm">Courbes pressiométriques et de fluage</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">{view === 'corr' ? 'Glissez les poignées p1, p2 et pf, ou saisissez leurs valeurs, pour ajuster la plage pseudo-élastique.' : 'Vue de contrôle : revenez à « Corrigée » pour ajuster la plage.'}</p></div>
            <div className="flex items-center gap-2">
              <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as typeof view)} aria-label="Type de courbe"><ToggleGroupItem value="corr">Corrigée</ToggleGroupItem><ToggleGroupItem value="brute">Brute</ToggleGroupItem><ToggleGroupItem value="inv">1/V</ToggleGroupItem></ToggleGroup>
              <Button variant="ghost" size="icon-sm" aria-label="Télécharger le graphique (SVG)" title="Télécharger le graphique (SVG)" onClick={() => { const sv = svgRef.current; if (!sv) return; const src = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(sv).replace('<svg ', '<svg font-family="Arial, sans-serif" ').replace(/hsl\(var\(--[a-z-]+\)\)/g, '#999'); download(src, `courbe_${fx(e.z, 2).replace(',', '_')}m.svg`, 'image/svg+xml') }}><Download /></Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {view === 'corr' && ok(R.p2) && <RangePanel e={e} R={R} snap={snap} setSnap={setSnap} move={move} />}
            {spec ? <SpecChart spec={spec} width={760} onHandle={onHandle} svgRef={svgRef} /> : <p className="py-10 text-center text-sm text-muted-foreground">Pas encore de courbe : saisissez au moins 4 paliers de pression et de volume dans l’onglet Relevés.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3">
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList><TabsTrigger value="releves">Relevés ({e.brut.length})</TabsTrigger><TabsTrigger value="reglages">Réglages</TabsTrigger><TabsTrigger value="sonde">Sonde</TabsTrigger><TabsTrigger value="calculs">Calculs</TabsTrigger></TabsList>
              <TabsContent value="releves" className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">{C.champs.filter((c) => condOk(e, c.si)).map((c) => <ChampInput key={c.k} e={e} c={c} scope="par" />)}</div>
                <Releves e={e} />
              </TabsContent>
              <TabsContent value="reglages"><Reglages e={e} R={R} move={move} /></TabsContent>
              <TabsContent value="sonde"><SondeTab e={e} R={R} /></TabsContent>
              <TabsContent value="calculs"><Calculs e={e} R={R} /></TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      <aside className="space-y-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm">Contrôles de qualité</CardTitle>
            <Button size="xs" variant={nOk === qc.length ? 'ghost' : 'outline'} disabled={nOk === qc.length} onClick={qcFix} title="Corrige automatiquement ce qui peut l'être (plage en automatique, sonde d'étalonnage valide)"><Sparkles /> {nOk === qc.length ? `${nOk} / ${qc.length} OK` : `Corriger ${nOk}/${qc.length}`}</Button></CardHeader>
          <CardContent className="space-y-2">
            {qc.map((q, i) => <div key={i} className="flex items-start gap-2 text-sm">{q.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}<div><div className="font-medium">{q.t}</div>{q.s && <div className="text-xs text-muted-foreground">{q.s}</div>}</div></div>)}
            {R.flags.map((f, i) => <div key={'f' + i} className="flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><div className="text-xs">{f.t}{/^Vc inconnu/.test(f.t) && <button className="ml-1 underline" onClick={() => setTab('sonde')}>Ouvrir l’onglet Sonde</button>}</div></div>)}
          </CardContent>
        </Card>
        <ProfilCard e={e} sdId={e.sd} />
        <Notes e={e} />
      </aside>
      <span className="hidden">{sd?.name}{essais.length}{n}</span>
    </div>
  )
}

/* ---------- plage pseudo-élastique : p1, p2, pf ---------- */
function RangePanel({ e, R, snap, setSnap, move }: { e: Essai; R: RawResult; snap: boolean; setSnap: (v: boolean) => void; move: (id: 'i1' | 'i2' | 'pf', val: number, libre: boolean) => void }) {
  const P = (R.pts as { P: number; C?: number }[]).map((q) => q.P)
  const at = (x: number) => { let lo = 0; P.forEach((q, i) => { if (q <= x + 1e-9) lo = i }); return lo }
  const pos = (lib: boolean, i: number, v: number) => (lib ? `entre paliers ${at(v) + 1}–${at(v) + 2}` : `palier ${i + 1}`)
  let cAt: number | null = null
  if (ok(R.Pf)) { const pts = R.pts as { P: number; C?: number }[]; for (let j = 0; j < pts.length - 1; j++) if (pts[j + 1].P > pts[j].P && (R.Pf as number) >= pts[j].P && (R.Pf as number) <= pts[j + 1].P && ok(pts[j].C) && ok(pts[j + 1].C)) cAt = (pts[j].C as number) + (((R.Pf as number) - pts[j].P) * ((pts[j + 1].C as number) - (pts[j].C as number))) / (pts[j + 1].P - pts[j].P) }
  const cell = (id: 'i1' | 'i2' | 'pf', col: string, nm: string, lab: string, v: number, sub: string) => (
    <div className="rounded-lg border p-2.5">
      <div className="mb-1 flex items-center gap-1.5 text-xs"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: col }} /><b>{nm}</b><span className="text-muted-foreground">· {lab}</span></div>
      <div className="flex items-center gap-1.5">
        <NumInput className="h-8 border-input" value={v} decimals={3} ariaLabel={`${nm} (MPa)`}
          onCommit={(x) => x !== null && x > 0 && move(id, x, id !== 'pf')} />
        <span className="text-xs text-muted-foreground">MPa</span>
        <Button variant="outline" size="icon-sm" aria-label={`${nm} : reculer`} onClick={() => move(id, id === 'pf' ? Math.max(0.001, v - 0.01) : (R[id] as number) - 1, false)}><ChevronLeft /></Button>
        <Button variant="outline" size="icon-sm" aria-label={`${nm} : avancer`} onClick={() => move(id, id === 'pf' ? v + 0.01 : (R[id] as number) + 1, false)}><ChevronRight /></Button>
      </div>
      <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>
    </div>
  )
  return (
    <div className="space-y-2 rounded-lg bg-muted/40 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <b>Plage pseudo-élastique</b><span className="rounded bg-secondary px-1.5">{(R.nseg as number) + 1} paliers</span>
        <span>Δp <b className="num">{fx((R.p2 as number) - (R.p1 as number), 3)}</b> MPa</span><span>ΔV <b className="num">{fx((R.V2 as number) - (R.V1 as number), 0)}</b> cm³</span>
        <label className="ml-auto flex items-center gap-1.5"><Switch checked={snap} onCheckedChange={setSnap} /> Aimanter aux paliers</label>
        <Button size="xs" variant="outline" disabled={!R.manuel} onClick={() => rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null } })}><RotateCcw /> Valeurs auto</Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {cell('i1', PAL.c2, 'p1', 'Début de plage', R.p1 as number, `V1 ${fx(R.V1 as number, 0)} cm³ · ${pos(!!R.p1Libre, R.i1 as number, R.p1 as number)}`)}
        {cell('i2', PAL.c2, 'p2', 'Fin de plage', R.p2 as number, `V2 ${fx(R.V2 as number, 0)} cm³ · ${pos(!!R.p2Libre, R.i2 as number, R.p2 as number)}`)}
        {cell('pf', PAL.c5, 'pf', 'Pression de fluage', R.Pf as number, ok(cAt) ? `ΔV60/30 ${fx(cAt, 1)} cm³` : R.pfManuel ? 'imposée' : 'pfMi')}
      </div>
    </div>
  )
}

/* ---------- onglet Réglages ---------- */
function Reglages({ e, R, move }: { e: Essai; R: RawResult; move: (id: 'i1' | 'i2' | 'pf', val: number, libre: boolean) => void }) {
  const project = useProject((s) => s.project)
  const sd = project.sondages.find((s) => s.id === e.sd)
  const bornes: { id: 'i1' | 'i2'; l: string }[] = (M().bornesInfo as { id: 'i1' | 'i2'; l: string }[]) ?? [{ id: 'i1', l: 'Début de plage (p1)' }, { id: 'i2', l: 'Fin de plage (p2)' }]
  const p0c = sd ? p0Auto(project, sd, e.z) : null
  return (
    <div className="space-y-5">
      {ok(R.p2) ? (
        <div className="space-y-2">
          <div className="text-sm font-medium">Plage et pfM</div>
          {bornes.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="w-56 text-muted-foreground">{b.l}</span>
              <Button variant="outline" size="icon-sm" aria-label="reculer" onClick={() => move(b.id, (R[b.id] as number) - 1, false)}><ChevronLeft /></Button>
              <span className="num">{R[b.id === 'i1' ? 'p1Libre' : 'p2Libre'] ? `p = ${fx(R[b.id === 'i1' ? 'p1' : 'p2'] as number, 3)} MPa` : `palier ${(R[b.id] as number) + 1} / ${R.n} — p = ${fx((R.pts as { P: number }[])[R[b.id] as number].P, 2)} MPa`}</span>
              <Button variant="outline" size="icon-sm" aria-label="avancer" onClick={() => move(b.id, (R[b.id] as number) + 1, false)}><ChevronRight /></Button></div>
          ))}
          <div className="flex flex-wrap items-center gap-2 text-sm"><span className="w-56 text-muted-foreground">pfM imposée (MPa ; vide = pfMi)</span>
            <NumInput className="h-8 w-28 border-input" value={e.bornes?.pf ?? null} decimals={4} placeholder="auto" onCommit={(v) => rawActions.patch(e.id, (d) => { d.bornes.pf = v })} /></div>
          <Button size="sm" variant="outline" disabled={!R.manuel} onClick={() => rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null } })}><RotateCcw /> Recalculer automatiquement</Button>
        </div>
      ) : <p className="flex items-center gap-2 text-sm text-muted-foreground"><Info className="h-4 w-4" />Les réglages apparaissent dès que l’essai peut être dépouillé (4 paliers minimum).</p>}
      <div className="space-y-2">
        <div className="text-sm font-medium">σhs (p0) : contrainte horizontale au repos</div>
        <div className="grid max-w-xl gap-3 sm:grid-cols-2">
          <Field label="Origine"><Select value={e.p0?.mode ?? 'calc'} onValueChange={(v) => rawActions.patch(e.id, (d) => { d.p0.mode = v as 'calc' | 'saisi' })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="calc">Calculée (K0, σ’v0, nappe)</SelectItem><SelectItem value="saisi">Saisie</SelectItem></SelectContent></Select></Field>
          <Field label="p0 saisie (MPa)"><NumInput className="h-9 border-input text-left" value={e.p0?.val} decimals={4} disabled={e.p0?.mode !== 'saisi'} onCommit={(v) => rawActions.patch(e.id, (d) => { d.p0.val = v })} /></Field>
        </div>
        {e.p0?.mode !== 'saisi' && <p className="text-xs text-muted-foreground">σhs calculée = {fx(p0c, 3)} MPa (γ des couches, K0, nappe du sondage).</p>}
      </div>
      <Field label="Commentaire"><Textarea rows={3} defaultValue={e.com} key={e.com} placeholder="Motif de rejet, remarque…" onBlur={(ev) => ev.target.value !== e.com && rawActions.patch(e.id, (d) => { d.com = ev.target.value }, false)} /></Field>
    </div>
  )
}

/* ---------- onglet Sonde ---------- */
function SondeTab({ e, R }: { e: Essai; R: RawResult }) {
  const project = useProject((s) => s.project)
  const setPage = useUI((s) => s.setPage)
  const { sondes, essais } = depOf(project)
  const so = sondes.find((s) => s.id === e.sonde)
  const cl = so ? sondeCalc(project, so) : null
  const tube = CAT.pressio.champs.find((c) => c.k === 'tube')!
  return (
    <div className="space-y-4">
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <Field label="Sonde (étalonnage) de cet essai">
          <Select value={e.sonde ?? '__none'} onValueChange={(v) => { if (v === '__new') { const id = sondeActions.add(); rawActions.patch(e.id, (d) => { d.sonde = id }); setPage('sondes'); return } rawActions.patch(e.id, (d) => { d.sonde = v === '__none' ? null : v }) }}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="__none">— aucune —</SelectItem>{sondes.map((s) => <SelectItem key={s.id} value={s.id}>{s.nom}</SelectItem>)}<SelectItem value="__new">+ Nouvelle sonde…</SelectItem></SelectContent></Select></Field>
        <Field label="Gaine / tube"><Select value={String(e.par.tube)} onValueChange={(v) => rawActions.patch(e.id, (d) => { d.par.tube = v })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(tube.opts ?? {}).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></Field>
      </div>
      {!so ? <div className="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-sm">Aucune sonde rattachée : Vc est inconnu, donc EM et pLM sont impossibles. Choisissez une sonde ou créez-en une (calibrage et étalonnage de l’appareil).</div> : cl && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {([['Vc', ok(cl.Vc) ? fx(cl.Vc, 1) + ' cm³' : '—'], ['a', ok(cl.a) ? fx(cl.a) + ' cm³/MPa' : '—'], ['Vp', ok(cl.Vp) ? fx(cl.Vp, 1) + ' cm³' : '—'], ['lc', ok(cl.lc) ? fx(cl.lc, 0) + ' mm' : '—'], ['di', ok(cl.di) ? fx(cl.di, 0) + ' mm' : '—'], ['pe(Vr)', `${cl.pe.length} point(s), ${(PE_METHODES[cl.peInfo?.methode] ?? 'Linéaire').toLowerCase()}`]] as const).map(([l, v]) => <span key={l} className="rounded-md border px-2 py-0.5">{l} <b className="num">{v}</b></span>)}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setPage('sondes')}>Modifier les sondes (calibrage, étalonnage)</Button>
        {essais.filter((x) => x.sd === e.sd).length > 1 && <Button size="sm" variant="outline" onClick={async () => { if (!(await confirm('Copier les réglages d’essai (hors profondeur) et la sonde vers les autres pressiomètres du sondage ?', '', { action: 'Copier' }))) return; essais.filter((x) => x.sd === e.sd && x.id !== e.id && x.key === e.key).forEach((x) => rawActions.patch(x.id, (d) => { d.par = JSON.parse(JSON.stringify(e.par)); d.calib = JSON.parse(JSON.stringify(e.calib)); d.sonde = e.sonde })); toast.success('Réglages et sonde appliqués') }}>Copier sonde et réglages aux autres essais du sondage</Button>}
      </div>
      <span className="hidden">{String(R.Vc)}</span>
    </div>
  )
}

/* ---------- onglet Calculs ---------- */
function Calculs({ e, R }: { e: Essai; R: RawResult }) {
  const C = CAT.pressio
  const pl = R.pl as { retenue?: string; methods?: Record<string, any> } | undefined
  const m = pl?.methods
  return (
    <div className="space-y-4">
      {R.emFormule ? <p className="text-sm text-muted-foreground">EM : {String(R.emFormule)}</p> : null}
      <div>
        <div className="mb-1.5 text-sm font-medium">Extrapolation de pLM</div>
        {m ? (
          <div className="overflow-hidden rounded-lg border"><Table>
            <TableHeader><TableRow><TableHead>Méthode</TableHead><TableHead>Paramètres</TableHead><TableHead className="text-right">Erreur moy. (cm³)</TableHead><TableHead className="text-right">pLM (MPa)</TableHead></TableRow></TableHeader>
            <TableBody>
              {m.inv && <TableRow><TableCell>Courbe inverse 1/V{pl?.retenue === 'inv' ? ' ✔' : ''}</TableCell><TableCell className="num text-xs">A = {m.inv.A.toExponential(3)} ; B = {m.inv.B.toExponential(3)}</TableCell><TableCell className="num text-right">{fx(m.inv.err, 1)}</TableCell><TableCell className="num text-right">{ok(m.inv.pl) ? fx(m.inv.pl) : '–'}</TableCell></TableRow>}
              {m.dh && <TableRow><TableCell>Double hyperbole{pl?.retenue === 'dh' ? ' ✔' : ''}</TableCell><TableCell className="num text-xs">A1 = {fx(m.dh.c[0], 1)} ; A2 = {fx(m.dh.c[1], 1)} ; A3 = {fx(m.dh.c[2], 1)} ; A4 = {fx(m.dh.c[3], 1)} ; A5 = {fx(m.dh.A5)} ; A6 = {fx(m.dh.A6)}</TableCell><TableCell className="num text-right">{fx(m.dh.err, 1)}</TableCell><TableCell className="num text-right">{ok(m.dh.pl) ? fx(m.dh.pl) : '–'}</TableCell></TableRow>}
            </TableBody></Table></div>
        ) : <p className="text-sm text-muted-foreground">Pas d’extrapolation de pLM pour cet essai (pression limite atteinte ou courbe trop courte).</p>}
      </div>
      <div><div className="mb-1 text-sm font-medium">Points à vérifier</div><p className="mb-1 text-xs text-muted-foreground">{C.norme}</p><ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{C.verifier.map((v, i) => <li key={i}>{v}</li>)}</ul></div>
      <span className="hidden">{e.id}</span>
    </div>
  )
}

/* ---------- profil pressiométrique du sondage ---------- */
export function ProfilCard({ e, sdId, kind = 'pressio' }: { e: Essai; sdId: string; kind?: 'pressio' | 'spt' }) {
  const project = useProject((s) => s.project)
  const setPage = useUI((s) => s.setPage)
  const sd = project.sondages.find((s) => s.id === sdId)
  const spt = kind === 'spt'
  const L = depOf(project).essais.filter((x) => x.sd === sdId && x.key === kind).map((x) => { const R = computeEssai(project, x); if (spt && ok(R.out.N)) { const n60 = engine.n60Of(x, R.out.N); R.out = { ...R.out, N60: ok(n60) ? n60 : R.out.N } } return { e: x, R } }).filter((o) => (spt ? ok(o.R.out.N) : ok(o.R.out.EM) || ok(o.R.out.Pl)))
  const K1 = spt ? 'N' : 'EM', K2 = spt ? 'N60' : 'Pl', F2 = spt ? 1 : 10
  if (!sd || !L.length) return null
  const W = 330, H = 340, ml = 34, mr = 12, mt = 26, mb = 24
  const zs = L.map((o) => o.e.z)
  const z0 = Math.max(0, Math.floor(Math.min(...zs) - 1)), z1 = Math.ceil(Math.max(Math.max(...zs) + 1, ...sd.strata.map((q) => q.base)))
  const vm = Math.max(1, ...L.map((o) => Math.max((o.R.out[K1] as number) || 0, ((o.R.out[K2] as number) || 0) * F2)))
  const xm = (() => { const m = vm * 1.05, p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p })()
  const X = (v: number) => ml + (v / xm) * (W - ml - mr), Y = (z: number) => mt + ((z - z0) / (z1 - z0)) * (H - mt - mb)
  const line = (key: string, f: number, col: string, dash?: string) => {
    const P = L.filter((o) => ok(o.R.out[key])).map((o) => ({ x: X((o.R.out[key] as number) * f), y: Y(o.e.z), o })).sort((a, b) => a.y - b.y)
    return (
      <g key={key}>
        {P.length > 1 && <polyline fill="none" stroke={col} strokeWidth={1.8} strokeDasharray={dash} points={P.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')} />}
        {P.map((q) => { const cur = q.o.e.id === e.id; return <g key={q.o.e.id} style={{ cursor: cur ? 'default' : 'pointer' }} onClick={() => !cur && useUI.getState().set({ rawSel: q.o.e.id })}><title>{`${fmtNum(q.o.e.z)} m${cur ? ' (essai affiché)' : ' · ouvrir cet essai'}`}</title><circle cx={q.x} cy={q.y} r={11} fill="transparent" /><circle cx={q.x} cy={q.y} r={cur ? 5.5 : 4} fill={cur ? '#fff' : col} stroke={col} strokeWidth={cur ? 2.2 : 0} /></g> })}
      </g>
    )
  }
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-1"><CardTitle className="text-sm">Profil {sd.name}</CardTitle><button className="text-xs text-primary hover:underline" onClick={() => setPage('coupe')}>Ouvrir la coupe</button></CardHeader>
      <CardContent>
        <p className="mb-1 text-xs text-muted-foreground">{spt ? 'N et N60 selon la profondeur' : <>E<sub>M</sub> et p<sub>LM</sub> (×10) selon la profondeur</>} · cliquez un point pour ouvrir l’essai</p>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Profil pressiométrique du sondage" style={{ fontSize: 10.5 }}>
          {sd.strata.map((s) => { if (s.base <= z0 || s.top >= z1) return null; const l = project.layers.find((x) => x.id === s.layerId); const ya = Y(Math.max(s.top, z0)), yb = Y(Math.min(s.base, z1)); return <g key={s.id}><rect x={ml} y={ya} width={W - ml - mr} height={yb - ya} fill={l?.color ?? '#ddd'} opacity={0.2} />{yb - ya > 16 && <text x={ml + 5} y={ya + 12} fill="hsl(var(--muted-foreground))">{l?.name}</text>}</g> })}
          {Array.from({ length: Math.floor((z1 - Math.ceil(z0 / 2) * 2) / 2) + 1 }, (_, i) => Math.ceil(z0 / 2) * 2 + i * 2).map((z) => <g key={z}><line x1={ml} x2={W - mr} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" /><text x={ml - 4} y={Y(z) + 3.5} textAnchor="end" fill="hsl(var(--muted-foreground))">{z}</text></g>)}
          {[0, 0.5, 1].map((t) => <g key={t}><line x1={X(t * xm)} x2={X(t * xm)} y1={mt} y2={H - mb} stroke="hsl(var(--border))" /><text x={X(t * xm)} y={H - mb + 13} textAnchor="middle" fill="hsl(var(--muted-foreground))">{fmtNum(t * xm, 0)}</text></g>)}
          {ok(sd.nappe) && sd.nappe >= z0 && sd.nappe <= z1 && <line x1={ml} x2={W - mr} y1={Y(sd.nappe)} y2={Y(sd.nappe)} stroke={PAL.c3} strokeDasharray="6 4" />}
          {line(K1, 1, '#D96B27')}{line(K2, F2, '#2563eb', '2 3')}
        </svg>
        <div className="flex gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: '#D96B27' }} />{spt ? 'N (coups)' : 'EM (MPa)'}</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: '#2563eb' }} />{spt ? 'N60 (coups)' : 'pLM × 10 (MPa)'}</span></div>
      </CardContent>
    </Card>
  )
}

/* ---------- notes d'interprétation (ajoutées au commentaire) ---------- */
function Notes({ e }: { e: Essai }) {
  const [txt, setTxt] = React.useState('')
  const L = String(e.com || '').split('\n').map((x) => x.trim()).filter(Boolean)
  const add = () => { if (!txt.trim()) return; rawActions.patch(e.id, (d) => { d.com = (d.com ? d.com.replace(/\s+$/, '') + '\n' : '') + txt.trim() }, false); setTxt('') }
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">Notes d’interprétation</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {L.length > 2 && <p className="text-xs text-muted-foreground">{L.length - 2} note(s) plus ancienne(s) dans le champ Commentaire</p>}
        {L.length ? L.slice(-2).map((t, i) => <div key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm">{t}</div>) : <p className="text-xs text-muted-foreground">Aucune note pour cet essai.</p>}
        <div className="flex gap-2"><Input className="h-9" placeholder="Ajouter une note…" aria-label="Ajouter une note" value={txt} onChange={(ev) => setTxt(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && add()} /><Button size="icon" aria-label="Ajouter la note" onClick={add}><Send /></Button></div>
      </CardContent>
    </Card>
  )
}
