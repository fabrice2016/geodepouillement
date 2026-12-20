import { useShallow } from 'zustand/react/shallow'
import * as React from 'react'
import { ChevronDown, Download, FileSpreadsheet, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { useVisible } from '@/lib/useVisible'
import { OuvrageSelect } from '@/features/coupe/filtres'
import { ProfilBouton, ProfilEncart } from '@/features/coupe/ProfilControls'
import { useOrdreProfil } from '@/features/coupe/useOrdreProfil'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, PageHeader, Swatch } from '@/components/common'
import { fmtP } from '@/core/catalog'
import { formationView, globalSummary, summarizeStratum, type CrossRes, type TestGroup } from '@/core/calc'
import { gdSynthese } from '@/features/guide/guide'
import { BookMarked } from 'lucide-react'
import { RefBadge } from '@/components/common'
import { exportSynthCsv, exportXlsx } from '@/lib/io'
import { useUI } from '@/store/ui'
import { cn, fmtNum } from '@/lib/utils'
import { BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { ModeleGeoCard } from './ModeleGeo'
import { CasagrandeCard } from './Casagrande'
import { SynthGraphsCard } from './SynthGraphs'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const SY_COLS: [string, string][] = [['n', 'n (nombre de valeurs)'], ['mean', 'Moyenne'], ['std', 'Écart-type σ'], ['min', 'Min'], ['max', 'Max'], ['harm', 'Moyenne harmonique'], ['geo', 'Moyenne géométrique'], ['range', 'Étendue']]

interface Block { key: string; title: string; subtitle: string; color: string; groups: TestGroup[]; cross: CrossRes[]; /** couches regroupées (synthèse par formation) */ couches?: string[] }

export function SynthesePage() {
  const { project, list: tous, filter } = useVisible()
  const { ordered: visible, on: profOn, exclus } = useOrdreProfil(project, tous) // profil sur le plan raccourci : synthèse sur les sondages entre A et B
  const { synthScope, set, hid, off, synthBy } = useUI(useShallow((s) => ({ synthScope: s.synthScope, set: s.set, hid: s.syHideCols, off: s.syOffTests, synthBy: s.synthBy ?? 'couche' })))
  const [q, setQ] = React.useState('')
  // La portée suit le filtre de groupe de la barre du haut ; ici on peut seulement se limiter à un sondage visible
  const scope = synthScope.startsWith('sd:') && visible.some((s) => 'sd:' + s.id === synthScope) ? synthScope : 'all'

  const blocks = React.useMemo<Block[]>(() => {
    if (scope.startsWith('sd:')) {
      const sd = project.sondages.find((s) => 'sd:' + s.id === scope)!
      return [...sd.strata].sort((a, b) => a.top - b.top).map((st) => {
        const l = project.layers.find((x) => x.id === st.layerId)
        const sum = summarizeStratum(project, sd, st)
        return { key: st.id, title: l?.name ?? '?', subtitle: `${fmtNum(st.top)} – ${fmtNum(st.base)} m · ép. ${fmtNum(st.base - st.top)} m`, color: l?.color ?? '#ccc', groups: sum.groups, cross: sum.cross }
      })
    }
    const order = project.layers.map((l) => (synthBy === 'formation' ? l.form?.trim() || l.name : l.name).trim().toLowerCase())
    return globalSummary(project, visible, { by: synthBy }).sort((a, b) => order.indexOf(a.name.trim().toLowerCase()) - order.indexOf(b.name.trim().toLowerCase()))
      .map((g) => ({ key: g.name, title: g.name, subtitle: `${g.sondages.length} sondage(s) · ép. cumulée ${fmtNum(g.thick, 1)} m${synthBy === 'formation' && (g.couches.length > 1 || g.couches[0] !== g.name) ? ` · couches : ${g.couches.join(', ')}` : ''}`, color: g.color, groups: g.groups, cross: g.cross, couches: g.couches }))
  }, [project, scope, visible, synthBy])

  const byF = scope === 'all' && synthBy === 'formation'
  const projG = React.useMemo(() => (byF ? formationView(project) : project), [project, byF]) // graphiques : couches de même formation sous un seul nom et une seule couleur
  const scopeList = React.useMemo(() => scope.startsWith('sd:') ? visible.filter((s) => 'sd:' + s.id === scope) : visible, [visible, scope])
  const guide = React.useMemo(() => gdSynthese(project, scopeList), [project, scopeList])
  const ql = q.trim().toLowerCase()
  const allTests = React.useMemo(() => { const m = new Map<string, string>(); blocks.forEach((b) => b.groups.forEach((g) => m.set(g.key, g.label))); return [...m.entries()] as [string, string][] }, [blocks])
  const shown = blocks.map((b) => ({ ...b, groups: b.groups.filter((g) => !off.includes(g.key)).map((g) => ({ ...g, params: g.params.filter((p) => !ql || (g.label + ' ' + p.P.l).toLowerCase().includes(ql)) })).filter((g) => g.params.length) })).filter((b) => b.groups.length)

  return (
    <div className="space-y-5 p-3">
      <PageHeader title={synthBy === 'formation' && scope === 'all' ? 'Synthèse par formation' : 'Synthèse par couche'} description="Statistiques des mesures (n, moyenne, écart-type, extrêmes, moyennes harmonique et géométrique) pour chaque couche ou chaque formation, sur les sondages affichés (filtre de groupe en haut) ou un seul sondage."
        actions={<>
          <OuvrageSelect project={project} />
          <ProfilBouton />
          <Button variant="outline" size="sm" onClick={() => { exportXlsx(project); toast.success('Classeur Excel exporté') }}><FileSpreadsheet /> Excel</Button>
          <Button variant="outline" size="sm" onClick={() => { const n = exportSynthCsv(project); toast.success(`Synthèse exportée (${n} lignes)`) }}><Download /> CSV</Button>
        </>} />
      <ProfilEncart project={project} list={tous} className="fixed bottom-12 right-4" />
      {profOn && exclus > 0 && <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">Profil sur le plan raccourci : synthèse sur les <b>{visible.length}</b> sondages compris entre A et B ({exclus} exclu(s)). Remettez le profil sur toute sa longueur (encart du plan) ou désactivez-le pour revenir à tous les sondages.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={scope} onValueChange={(v) => set({ synthScope: v })}>
          <SelectTrigger className="h-9 w-64" aria-label="Portée de la synthèse"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{filter ? (filter === '__none' ? 'Sans groupe' : filter) : 'Tout le projet'}</SelectItem>
            <SelectGroup><SelectLabel>Sondages (par strate)</SelectLabel>{visible.map((s) => <SelectItem key={s.id} value={'sd:' + s.id}>{s.name}</SelectItem>)}</SelectGroup>
          </SelectContent>
        </Select>
        {scope === 'all' && <ToggleGroup type="single" value={synthBy} onValueChange={(v) => v && set({ synthBy: v as 'couche' | 'formation' })} aria-label="Regroupement de la synthèse">
          <ToggleGroupItem value="couche" title="Une synthèse par couche">Par couche</ToggleGroupItem>
          <ToggleGroupItem value="formation" title="Couches de même formation (colonne Formation, page Couches & paramètres) regroupées ; sans formation saisie, la couche reste seule">Par formation</ToggleGroupItem>
        </ToggleGroup>}
        <div className="relative w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="h-9 pl-8" placeholder="Filtrer un essai ou un paramètre…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <ColsTestsMenu cols={SY_COLS} hiddenCols={hid} onCols={(v) => set({ syHideCols: v })} tests={allTests} offTests={off} onTests={(v) => set({ syOffTests: v })} />
      </div>

      <ModeleGeoCard project={project} list={scopeList} by={byF ? 'formation' : 'couche'} />
      <CasagrandeCard project={project} list={scopeList} />
      <SynthGraphsCard project={projG} list={scopeList} grp={byF ? 'formation' : 'couche'} />

      {!shown.length ? (
        <EmptyState icon={<BarChart3 />} title="Rien à synthétiser" description={project.sondages.length ? 'Aucune mesure ne tombe dans une strate pour cette portée. Vérifiez que les sondages ont des strates et des mesures (page Aperçu → contrôles).' : 'Créez des sondages, des strates et des mesures, ou chargez la démonstration.'} />
      ) : (
        <div className="space-y-3">{shown.map((b, i) => <LayerBlock key={b.key} hid={hid} b={b} guide={[...new Set((b.couches ?? [b.title]).flatMap((c) => guide.get(c.trim().toLowerCase()) ?? []))]} defaultOpen={i < 2 || shown.length === 1} />)}</div>
      )}
    </div>
  )
}

function LayerBlock({ b, guide, defaultOpen, hid }: { hid: string[]; b: Block; guide: string[]; defaultOpen: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen)
  const sh = (k: string) => !hid.includes(k)
  const nParams = b.groups.reduce((n, g) => n + g.params.length, 0)
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <Card className="overflow-hidden">
        <CollapsibleTrigger className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-accent/40">
          <span className="h-9 w-1.5 rounded-full" style={{ background: b.color }} />
          <span className="min-w-0 flex-1"><span className="block font-semibold">{b.title}</span><span className="block text-xs text-muted-foreground">{b.subtitle}</span></span>
          <Badge variant="secondary">{b.groups.length} essai(s) · {nParams} paramètre(s)</Badge>
          <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-5 border-t p-4 pt-3">
            {b.groups.map((g) => (
              <div key={g.key}>
                <div className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Swatch color={b.color} />{g.label}<span className="text-xs font-normal text-muted-foreground">{g.nRows} mesure(s)</span></div>
                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <TableHeader><TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead>Paramètre</TableHead>{sh('n') && <TableHead className="text-right">n</TableHead>}{sh('mean') && <TableHead className="text-right">Moyenne</TableHead>}{sh('std') && <TableHead className="text-right">σ</TableHead>}
                      {sh('min') && <TableHead className="text-right">Min</TableHead>}{sh('max') && <TableHead className="text-right">Max</TableHead>}{sh('harm') && <TableHead className="hidden text-right md:table-cell">Harm.</TableHead>}{sh('geo') && <TableHead className="hidden text-right md:table-cell">Géom.</TableHead>}{sh('range') && <TableHead className="hidden w-36 lg:table-cell">Étendue</TableHead>}
                    </TableRow></TableHeader>
                    <TableBody>
                      {g.params.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="py-1"><span className="font-medium">{p.P.l}</span> {p.P.u && <span className="text-xs text-muted-foreground">{p.P.u}</span>}</TableCell>
                          {sh('n') && <TableCell className="num py-1 text-right">{p.s.n}</TableCell>}
                          {sh('mean') && <TableCell className="num py-1 text-right font-semibold">{fmtP(p.s.mean, p.P)}</TableCell>}
                          {sh('std') && <TableCell className="num py-1 text-right text-muted-foreground">{fmtP(p.s.std, p.P)}</TableCell>}
                          {sh('min') && <TableCell className="num py-1 text-right">{fmtP(p.s.min, p.P)}</TableCell>}
                          {sh('max') && <TableCell className="num py-1 text-right">{fmtP(p.s.max, p.P)}</TableCell>}
                          {sh('harm') && <TableCell className="num hidden py-1 text-right text-muted-foreground md:table-cell">{fmtP(p.s.harm, p.P)}</TableCell>}
                          {sh('geo') && <TableCell className="num hidden py-1 text-right text-muted-foreground md:table-cell">{fmtP(p.s.geo, p.P)}</TableCell>}
                          {sh('range') && <TableCell className="hidden py-1 lg:table-cell"><RangeBar min={p.s.min} max={p.s.max} mean={p.s.mean} color={b.color} /></TableCell>}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))}
            {guide.length > 0 && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm"><div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary"><BookMarked className="h-3.5 w-3.5" />Interprétation selon le guide ISO 22476<RefBadge kind="indic" note="Classes du guide, grilles indicatives." /></div><ul className="space-y-0.5">{guide.map((t) => <li key={t}>{t.replace('Guide ISO 22476, ', '')}</li>)}</ul><p className="mt-1 text-[11px] text-muted-foreground">Grilles indicatives, choisies d’après le nom de la couche (détail : page Guide ISO).</p></div>
            )}
            {b.cross.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-sm"><span className="text-xs font-medium text-muted-foreground">Rapports de moyennes :</span>
                {b.cross.map((c) => <Badge key={c.label} variant="outline" className="gap-1.5 font-normal" title={`n = ${c.n1} / ${c.n2}`}>{c.label} <b className="num">{fmtNum(c.v, 1)}</b></Badge>)}</div>
            )}
          </div>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}

function RangeBar({ min, max, mean, color }: { min: number; max: number; mean: number; color: string }) {
  const span = max - min
  const pos = span > 0 ? ((mean - min) / span) * 100 : 50
  return (
    <div className="relative h-2 rounded-full bg-muted" title={`${fmtNum(min)} → ${fmtNum(max)}`}>
      <div className="absolute inset-y-0 left-0 right-0 rounded-full opacity-40" style={{ background: color }} />
      <div className="absolute -top-0.5 h-3 w-0.5 rounded bg-foreground" style={{ left: `${pos}%` }} />
    </div>
  )
}
