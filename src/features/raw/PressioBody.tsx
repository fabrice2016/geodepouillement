import { pfNet, plNet } from '@/core/raw/net'
import * as React from 'react'
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Info, Lock, RotateCcw, Send, Sparkles } from 'lucide-react'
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Field, NumInput } from '@/components/common'
import { CAT, PE_METHODES, computeEssai, depOf, engine, sondeCalc, type Essai, type RawResult } from '@/core/raw/api'
import { ok, p0Auto } from '@/core/geocore'
import { download } from '@/lib/io'
import { rawActions, sondeActions } from '@/store/raw'
import { actions, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn, fmtNum } from '@/lib/utils'
import { ChampInput, Releves, condOk } from './RawPage'
import { PAL, SpecChart, type Handle, type Spec } from './SpecChart'
import { applyBorne, qcItems } from './pressio'
import { confirm } from '@/components/confirm'
import { SEUIL_DEF, seuilCls, seuilGet } from './seuils'
import { SeuilsDialog } from './SeuilsDialog'
import { useInk } from '@/lib/ink'
import { useProjetAffiche } from '@/lib/useAffiche'

const M = () => engine.METHODES.pressio
const fx = (v: number | null | undefined, d = 2) => (ok(v) ? (v as number).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—')

/** Dépouillement d'un essai pressiométrique : résultats, courbes à poignées p1/p2/pf, plage, sonde, calculs, contrôles, profil, notes */
export function PressioBody({ e, R }: { e: Essai; R: RawResult }) {
  const project = useProject((s) => s.project)
  const [view, setView] = React.useState<'corr' | 'brute' | 'inv'>('corr')
  const snap = useUI((s) => s.pressioSnap)
  const setSnap = (v: boolean) => useUI.getState().set({ pressioSnap: v })
  const [tab, setTab] = React.useState('courbes')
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
  const plMeth = pl?.retenue ? ({ inv: 'Méthode 1/V', dh: 'Double hyperbole' } as Record<string, string>)[pl.retenue] : pl?.mode === 'directe' ? 'Lecture directe sur la courbe' : pl?.mode === 'dernier palier' ? `${(R as { plNote?: string }).plNote ?? 'pLM > dernier palier'} (VL non atteint)` : ''
  const qc = qcItems(e, R, sonde)
  const nOk = qc.filter((q) => q.ok).length

  const qcFix = () => {
    const fixed: string[] = [], left: string[] = []
    const needSonde = qc.some((x) => !x.ok && /Étalonnage sonde/.test(x.t))
    if (needSonde) {
      const c = sondes.map((s) => ({ s, o: sondeCalc(project, s) })).filter((q) => ok(q.o.Vc) && q.o.Vc > 0).sort((a, b) => (b.s.cal?.rows?.length ?? 0) - (a.s.cal?.rows?.length ?? 0))
      if (c.length) { rawActions.patch(e.id, (d) => { d.sonde = c[0].s.id }); fixed.push(`sonde « ${c[0].s.nom} » rattachée`) } else left.push('aucune sonde avec étalonnage valide : complétez la page Sondes')
    }
    if (qc.some((x) => !x.ok && /Plage pseudo/.test(x.t)) && R.manuel) { rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null, extrap: d.bornes?.extrap } }); fixed.push('plage remise en automatique') }
    qc.filter((x) => !x.ok && !/Étalonnage sonde|Plage pseudo/.test(x.t)).forEach((x) => left.push(x.t))
    toast(fixed.length ? `Corrigé : ${fixed.join(', ')}.` : 'Rien à corriger automatiquement.', { description: left.length ? `À vérifier : ${left.join(' ; ')}.` : undefined })
  }

  const kpis = [
    { k: 'EM', l: <>E<sub>M</sub> · Module</>, v: out.EM, d: 2, s: ok(R.p2) ? `Plage p1 → p2 · ${(R.nseg as number) + 1} paliers` : '', lock: !!R.manuel, c: '#D96B27' },
    { k: 'Pl', l: <>p<sub>LM</sub> · Pression limite</>, v: out.Pl, d: 2, s: plMeth ?? '', net: plNet(out), nl: <>p*<sub>LM</sub></>, tag: pl?.mode === 'extrapolée' ? 'extrapolée' : pl?.mode === 'dernier palier' ? 'dernier palier' : '', c: '#d9731f' },
    { k: 'Pf', l: <>p<sub>fM</sub> · Pression de fluage</>, v: out.Pf, d: 2, s: R.pfManuel ? 'Imposée' : 'Intersection droites de fluage', net: pfNet(out), nl: <>p*<sub>fM</sub></>, c: '#1E6091' },
    { k: 'rat', l: <>E<sub>M</sub> / p*<sub>LM</sub></>, v: ok(out.EM) && (plNet(out) ?? 0) > 0 ? out.EM / (plNet(out) as number) : NaN, d: 1, pre: pl?.mode === 'extrapolée' || pl?.mode === 'dernier palier' ? '< ' : '', s: 'Rapport EM / p*LM (pLM minorée : rapport majoré). Guide : 8 à 15 pour un sol en place non remanié.', c: '#5b6b7b' },
    { k: 'p0', l: <>σ<sub>hs</sub> (p0) · Contrainte</>, v: out.p0, d: 3, s: e.p0?.mode === 'saisi' ? 'Saisie' : 'Calculée (K0, σ′v0, nappe)', c: '#8a948f' },
  ]

  const extra: [string, string][] = [
    ...(plNet(out) !== null ? [['pLM*', fx(plNet(out) as number) + ' MPa'] as [string, string]] : []),
    ...(ok(out.EM) && ok(out.Pl) ? [['EM/pLM', fx(out.EM / out.Pl, 1)] as [string, string]] : []),
    ...(ok(out.EM) && (plNet(out) ?? 0) > 0 ? [['EM/pLM*', fx(out.EM / (plNet(out) as number), 1)] as [string, string]] : []),
    ...(ok(R.p2) ? [['p1', `${fx(R.p1 as number)} MPa · V1 ${fx(R.V1 as number, 0)} cm³`], ['p2', `${fx(R.p2 as number)} MPa · V2 ${fx(R.V2 as number, 0)} cm³`]] as [string, string][] : []),
    ...(ok(R.VL) ? [['VL', fx(R.VL as number, 0) + ' cm³'] as [string, string]] : []),
    ...(ok(R.pfMi) ? [['pfMi', fx(R.pfMi as number) + ' MPa'] as [string, string]] : []),
  ]

  return (
    <Tabs value={tab} onValueChange={setTab} className="space-y-3">
      <TabsList className="h-auto flex-wrap justify-start">
        <TabsTrigger value="courbes">Courbes</TabsTrigger>
        <TabsTrigger value="releves">Relevés ({e.brut.length})</TabsTrigger>
        <TabsTrigger value="reglages">Réglages</TabsTrigger>
        <TabsTrigger value="sonde">Sonde</TabsTrigger>
        <TabsTrigger value="controles">Contrôles{nOk !== qc.length || R.flags.length ? <span className="ml-1.5 rounded bg-warning/15 px-1.5 text-[11px] font-medium text-warning">{qc.length - nOk + R.flags.length}</span> : null}</TabsTrigger>
        <TabsTrigger value="profil">Profil {sd?.name ?? ''}</TabsTrigger>
        <TabsTrigger value="calculs">Calculs</TabsTrigger>
        <TabsTrigger value="notes">Notes</TabsTrigger>
      </TabsList>
      <TabsContent value="courbes" className="mt-0 space-y-3">
        {/* résultats : l'essentiel */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {kpis.map((k) => { const net1 = (k.k === 'Pl' || k.k === 'Pf') && ok(k.net); return (   /* tuiles pLM et pfM : la pression nette (p*LM, p*fM) en valeur principale, la pression brute en rappel */
            <div key={k.k} className={cn('rounded-xl border bg-card px-3.5 py-2', !ok(k.v) && 'opacity-50')} title={k.s}>
              <div className="flex items-center justify-between text-xs text-muted-foreground"><span className="truncate">{net1 ? (k.k === 'Pl' ? <>p*<sub>LM</sub> · Limite nette</> : <>p*<sub>fM</sub> · Fluage net</>) : k.l}</span>{k.lock && <Lock className="h-3 w-3 shrink-0" aria-label="Réglage manuel" />}
                {k.k === 'Pl' && R.extrapDispo ? <label className="flex shrink-0 cursor-pointer items-center gap-1.5" title={`Retenir la valeur extrapolée${(R.plExtrap as { pl?: number | null } | undefined)?.pl != null ? ` (${fx((R.plExtrap as { pl: number }).pl)} MPa)` : ''} · ISO 22476-4, D.4.3.1 : permise car au moins 2 paliers suivent pfM. Sinon pLM > dernier palier.`}>extrap.<Switch className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3" checked={e.bornes?.extrap === true} onCheckedChange={(v) => rawActions.patch(e.id, (d) => { d.bornes = { ...d.bornes, extrap: v } })} /></label> : null}</div>
              <div className="flex flex-wrap items-baseline gap-x-1.5"><b className="num text-xl font-semibold">{k.pre}{net1 ? fx(k.net, 2) : fx(k.v, k.d)}</b>{k.k !== 'rat' && <span className="text-xs text-muted-foreground">MPa</span>}{k.tag && <span className="text-[11px] font-medium text-warning">{k.tag}</span>}{k.nl && <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">{net1 ? (k.k === 'Pl' ? <>p<sub>LM</sub></> : <>p<sub>fM</sub></>) : k.nl} = <span className="num text-foreground">{net1 ? fx(k.v, 2) : fx(k.net, 2)}</span></span>}</div>
            </div>
          ) })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <button onClick={() => setTab('controles')} className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5', nOk === qc.length && !R.flags.length ? 'text-success' : 'border-warning/40 bg-warning/5 text-warning')}>{nOk === qc.length && !R.flags.length ? <><Check className="h-3 w-3" /> Contrôles {nOk}/{qc.length} OK</> : <><AlertTriangle className="h-3 w-3" /> {qc.length - nOk + R.flags.length} point(s) à vérifier →</>}</button>
          <span className={cn(R.manuel && 'font-medium text-warning')}>{R.manuel ? 'Réglage manuel' : 'Calcul automatique'}</span>
          {plMeth && <><span>·</span><span>{pl?.mode === 'dernier palier' ? plMeth : `pLM : ${plMeth.toLowerCase()}`}</span></>}
          <Collapsible><CollapsibleTrigger className="inline-flex items-center gap-1 underline-offset-2 hover:underline [&[data-state=open]>svg]:rotate-180"><ChevronDown className="h-3 w-3 transition-transform" />Détails</CollapsibleTrigger>
            <CollapsibleContent className="absolute z-10 mt-2 grid data-[state=closed]:hidden max-w-md grid-cols-2 gap-x-6 gap-y-1 rounded-lg border bg-popover p-3 text-xs shadow-md">{extra.map(([l, v]) => <div key={l} className="flex justify-between gap-3"><span>{l}</span><b className="num text-foreground">{v}</b></div>)}</CollapsibleContent></Collapsible>
        </div>

        {/* courbes */}
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
            <CardTitle className="text-sm">Courbes pressiométriques et de fluage</CardTitle>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {view === 'corr' && ok(R.p2) && <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground" title="Les repères p1, p2 et pf se calent sur le point de mesure le plus proche pendant le glissement. Réglage commun à tous les essais pressiométriques."><Switch className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3" checked={snap} onCheckedChange={setSnap} />Aimanter</label>}
              {view === 'corr' && <label className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', R.extrapDispo ? 'cursor-pointer' : 'opacity-50')} title={R.extrapDispo ? `Retenir la valeur extrapolée${(R.plExtrap as { pl?: number | null } | undefined)?.pl != null ? ` (${fx((R.plExtrap as { pl: number }).pl)} MPa)` : ''} · ISO 22476-4, D.4.3.1. Sinon pLM > dernier palier.` : 'Extrapolation non permise (D.4.3.1 : au moins 2 paliers après pfM) ou pression limite atteinte.'}><Switch disabled={!R.extrapDispo} className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3" checked={R.extrapDispo === true && e.bornes?.extrap === true} onCheckedChange={(v) => rawActions.patch(e.id, (d) => { d.bornes = { ...d.bornes, extrap: v } })} />Extrapoler</label>}
              <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as typeof view)} aria-label="Type de courbe"><ToggleGroupItem value="corr">Corrigée</ToggleGroupItem><ToggleGroupItem value="brute">Brute</ToggleGroupItem><ToggleGroupItem value="inv">1/V</ToggleGroupItem></ToggleGroup>
              <Button variant="ghost" size="icon-sm" aria-label="Télécharger le graphique (SVG)" title="Télécharger le graphique (SVG)" onClick={() => { const sv = svgRef.current; if (!sv) return; const src = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(sv).replace('<svg ', '<svg font-family="Arial, sans-serif" ').replace(/hsl\(var\(--[a-z-]+\)\)/g, '#999'); download(src, `courbe_${fx(e.z, 2).replace(',', '_')}m.svg`, 'image/svg+xml') }}><Download /></Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {spec ? <SpecChart key={e.id + view} spec={spec} width={760} onHandle={onHandle} svgRef={svgRef} /> : <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground"><p>Pas encore de courbe : saisissez au moins 4 paliers de pression et de volume.</p><Button variant="outline" size="sm" onClick={() => setTab('releves')}>Saisir les relevés</Button></div>}
            {view === 'corr' && ok(R.p2) && <p className="text-xs text-muted-foreground">Glissez les repères p1, p2 et pf sur la courbe pour ajuster la plage pseudo-élastique (valeurs exactes : onglet Réglages).</p>}
          </CardContent>
        </Card>

      </TabsContent>
      <TabsContent value="releves" className="mt-0"><Card><CardContent className="space-y-5 p-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{C.champs.filter((c) => condOk(e, c.si)).map((c) => <ChampInput key={c.k} e={e} c={c} scope="par" />)}</div>
        <Releves e={e} />
      </CardContent></Card></TabsContent>
      <TabsContent value="reglages" className="mt-0"><Card><CardContent className="space-y-4 p-4">{ok(R.p2) && <RangePanel e={e} R={R} snap={snap} setSnap={setSnap} move={move} />}<Reglages e={e} R={R} move={move} /></CardContent></Card></TabsContent>
      <TabsContent value="sonde" className="mt-0"><Card><CardContent className="p-4"><SondeTab e={e} R={R} /></CardContent></Card></TabsContent>
      <TabsContent value="calculs" className="mt-0"><Card><CardContent className="p-4"><Calculs e={e} R={R} /></CardContent></Card></TabsContent>
      <TabsContent value="controles" className="mt-0"><Card><CardContent className="p-4">
        <div className="space-y-2">
          {qc.map((q, i) => <div key={i} className="flex items-start gap-2 text-sm">{q.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}<div><div>{q.t}</div>{q.s && <div className="text-xs text-muted-foreground">{q.s}</div>}</div></div>)}
          {R.flags.map((f, i) => <div key={'f' + i} className="flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /><div>{f.t}{/^Vc inconnu/.test(f.t) && <button className="ml-1 text-primary underline" onClick={() => setTab('sonde')}>Ouvrir l’onglet Sonde</button>}</div></div>)}
          {nOk !== qc.length && <Button size="xs" variant="outline" onClick={qcFix}><Sparkles /> Corriger automatiquement</Button>}
        </div>
      </CardContent></Card></TabsContent>
      <TabsContent value="profil" className="mt-0 max-w-3xl"><ProfilCard e={e} sdId={e.sd} /></TabsContent>
      <TabsContent value="notes" className="mt-0 max-w-3xl"><Notes e={e} /></TabsContent>
      <span className="hidden">{essais.length}{n}</span>
    </Tabs>
  )
}

/* ---------- plage pseudo-élastique : p1, p2, pf ---------- */
function RangePanel({ e, R, snap, setSnap, move }: { e: Essai; R: RawResult; snap: boolean; setSnap: (v: boolean) => void; move: (id: 'i1' | 'i2' | 'pf', val: number, libre: boolean) => void }) {
  const field = (id: 'i1' | 'i2' | 'pf', col: string, nm: string, v: number) => (
    <label className="flex items-center gap-2 text-sm">
      <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: col }} /><b className="font-medium">{nm}</b>
      <NumInput className="h-8 w-24 border-input" value={v} decimals={3} ariaLabel={`${nm} (MPa)`} onCommit={(x) => x !== null && x > 0 && move(id, x, id !== 'pf')} />
      <span className="text-xs text-muted-foreground">MPa</span>
    </label>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg bg-muted/40 px-3 py-2">
      {field('i1', PAL.c2, 'p1', R.p1 as number)}
      {field('i2', PAL.c2, 'p2', R.p2 as number)}
      {field('pf', PAL.c5, 'pf', R.Pf as number)}
      <span className="text-xs text-muted-foreground">{(R.nseg as number) + 1} paliers · Δp {fx((R.p2 as number) - (R.p1 as number), 2)} MPa · ΔV {fx((R.V2 as number) - (R.V1 as number), 0)} cm³</span>
      <span className="ml-auto flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={snap} onCheckedChange={setSnap} /> Aimanter aux paliers</label>
        {R.manuel ? <Button size="xs" variant="outline" onClick={() => rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null, extrap: d.bornes?.extrap } })}><RotateCcw /> Valeurs auto</Button> : null}
      </span>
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
          <Button size="sm" variant="outline" disabled={!R.manuel} onClick={() => rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null, extrap: d.bornes?.extrap } })}><RotateCcw /> Recalculer automatiquement</Button>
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
  const px = R.plExtrap as { retenue?: string | null; methods?: Record<string, any>; pl?: number | null } | undefined
  const pl = (R.pl as { retenue?: string; methods?: Record<string, any> } | undefined)?.methods ? (R.pl as { retenue?: string; methods?: Record<string, any> }) : px
  const m = pl?.methods
  const dispo = !!R.extrapDispo, choisie = e.bornes?.extrap === true
  return (
    <div className="space-y-4">
      {R.emFormule ? <p className="text-sm text-muted-foreground">EM : {String(R.emFormule)}</p> : null}
      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2"><span className="text-sm font-medium">Extrapolation de pLM</span>
          {dispo ? <span className="text-xs text-muted-foreground">{choisie ? 'Valeur extrapolée retenue' : 'Non retenue'} (interrupteur « extrapoler » sur la tuile pLM, onglet Courbes)</span> : null}
        </div>
        {m ? (
          <div className="overflow-hidden rounded-lg border"><Table>
            <TableHeader><TableRow><TableHead>Méthode</TableHead><TableHead>Paramètres</TableHead><TableHead className="text-right">Erreur moy. (cm³)</TableHead><TableHead className="text-right">pLM (MPa)</TableHead></TableRow></TableHeader>
            <TableBody>
              {m.inv && <TableRow><TableCell>Courbe inverse 1/V{pl?.retenue === 'inv' ? ' ✔' : ''}</TableCell><TableCell className="num text-xs">A = {m.inv.A.toExponential(3)} ; B = {m.inv.B.toExponential(3)}</TableCell><TableCell className="num text-right">{fx(m.inv.err, 1)}</TableCell><TableCell className="num text-right">{ok(m.inv.pl) ? fx(m.inv.pl) : '–'}</TableCell></TableRow>}
              {m.dh && <TableRow><TableCell>Double hyperbole{pl?.retenue === 'dh' ? ' ✔' : ''}</TableCell><TableCell className="num text-xs">A1 = {fx(m.dh.c[0], 1)} ; A2 = {fx(m.dh.c[1], 1)} ; A3 = {fx(m.dh.c[2], 1)} ; A4 = {fx(m.dh.c[3], 1)} ; A5 = {fx(m.dh.A5)} ; A6 = {fx(m.dh.A6)}</TableCell><TableCell className="num text-right">{fx(m.dh.err, 1)}</TableCell><TableCell className="num text-right">{ok(m.dh.pl) ? fx(m.dh.pl) : '–'}</TableCell></TableRow>}
            </TableBody></Table></div>
        ) : <p className="text-sm text-muted-foreground">Extrapolation non permise (ISO 22476-4, D.4.3.1 : au moins 2 paliers après pfM) ou pression limite atteinte (V ≥ VL). Sinon pLM &gt; dernier palier.</p>}
      </div>
      <div><div className="mb-1 text-sm font-medium">Points à vérifier</div><p className="mb-1 text-xs text-muted-foreground">{C.norme}</p><ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{C.verifier.map((v, i) => <li key={i}>{v}</li>)}</ul></div>
      <span className="hidden">{e.id}</span>
    </div>
  )
}

/** Libellé de classe dans une bande de 94 px : police réduite (plancher 6,5 px), puis compression si ça déborde encore */
const bandFit = (t: string) => { const fs = Math.max(6.5, Math.min(10, 90 / (Math.max(1, t.length) * 0.62))); return { fontSize: fs, ...(t.length * 0.62 * fs > 90 ? { textLength: 90, lengthAdjust: 'spacingAndGlyphs' as const } : {}) } }

/* ---------- profil pressiométrique du sondage ---------- */
export function ProfilCard({ e, sdId, kind = 'pressio', bare }: { e: Essai; sdId: string; kind?: 'pressio' | 'spt' | 'hyd'; bare?: boolean }) {
  const project = useProjetAffiche(useProject((s) => s.project)) // couleurs : formation en mode Stratigraphie
  const setPage = useUI((s) => s.setPage)
  const { line: ln } = useInk()
  const sd = project.sondages.find((s) => s.id === sdId)
  const spt = kind === 'spt', hyd = kind === 'hyd'
  const seuils = useUI((st) => st.seuils)
  const etiq = useUI((st) => st.profEtiq ?? false)
  const [seuilOpen, setSeuilOpen] = React.useState(false)
  const [dragB, setDragB] = React.useState<string | null>(null)
  const prof = React.useRef<SVGSVGElement | null>(null)
  const key = hyd ? 'w' : kind
  const L = depOf(project).essais.filter((x) => x.sd === sdId && x.key === key).map((x) => { const R = computeEssai(project, x); if (spt && ok(R.out.N)) { const n60 = engine.n60Of(x, R.out.N); R.out = { ...R.out, N60: ok(n60) ? n60 : R.out.N } } return { e: x, R } }).filter((o) => (spt ? ok(o.R.out.N) : hyd ? ok(o.R.out.w) : ok(o.R.out.EM) || ok(o.R.out.Pl)))
  // profil hydrique : limites d'Atterberg du même sondage (wL, wP) pour situer la teneur en eau naturelle
  const AT = hyd ? depOf(project).essais.filter((x) => x.sd === sdId && x.key === 'atterberg' && x.statut !== 'ecarte').map((x) => ({ e: x, R: computeEssai(project, x) })).filter((o) => ok(o.R.out.wL) || ok(o.R.out.wP)) : []
  const K1 = spt ? 'N' : hyd ? 'w' : 'EM', K2 = spt ? 'N60' : hyd ? '' : 'Pl', F2 = spt ? 1 : 10
  if (!sd || !L.length) return null
  const W = spt ? 330 : hyd ? 360 : 430, H = 420, ml = 34, mr = spt || hyd ? 12 : 104, mt = 26, mb = 24
  const zs = L.concat(AT).map((o) => o.e.z)
  const z0 = Math.max(0, Math.floor(Math.min(...zs) - 1)), z1 = Math.ceil(Math.max(Math.max(...zs) + 1, ...sd.strata.map((q) => q.base)))
  const vm = Math.max(1, ...L.map((o) => Math.max((o.R.out[K1] as number) || 0, ((o.R.out[K2] as number) || 0) * F2)), ...AT.map((o) => Math.max((o.R.out.wL as number) || 0, (o.R.out.wP as number) || 0)))
  const xm = (() => { const m = vm * 1.05, p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p })()
  const X = (v: number) => ml + (v / xm) * (W - ml - mr), Y = (z: number) => mt + ((z - z0) / (z1 - z0)) * (H - mt - mb)
  /* étiquette de valeur : côté extérieur par rapport à l'autre courbe du même essai, sans déborder du cadre ni sur les bandes de classes */
  const DEC: Record<string, number> = { EM: 1, Pl: 2, N: 0, N60: 0, w: 1, wL: 0, wP: 0 }
  const lab = (key: string, v: number, x: number, y: number, col: string, ox?: number) => {
    const t = fmtNum(v, DEC[key] ?? 1), w = t.length * 5.6 + 2
    let right = ox === undefined ? true : x >= ox, flip = false
    if (right && x + 7 + w > W - mr) { right = false; flip = true }
    if (!right && x - 7 - w < ml) { right = true; flip = true }
    // côté imposé par le cadre : l'étiquette passe sous le point pour ne pas chevaucher celle de l'autre courbe
    return <text x={right ? x + 7 : x - 7} y={flip && ox !== undefined ? y + 13 : y - 5} textAnchor={right ? 'start' : 'end'} fontSize={9.5} fontWeight={600} fill={col} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: 'none' }}>{t}</text>
  }
  const line = (key: string, f: number, col: string, dash?: string, src = L, other?: [string, number]) => {
    const P = src.filter((o) => ok(o.R.out[key])).map((o) => ({ x: X((o.R.out[key] as number) * f), y: Y(o.e.z), o })).sort((a, b) => a.y - b.y)
    return (
      <g key={key}>
        {P.length > 1 && <polyline fill="none" stroke={col} strokeWidth={1.8} strokeDasharray={dash} points={P.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')} />}
        {P.map((q) => { const cur = q.o.e.id === e.id; return <g key={q.o.e.id} style={{ cursor: cur ? 'default' : 'pointer' }} onClick={() => !cur && useUI.getState().set({ rawSel: q.o.e.id })}><title>{`${fmtNum(q.o.e.z)} m${cur ? ' (essai affiché)' : ' · ouvrir cet essai'}`}</title><circle cx={q.x} cy={q.y} r={11} fill="transparent" /><circle cx={q.x} cy={q.y} r={cur ? 5.5 : 4} fill={cur ? 'hsl(var(--card))' : col} stroke={col} strokeWidth={cur ? 2.2 : 0} /></g> })}
        {etiq && P.map((q) => { const ov = other && q.o.R.out[other[0]]; return <g key={'t' + q.o.e.id}>{lab(key, q.o.R.out[key] as number, q.x, q.y, col, ok(ov) ? X((ov as number) * other![1]) : undefined)}</g> })}
      </g>
    )
  }
  const Wrap = bare ? ({ children }: { children: React.ReactNode }) => <div>{children}</div> : ({ children }: { children: React.ReactNode }) => <Card><CardHeader className="flex-row items-center justify-between space-y-0 pb-1"><CardTitle className="text-sm">Profil {sd.name}</CardTitle><button className="text-xs text-primary hover:underline" onClick={() => setPage('coupe')}>Ouvrir la coupe</button></CardHeader><CardContent>{children}</CardContent></Card>
  return (
    <Wrap>
      <div>
        <p className="mb-1 text-xs text-muted-foreground">{hyd ? 'Teneur en eau naturelle et limites d’Atterberg (wL, wP) selon la profondeur' : spt ? 'N et N60 selon la profondeur' : <>E<sub>M</sub> et p<sub>LM</sub> (×10) selon la profondeur</>} · cliquez un point pour ouvrir l’essai, glissez une limite pointillée pour la déplacer
          <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 align-middle font-medium text-foreground" title="Écrire la valeur de chaque essai à côté de son point (réglage commun à tous les profils)"><Switch className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3" checked={etiq} onCheckedChange={(v) => useUI.getState().set({ profEtiq: v })} />Étiquettes</label></p>
        <svg ref={prof} viewBox={`0 0 ${W} ${H}`} className={cn('h-auto w-full select-none', bare ? '' : spt ? 'max-w-[420px]' : 'max-w-[560px]')} role="img" aria-label="Profil pressiométrique du sondage" style={{ fontSize: 10.5 }}>
          {sd.strata.map((s) => { if (s.base <= z0 || s.top >= z1) return null; const l = project.layers.find((x) => x.id === s.layerId); const ya = Y(Math.max(s.top, z0)), yb = Y(Math.min(s.base, z1)); return <g key={s.id}><rect x={ml} y={ya} width={W - ml - mr} height={yb - ya} fill={l?.color ?? '#ddd'} opacity={0.2} />{yb - ya > 16 && <text x={ml + 5} y={ya + 12} fill="hsl(var(--muted-foreground))">{l?.name}</text>}</g> })}
          {(() => {
            // graduations denses : repère majeur tous les 1 m (≤ 20 m), 2 m (≤ 40 m) ou 5 m, trait mineur à mi-pas
            const maj = z1 - z0 <= 20 ? 1 : z1 - z0 <= 40 ? 2 : 5, mn = maj / 2, N = Math.floor((z1 - z0) / mn + 1e-9)
            return Array.from({ length: N + 1 }, (_, i) => z0 + i * mn).map((z) => { const M = Math.abs(z / maj - Math.round(z / maj)) < 1e-9; return <g key={z}><line x1={M ? ml - 3 : ml - 1.5} x2={W - mr} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" strokeWidth={M ? 1 : 0.5} opacity={M ? 1 : 0.6} />{M && <text x={ml - 5} y={Y(z) + 3.5} textAnchor="end" fill="hsl(var(--muted-foreground))">{z}</text>}</g> })
          })()}
          {Array.from({ length: 11 }, (_, i) => i).map((i) => { const M = i % 2 === 0; return <g key={i}><line x1={X((i / 10) * xm)} x2={X((i / 10) * xm)} y1={mt} y2={H - mb} stroke="hsl(var(--border))" strokeWidth={M ? 1 : 0.5} opacity={M ? 1 : 0.6} />{M && <text x={X((i / 10) * xm)} y={H - mb + 13} textAnchor="middle" fill="hsl(var(--muted-foreground))">{fmtNum((i / 10) * xm, xm < 5 ? 1 : 0)}</text>}</g> })}
          {ok(sd.nappe) && sd.nappe >= z0 && sd.nappe <= z1 && <line x1={ml} x2={W - mr} y1={Y(sd.nappe)} y2={Y(sd.nappe)} stroke={PAL.c3} strokeDasharray="6 4" />}
          {/* limites de couches glissables (le SVG est recréé à chaque rendu : suivi par la fenêtre, pas par capture) */}
          {(() => {
            const st = [...sd.strata].sort((a, b) => a.top - b.top)
            const start = (ev: React.PointerEvent, i: number) => {
              ev.preventDefault(); ev.stopPropagation()
              const up = st[i], lo = st[i + 1]
              setDragB(up.id)
              const mv = (pe: PointerEvent) => { const r = prof.current?.getBoundingClientRect(); if (!r) return; const z = z0 + ((((pe.clientY - r.top) * H) / r.height - mt) / (H - mt - mb)) * (z1 - z0); actions.moveBoundary(sd.id, up.id, lo?.id ?? null, Math.round(z / 0.05) * 0.05) }
              const end = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); setDragB(null) }
              window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end)
            }
            return st.map((q, i) => {
              if (i >= st.length - 1 || q.base <= z0 || q.base >= z1) return null
              const y = Y(q.base), on = dragB === q.id
              return (
                <g key={'b' + q.id} style={{ cursor: 'row-resize', touchAction: 'none' }} onPointerDown={(ev) => start(ev, i)}>
                  <title>{`Limite à ${fmtNum(q.base, 2)} m · glisser pour la déplacer`}</title>
                  <line x1={ml} x2={W - mr} y1={y} y2={y} stroke="transparent" strokeWidth={10} />
                  <line x1={ml} x2={W - mr} y1={y} y2={y} stroke="hsl(var(--primary))" strokeWidth={on ? 2 : 1.2} strokeDasharray="6 3" opacity={on ? 1 : 0.7} />
                  <path d={`M${W - mr} ${y - 5}l-7 5l7 5z`} fill="hsl(var(--primary))" />
                  {on && <text x={W - mr - 10} y={y - 4} textAnchor="end" fontWeight={600} style={{ fill: 'hsl(var(--primary))' }}>{fmtNum(q.base, 2)} m</text>}
                </g>
              )
            })
          })()}
          {!spt && !hyd && (() => {
            const g = seuilGet(seuils, 'pressio')
            const vf = (o: { e: Essai; R: RawResult }): number | null => { const q = o.R.out as Record<string, number>; return g.p === 'Pn' ? plNet(q) : ok(q[g.p]) ? q[g.p] : null }
            const Q = L.filter((o) => ok(vf(o))).sort((a, b) => a.e.z - b.e.z)
            const lname = (z: number) => { const st = [...sd.strata].sort((a, b) => a.top - b.top).find((q) => z >= q.top && z < q.base); return project.layers.find((l) => l.id === st?.layerId)?.name ?? '' }
            const cls = seuilCls(g, Q.map(vf), lname)
            const strs = [...sd.strata].sort((a, b) => a.top - b.top)
            const si = (z: number) => { const k = strs.findIndex((q) => z >= q.top && z < q.base); return k < 0 ? strs.length - 1 : k }
            const zs = Q.map((o) => o.e.z)
            const bands = Q.map((o, i) => { let lo = i ? (zs[i - 1] + zs[i]) / 2 : zs[i], hi = i < Q.length - 1 ? (zs[i] + zs[i + 1]) / 2 : zs[i]; if (strs.length) { const k = si(zs[i]); if (i && si(zs[i - 1]) !== k) lo = strs[k].top; if (i < Q.length - 1 && si(zs[i + 1]) !== k) hi = strs[k].base; if (i === 0 || si(zs[i - 1]) !== k) lo = Math.min(lo, strs[k].top); if (i === Q.length - 1 || si(zs[i + 1]) !== k) hi = Math.max(hi, strs[k].base) } return { lo, hi, v: vf(o) as number } })
            const x0 = W - 98, w = 94
            return (
              <g>
                <text x={x0 + w / 2} y={11} textAnchor="middle" fontWeight={600} style={{ fill: 'hsl(var(--foreground))' }}>Couches ({g.P.l})</text>
                <text x={x0 + w / 2} y={22} textAnchor="middle" fontSize={9}>{g.guide ? 'guide ISO 22476' : 'seuils perso.'}</text>
                {bands.map((b, i) => { const c = cls(b.v, { top: b.lo, base: b.hi }), ya = Y(Math.max(b.lo, z0)), yb = Y(Math.min(b.hi, z1)), h = yb - ya, dark = c[2] > 1 && c[0] / (c[2] - 1) > 0.45, tc = dark ? '#fff' : '#3a2e18', nm = String(c[1]).split(' : ').pop() as string; const a = [239, 227, 189], bb = [122, 82, 48], t = c[2] > 1 ? c[0] / (c[2] - 1) : 0, col = '#' + a.map((v, k) => Math.round(v + (bb[k] - v) * t).toString(16).padStart(2, '0')).join('')
                  return h > 1 ? <g key={i}><title>{`${fmtNum(b.lo)} → ${fmtNum(b.hi)} m · ${c[1]} · ${fmtNum(b.v, g.P.d)} ${g.P.u}`}</title><rect x={x0} y={ya} width={w} height={h} fill={col} stroke="hsl(var(--card))" strokeWidth={1.5} />{h > 14 && <text x={x0 + w / 2} y={ya + h / 2 + (h > 28 ? -2 : 4)} textAnchor="middle" fontWeight={700} {...bandFit(nm)} style={{ fill: tc }}>{nm}</text>}{h > 28 && <text x={x0 + w / 2} y={ya + h / 2 + 10} textAnchor="middle" fontSize={9.5} style={{ fill: tc }}>{fmtNum(b.v, g.P.d)} {g.P.u}</text>}</g> : null })}
              </g>
            )
          })()}
          {line(K1, 1, ln(hyd ? '#0e7490' : '#D96B27'), undefined, L, hyd ? undefined : [K2, F2])}{!hyd && line(K2, F2, ln('#2563eb'), '2 3', L, [K1, 1])}{hyd && line('wL', 1, ln('#b45309'), '5 3', AT)}{hyd && line('wP', 1, ln('#15803d'), '5 3', AT)}
        </svg>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">{hyd ? <><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: ln('#0e7490') }} />w naturelle (%)</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: ln('#b45309') }} />wL (%)</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: ln('#15803d') }} />wP (%)</span></> : <><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: ln('#D96B27') }} />{spt ? 'N (coups)' : 'EM (MPa)'}</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: ln('#2563eb') }} />{spt ? 'N60 (coups)' : 'pLM × 10 (MPa)'}</span></>}{!spt && !hyd && SEUIL_DEF.pressio && <button className="text-primary hover:underline" onClick={() => setSeuilOpen(true)}>Seuils d’interprétation</button>}{bare && <button className="ml-auto text-primary hover:underline" onClick={() => setPage('coupe')}>Ouvrir la coupe</button>}</div>
        {!spt && !hyd && <SeuilsDialog kind="pressio" open={seuilOpen} onOpenChange={setSeuilOpen} />}
      </div>
    </Wrap>
  )
}

/* ---------- notes d'interprétation (ajoutées au commentaire) ---------- */
function Notes({ e, bare }: { e: Essai; bare?: boolean }) {
  const [txt, setTxt] = React.useState('')
  const L = String(e.com || '').split('\n').map((x) => x.trim()).filter(Boolean)
  const add = () => { if (!txt.trim()) return; rawActions.patch(e.id, (d) => { d.com = (d.com ? d.com.replace(/\s+$/, '') + '\n' : '') + txt.trim() }, false); setTxt('') }
  const Wrap = bare ? ({ children }: { children: React.ReactNode }) => <div className="space-y-2">{children}</div> : ({ children }: { children: React.ReactNode }) => <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Notes d’interprétation</CardTitle></CardHeader><CardContent className="space-y-2">{children}</CardContent></Card>
  return (
    <Wrap>
      <>
        {L.length > 2 && <p className="text-xs text-muted-foreground">{L.length - 2} note(s) plus ancienne(s) dans le champ Commentaire</p>}
        {L.length ? L.slice(-2).map((t, i) => <div key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm">{t}</div>) : <p className="text-xs text-muted-foreground">Aucune note pour cet essai.</p>}
        <div className="flex gap-2"><Input className="h-9" placeholder="Ajouter une note…" aria-label="Ajouter une note" value={txt} onChange={(ev) => setTxt(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && add()} /><Button size="icon" aria-label="Ajouter la note" onClick={add}><Send /></Button></div>
      </>
    </Wrap>
  )
}
