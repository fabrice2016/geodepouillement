import * as React from 'react'
import { AlertTriangle, CheckCircle2, CircleAlert, Download, Info } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/common'
import { Button } from '@/components/ui/button'
import { CAT, engine, type Essai, type RawResult } from '@/core/raw/api'
import { download } from '@/lib/io'
import { rawActions } from '@/store/raw'
import { cn, fmtNum } from '@/lib/utils'
import { ChampInput, PCOL, Releves, condOk } from './RawPage'
import { GtrCard } from './GtrCard'
import { RowsProfile } from './charts'
import { SpecChart, type Spec } from './SpecChart'
import { LabViz } from './LabViz'
import { VProfile } from './VProfile'
import { OverridePopover } from './Override'
import { LAB_REP } from '@/core/raw/api'
import { ProfilCard } from './PressioBody'

const fx = (v: unknown, d = 2) => (typeof v === 'number' && isFinite(v) ? fmtNum(v, d) : '—')

/** Dépouillement d'un essai non pressiométrique (CPT, SPT, DP, MWD, scissomètre, laboratoire) : résultats, courbes du moteur, relevés, paramètres */
export function GenericBody({ e, R }: { e: Essai; R: RawResult }) {
  const C = CAT[e.key]
  const [tab, setTab] = React.useState('resultats')
  const refs = React.useRef<Record<string, SVGSVGElement | null>>({})
  const specs = React.useMemo<Spec[]>(() => { try { return engine.METHODES[e.key].vues(e, R) ?? [] } catch { return [] } }, [e, R])
  const kpis = R.kpis && R.kpis.length ? R.kpis : C.sorties.map((s) => ({ l: s.l, v: typeof R.out?.[s.k] === 'number' ? fmtNum(R.out[s.k], s.d) : '—', u: s.u, na: typeof R.out?.[s.k] !== 'number' }))
  const rows = R.rows ?? []
  const asProfile = C.profile && rows.length > 0
  const pcols = asProfile ? Object.keys(rows[0]).filter((k) => k !== 'z' && rows.some((r) => typeof r[k] === 'number')).slice(0, 5) : []
  const lab = (k: string) => { const s = C.sorties.find((x) => x.k === k); const c = C.brut?.cols.find((x) => x.k === k); return { l: s?.l ?? c?.l ?? k, u: s?.u ?? c?.u } }
  const champs = C.champs.filter((c) => condOk(e, c.si))

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k, i) => <div key={k.l} className={cn('rounded-xl border bg-card p-3', i === 0 && 'border-primary/40', k.na && 'opacity-60')}><div className="text-xs text-muted-foreground">{k.l}</div><div className="mt-1 text-xl font-semibold tabular-nums">{k.v}<span className="ml-1 text-xs font-normal text-muted-foreground">{k.u}</span></div></div>)}
      </div>
      {R.chips && R.chips.length > 0 && <div className="flex flex-wrap gap-1.5">{R.chips.map(([a, b]) => <span key={a} className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs">{a} <b className="num">{b}</b></span>)}</div>}
      {R.flags.length > 0 ? (
        <div className="space-y-2">{R.flags.map((f, i) => (
          <div key={i} className={cn('flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm', f.l === 'err' ? 'border-destructive/40 bg-destructive/5' : f.l === 'warn' ? 'border-warning/40 bg-warning/5' : 'bg-muted/40')}>
            {f.l === 'err' ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : f.l === 'warn' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}<span>{f.t}</span></div>))}</div>
      ) : (e.brut.length > 0 || !C.brut) && <div className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> Aucune alerte de contrôle.</div>}

      {['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'spt'].includes(e.key) && <LabViz e={e} />}
      {e.key === 'spt' && <ProfilCard e={e} sdId={e.sd} kind="spt" />}
      {e.key === 'granulo' && <GtrCard id={e.id} />}

      {['cpt', 'pdg', 'scisso', 'forage'].includes(e.key) ? (
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Profil vertical{asProfile && <span className="font-normal text-muted-foreground"> · {rows.length} mesure(s) de {fx(rows[0].z)} à {fx(rows[rows.length - 1].z)} m</span>}</CardTitle></CardHeader><CardContent><VProfile e={e} R={R} /></CardContent></Card>
      ) : asProfile ? <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Profil en profondeur <span className="font-normal text-muted-foreground">· {rows.length} mesure(s) de {fx(rows[0].z)} à {fx(rows[rows.length - 1].z)} m</span></CardTitle></CardHeader><CardContent><RowsProfile rows={rows} cols={pcols.map((k, i) => ({ k, ...lab(k), color: PCOL[i % 5] }))} height={420} /></CardContent></Card> : null}
      {specs.length > 0 && !LAB_REP.includes(e.key) && !['cpt', 'pdg', 'scisso', 'forage'].includes(e.key) && (
        <div className={cn('grid gap-4', specs.length > 1 && 'lg:grid-cols-2')}>
          {specs.map((s) => (
            <Card key={s.id}><CardContent className="p-3"><div className="relative">
              <SpecChart spec={s} width={620} svgRef={(n) => { refs.current[s.id] = n }} />
              <Button variant="ghost" size="icon-sm" className="absolute right-0 top-0" aria-label="Télécharger le graphique (SVG)" title="Télécharger le graphique (SVG)" onClick={() => { const sv = refs.current[s.id]; if (!sv) return; download('<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(sv).replace('<svg ', '<svg font-family="Arial, sans-serif" ').replace(/hsl\(var\(--[a-z-]+\)\)/g, '#999'), `${e.key}_${s.id}_${fx(e.z).replace(',', '_')}m.svg`, 'image/svg+xml') }}><Download /></Button>
            </div></CardContent></Card>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="p-3">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList><TabsTrigger value="resultats">Paramètres</TabsTrigger>{C.brut && <TabsTrigger value="releves">Relevés bruts ({e.brut.length})</TabsTrigger>}<TabsTrigger value="calcul">Détails du calcul</TabsTrigger></TabsList>
            <TabsContent value="resultats" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">{champs.map((c) => <ChampInput key={c.k} e={e} c={c} scope="par" />)}{!champs.length && <p className="text-sm text-muted-foreground">Aucun réglage pour cet essai.</p>}</div>
              <Field label="Commentaire"><Textarea rows={3} defaultValue={e.com} key={e.com} placeholder="Motif de rejet, remarque…" onBlur={(ev) => ev.target.value !== e.com && rawActions.patch(e.id, (d) => { d.com = ev.target.value }, false)} /></Field>
            </TabsContent>
            {C.brut && <TabsContent value="releves"><Releves e={e} /></TabsContent>}
            <TabsContent value="calcul" className="space-y-3">
              {asProfile ? <p className="text-sm text-muted-foreground">{rows.length} mesure(s) de {fx(rows[0].z)} à {fx(rows[rows.length - 1].z)} m ; toutes sont exportées vers les mesures si l’essai est « Retenu ».</p>
                : <p className="text-sm text-muted-foreground">Valeurs exportées : {C.sorties.map((s) => `${s.l} = ${typeof R.out?.[s.k] === 'number' ? fmtNum(R.out[s.k], s.d) : '—'} ${s.u}`).join(' ; ')}</p>}
              <div><div className="mb-1 text-sm font-medium">Points à vérifier</div><p className="mb-1 text-xs text-muted-foreground">{C.norme}</p><ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{C.verifier.map((v, i) => <li key={i}>{v}</li>)}</ul></div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
