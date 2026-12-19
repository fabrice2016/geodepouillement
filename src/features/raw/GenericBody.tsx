import * as React from 'react'
import { AlertTriangle, CheckCircle2, CircleAlert, Download, Info } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { CAT, engine, type Essai, type RawResult } from '@/core/raw/api'
import { download } from '@/lib/io'
import { cn, fmtNum } from '@/lib/utils'
import { ChampInput, PCOL, Releves, condOk } from './RawPage'
import { GtrCard } from './GtrCard'
import { RowsProfile } from './charts'
import { SpecChart, type Spec } from './SpecChart'
import { LabViz } from './LabViz'
import { LiensCard } from './LiensCard'
import { LAB_LIES } from './liaison'
import { StrataCard, VProfile } from './VProfile'
import { CbrViz, ProctorViz, ScissoViz } from './LabExtra'
import { LAB_REP } from '@/core/raw/api'
import { useProject } from '@/store/project'
import { ProfilCard } from './PressioBody'
import { ForeuseChoix } from './ForeuseChoix'

const fx = (v: unknown, d = 2) => (typeof v === 'number' && isFinite(v) ? fmtNum(v, d) : '—')

/** Dépouillement d'un essai non pressiométrique (CPT, SPT, DP, MWD, scissomètre, laboratoire) : résultats, courbes du moteur, relevés, paramètres */
export function GenericBody({ e, R }: { e: Essai; R: RawResult }) {
  const C = CAT[e.key]
  const [tab, setTab] = React.useState('resultats')
  const refs = React.useRef<Record<string, SVGSVGElement | null>>({})
  const specs = React.useMemo<Spec[]>(() => { try { return engine.METHODES[e.key].vues(e, R) ?? [] } catch { return [] } }, [e, R])
  const kpis = R.kpis && R.kpis.length ? R.kpis : C.sorties.map((s) => ({ l: s.l, v: typeof R.out?.[s.k] === 'number' ? fmtNum(R.out[s.k], s.d) : '—', u: s.u, na: typeof R.out?.[s.k] !== 'number', adj: false }))
  const rows = R.rows ?? []
  const asProfile = C.profile && rows.length > 0
  const pcols = asProfile ? Object.keys(rows[0]).filter((k) => k !== 'z' && rows.some((r) => typeof r[k] === 'number')).slice(0, 5) : []
  const lab = (k: string) => { const s = C.sorties.find((x) => x.k === k); const c = C.brut?.cols.find((x) => x.k === k); return { l: s?.l ?? c?.l ?? k, u: s?.u ?? c?.u } }
  const champs = C.champs.filter((c) => condOk(e, c.si))

  const flagN = R.flags.filter((f) => f.l !== 'info').length
  const sd = useProject((st) => st.project.sondages.find((x) => x.id === e.sd))
  const isV = ['cpt', 'pdg', 'scisso', 'forage'].includes(e.key)
  const showSpecs = specs.length > 0 && !LAB_REP.includes(e.key) && !isV

  return (
    <Tabs value={tab} onValueChange={setTab} className="space-y-3">
      <TabsList className="h-auto flex-wrap justify-start">
        <TabsTrigger value="resultats">Courbes</TabsTrigger>
        <TabsTrigger value="params">Paramètres</TabsTrigger>
        {C.brut && <TabsTrigger value="releves">Relevés bruts ({e.brut.length})</TabsTrigger>}
        {e.key === 'forage' && <TabsTrigger value="etal">Calage & étalonnage</TabsTrigger>}
        {e.key === 'spt' && <TabsTrigger value="profil">Profil du sondage</TabsTrigger>}
        {e.key === 'w' && <TabsTrigger value="hyd">Profil hydrique</TabsTrigger>}
        {e.key === 'granulo' && <TabsTrigger value="gtr">Classification GTR</TabsTrigger>}
        {isV && sd && <TabsTrigger value="couches">Couches</TabsTrigger>}
        <TabsTrigger value="controles">Contrôles{flagN ? <span className="ml-1.5 rounded bg-warning/15 px-1.5 text-[11px] font-medium text-warning">{flagN}</span> : null}</TabsTrigger>
        <TabsTrigger value="calcul">Calcul</TabsTrigger>
      </TabsList>

      {/* Onglet principal : indicateurs et courbes, sur toute la largeur */}
      <TabsContent value="resultats" className="mt-0 space-y-3">
        <div className="flex flex-wrap items-stretch divide-x rounded-xl border bg-card">
          {kpis.map((k) => <div key={k.l} className={cn('min-w-[7rem] flex-1 px-3 py-2', k.na && 'opacity-60')}><div className="truncate text-[11px] text-muted-foreground">{k.l}{k.adj ? <span className="ml-1 text-primary" title="Valeur retenue à la place du calcul">· retenue</span> : null}</div><div className="text-base font-semibold tabular-nums">{k.v}<span className="ml-1 text-xs font-normal text-muted-foreground">{k.u}</span></div></div>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {R.flags.length > 0
            ? <button onClick={() => setTab('controles')} className={cn('inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5', flagN ? 'border-warning/40 bg-warning/5 text-warning' : 'text-muted-foreground')}><AlertTriangle className="h-3.5 w-3.5" />{flagN ? `${flagN} point(s) à vérifier` : `${R.flags.length} remarque(s)`} →</button>
            : (e.brut.length > 0 || !C.brut) && <span className="inline-flex items-center gap-1.5 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Aucune alerte de contrôle</span>}
          {R.chips?.map(([a, b]) => <span key={a} className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5">{a} <b className="num">{b}</b></span>)}
        </div>

        {['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'spt'].includes(e.key) && <LabViz e={e} />}
        {LAB_LIES.includes(e.key) && <LiensCard e={e} />}
        {e.key === 'cbr' && <CbrViz e={e} R={R} />}
        {e.key === 'proctor' && <ProctorViz e={e} R={R} />}
        {e.key === 'scisso' ? <ScissoViz e={e} R={R} /> : isV ? <Card className="p-3"><VProfile e={e} R={R} /></Card>
          : asProfile ? <Card className="p-3"><RowsProfile rows={rows} cols={pcols.map((k, i) => ({ k, ...lab(k), color: PCOL[i % 5] }))} height={480} /></Card> : null}
        {showSpecs && specs.map((sp) => (
          <Card key={sp.id}><CardContent className="p-3"><div className="relative">
            <SpecChart spec={sp} width={900} svgRef={(n) => { refs.current[sp.id] = n }} />
            <Button variant="ghost" size="icon-sm" className="absolute right-0 top-0" aria-label="Télécharger le graphique (SVG)" title="Télécharger le graphique (SVG)" onClick={() => { const sv = refs.current[sp.id]; if (!sv) return; download('<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(sv).replace('<svg ', '<svg font-family="Arial, sans-serif" ').replace(/hsl\(var\(--[a-z-]+\)\)/g, '#999'), `${e.key}_${sp.id}_${fx(e.z).replace(',', '_')}m.svg`, 'image/svg+xml') }}><Download /></Button>
          </div></CardContent></Card>
        ))}
        {!isV && !asProfile && !showSpecs && !['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'spt'].includes(e.key) && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Pas de courbe pour cet essai : les résultats ci-dessus sont calculés à partir des paramètres.</p>}
      </TabsContent>

      <TabsContent value="params" className="mt-0"><Card><CardContent className="space-y-4 p-4">
        {e.key === 'forage' && <ForeuseChoix e={e} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{champs.map((c) => <ChampInput key={c.k} e={e} c={c} scope="par" />)}{!champs.length && <p className="text-sm text-muted-foreground">Aucun réglage pour cet essai.</p>}</div>
      </CardContent></Card></TabsContent>
      {C.brut && <TabsContent value="releves" className="mt-0"><Card><CardContent className="p-4"><Releves e={e} /></CardContent></Card></TabsContent>}
      {e.key === 'forage' && <TabsContent value="etal" className="mt-0"><Card className="p-3"><VProfile e={e} R={R} panel="etal" /></Card></TabsContent>}
      {e.key === 'spt' && <TabsContent value="profil" className="mt-0"><ProfilCard e={e} sdId={e.sd} kind="spt" /></TabsContent>}
      {e.key === 'w' && <TabsContent value="hyd" className="mt-0"><ProfilCard e={e} sdId={e.sd} kind="hyd" /></TabsContent>}
      {e.key === 'granulo' && <TabsContent value="gtr" className="mt-0"><GtrCard id={e.id} /></TabsContent>}
      {isV && sd && <TabsContent value="couches" className="mt-0 max-w-xl"><StrataCard sd={sd} open /></TabsContent>}
      <TabsContent value="controles" className="mt-0 space-y-2">
        {R.flags.length ? R.flags.map((f, i) => (
          <div key={i} className={cn('flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm', f.l === 'err' ? 'border-destructive/40 bg-destructive/5' : f.l === 'warn' ? 'border-warning/40 bg-warning/5' : 'bg-muted/40')}>
            {f.l === 'err' ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : f.l === 'warn' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}<span>{f.t}</span></div>))
          : <div className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> Aucune alerte de contrôle.</div>}
        <Card><CardContent className="p-4"><div className="mb-1 text-sm font-medium">Points à vérifier</div><p className="mb-1 text-xs text-muted-foreground">{C.norme}</p><ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{C.verifier.map((v, i) => <li key={i}>{v}</li>)}</ul></CardContent></Card>
      </TabsContent>
      <TabsContent value="calcul" className="mt-0"><Card><CardContent className="p-4 text-sm text-muted-foreground">
        {asProfile ? <p>{rows.length} mesure(s) de {fx(rows[0].z)} à {fx(rows[rows.length - 1].z)} m ; toutes sont exportées vers les mesures si l’essai est « Retenu ».</p>
          : <p>Valeurs exportées : {C.sorties.map((s) => `${s.l} = ${typeof R.out?.[s.k] === 'number' ? fmtNum(R.out[s.k], s.d) : '—'} ${s.u}`).join(' ; ')}</p>}
      </CardContent></Card></TabsContent>
    </Tabs>
  )
}
