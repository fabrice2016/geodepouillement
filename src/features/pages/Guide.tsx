import * as React from 'react'
import { BookMarked, Info } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState, Field, NumInput, PageHeader, RefBadge } from '@/components/common'
import { GD_APPAREILS } from '@/features/guide/appareils'
import { GD_CAT, GD_FAM, GD_GRID, GD_VARS, controleCroise, gdCorr, gdCouches, gdProjet } from '@/features/guide/guide'
import { useProject } from '@/store/project'
import { fmtNum } from '@/lib/utils'

export function GuidePage() {
  const project = useProject((s) => s.project)
  const [dflt, setDflt] = React.useState('sable')
  const layers = React.useMemo(() => gdCouches(project, dflt), [project, dflt])
  const essais = React.useMemo(() => gdProjet(project, dflt), [project, dflt])
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <PageHeader title="Guide d’interprétation ISO 22476" description="Classement des essais retenus selon les grilles du guide (pressiomètre, CPT, SPT, pénétromètre dynamique), grilles de référence, appareils et corrélations entre essais. Les grilles sont indicatives : à valider localement." />
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Terrain si le nom de la couche n’est pas reconnu" className="w-72">
          <Select value={dflt} onValueChange={setDflt}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(GD_FAM).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
        </Field>
      </div>
      <Tabs defaultValue="couches">
        <TabsList className="flex-wrap h-auto"><TabsTrigger value="couches">Par couche</TabsTrigger><TabsTrigger value="croise">Contrôle croisé</TabsTrigger><TabsTrigger value="essais">Par essai</TabsTrigger><TabsTrigger value="grilles">Grilles</TabsTrigger><TabsTrigger value="corr">Corrélations</TabsTrigger><TabsTrigger value="app">Appareils</TabsTrigger></TabsList>
        <TabsContent value="couches">
          {!layers.length ? <EmptyState icon={<BookMarked />} title="Rien à interpréter" description="Il faut des couches (strates) contenant des essais « Retenus » : pressiomètre, SPT, CPT ou pénétromètre dynamique, dans la page Essais bruts." /> : (
            <Card><CardContent className="p-0"><Table>
              <TableHeader><TableRow><TableHead>Sondage</TableHead><TableHead>Couche</TableHead><TableHead>Essai</TableHead><TableHead>Interprétation (guide)</TableHead><TableHead className="text-right">Valeurs</TableHead><TableHead className="text-right">n</TableHead></TableRow></TableHeader>
              <TableBody>{layers.map((r, i) => <TableRow key={i}><TableCell className="font-medium">{r.sd}</TableCell><TableCell>{r.nm || '—'} <span className="text-xs text-muted-foreground">{fmtNum(r.top)} → {fmtNum(r.base)} m</span></TableCell><TableCell>{r.essai}</TableCell><TableCell><b>{r.txt}</b></TableCell><TableCell className="num text-right">{r.v}</TableCell><TableCell className="num text-right">{r.n}</TableCell></TableRow>)}</TableBody>
            </Table></CardContent></Card>
          )}
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Pour un profil continu (CPT, DP), la fourchette va du 10e au 90e centile des mesures de la couche ; pour des essais ponctuels, du minimum au maximum.</p>
        </TabsContent>
        <TabsContent value="croise"><Croise /></TabsContent>
        <TabsContent value="essais">
          {!essais.length ? <EmptyState icon={<BookMarked />} title="Aucun essai retenu exploitable" description="Retenez des essais dans la page Essais bruts pour obtenir leur classement." /> : (
            <Card><CardContent className="p-0"><Table>
              <TableHeader><TableRow><TableHead>Sondage</TableHead><TableHead>Essai</TableHead><TableHead className="text-right">z (m)</TableHead><TableHead>Terrain</TableHead><TableHead className="text-right">Valeur</TableHead><TableHead>Classe</TableHead><TableHead>Lecture</TableHead></TableRow></TableHeader>
              <TableBody>{essais.map((r, i) => <TableRow key={i}><TableCell className="font-medium">{r.sd}</TableCell><TableCell>{r.essai}</TableCell><TableCell className="num text-right">{fmtNum(r.z)}</TableCell><TableCell className="text-xs">{r.fam ? GD_FAM[r.fam] : 'tous terrains'}</TableCell><TableCell className="num text-right">{r.l} = {fmtNum(r.v, r.v < 10 ? 2 : 1)} {r.u}</TableCell><TableCell>{r.cls ? <Badge variant="secondary">{r.cls}</Badge> : '—'}</TableCell><TableCell className="max-w-xs text-xs text-muted-foreground">{r.extra}</TableCell></TableRow>)}</TableBody>
            </Table></CardContent></Card>
          )}
        </TabsContent>
        <TabsContent value="grilles"><Grids /></TabsContent>
        <TabsContent value="corr"><Corr /></TabsContent>
        <TabsContent value="app">
          <div className="space-y-4">{GD_APPAREILS.map((g) => (
            <Card key={g.t}><CardContent className="p-0"><div className="border-b px-4 py-2.5 text-sm font-semibold">{g.t}</div>
              <Table><TableHeader><TableRow>{g.th.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{g.r.map((r, i) => <TableRow key={i}>{r.map((c, j) => <TableCell key={j} className={j === 0 ? 'font-medium' : 'text-xs'}>{c}</TableCell>)}</TableRow>)}</TableBody></Table></CardContent></Card>))}</div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

const rng = (g: any, i: number) => { const t: number[] = g.t; const f = (v: number) => String(v).replace('.', ','); return i === 0 ? '< ' + f(t[0]) : i >= t.length ? '> ' + f(t[t.length - 1]) : f(t[i - 1]) + ' à ' + f(t[i]) }
const col = (g: any, i: number) => (g && i < g.n.length ? `${g.n[i]} : ${rng(g, i)}` : '—')
function Grids() {
  const blocks = [
    { t: 'Pressiomètre · pLM (MPa) · NF P 94-261 et NF EN ISO 22476-4', head: ['', ...Object.values(GD_FAM)], rows: [0, 1, 2, 3, 4].map((i) => ['Classe ' + (i + 1), ...['argile', 'sable', 'craie', 'marne', 'roche'].map((f) => col(GD_GRID.pmt[f], i))]), note: 'Pression limite conventionnelle pLM (non nette). Les plages intermédiaires sont les états de transition (« moyennement ferme », « moyennement lâche »…). EM / p*LM : normalement consolidé 8 à 15 ; surconsolidé ou altéré > 15. p*LM / p*fM usuel : 1,7 à 2,0.' },
    { t: 'CPT / CPTu · qc (MPa) · NF EN ISO 22476-1', head: ['Sables et graves', 'Argiles et limons'], rows: [0, 1, 2, 3, 4].map((i) => [col(GD_GRID.cpt.sable, i), col(GD_GRID.cpt.argile, i)]), note: 'Rf = fs / qc : sables propres < 1 % ; sables limoneux 1 à 2 % ; limons 2 à 4 % ; argiles 4 à 8 % ; sols organiques > 8 %.' },
    { t: 'SPT · NSPT (coups / 30 cm) · NF EN ISO 22476-3', head: ['Sols granulaires', 'Sols cohérents'], rows: [0, 1, 2, 3, 4, 5].map((i) => [col(GD_GRID.spt.sable, i), col(GD_GRID.spt.argile, i)]), note: 'À normaliser en N60 selon le rendement énergétique du mouton.' },
    { t: 'Pénétromètre dynamique · qd (MPa) · NF EN ISO 22476-2', head: ['Classe de compacité'], rows: [0, 1, 2, 3].map((i) => [col(GD_GRID.dp.all, i)]), note: 'Seuil « très compact » à 15 MPa fréquemment retenu sur pénétromètres légers de type PANDA.' },
  ]
  return <div className="space-y-4">{blocks.map((b) => (
    <Card key={b.t}><CardContent className="p-0"><div className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold">{b.t}<RefBadge kind="indic" note="Grilles du guide d’interprétation, indicatives selon le contexte local." /></div>
      <Table><TableHeader><TableRow>{b.head.map((h, i) => <TableHead key={i}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{b.rows.map((r, i) => <TableRow key={i}>{r.map((c, j) => <TableCell key={j} className="text-sm">{c}</TableCell>)}</TableRow>)}</TableBody></Table>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">{b.note}</p></CardContent></Card>))}</div>
}

function Corr() {
  const [cat, setCat] = React.useState('coh')
  const [src, setSrc] = React.useState('qc')
  const [val, setVal] = React.useState<number | null>(12)
  const L = val !== null ? gdCorr(src, val, cat) : []
  return (
    <Card><CardContent className="space-y-4 p-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Terrain"><Select value={cat} onValueChange={setCat}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(GD_CAT).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Donnée connue"><Select value={src} onValueChange={setSrc}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(GD_VARS).map(([k, v]) => <SelectItem key={k} value={k}>{v.l}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Valeur"><NumInput className="h-9 border-input text-left" value={val} decimals={3} onCommit={setVal} /></Field>
      </div>
      {val === null ? <p className="text-sm text-muted-foreground">Saisissez une valeur.</p> : !L.length ? <p className="text-sm text-muted-foreground">Le guide ne donne pas de corrélation directe pour cette combinaison.</p> : (
        <Table><TableHeader><TableRow><TableHead>Grandeur estimée</TableHead><TableHead className="text-right">Plage</TableHead><TableHead>Rapport du guide</TableHead></TableRow></TableHeader>
          <TableBody>{L.map((x, i) => <TableRow key={i}><TableCell className="font-medium">{GD_VARS[x.to].l}{x.nt && <span className="ml-1 text-xs font-normal text-muted-foreground">· {x.nt}</span>}</TableCell><TableCell className="num text-right">{fmtNum(x.lo, x.lo < 10 ? 2 : 1)}{x.hi !== x.lo ? ' à ' + fmtNum(x.hi, x.hi < 10 ? 2 : 1) : ''} {GD_VARS[x.to].u}</TableCell><TableCell className="text-sm">{x.rel}</TableCell></TableRow>)}</TableBody></Table>
      )}
      <p className="text-xs text-muted-foreground">Précaution : en sols fins saturés, les essais dynamiques (SPT, DP) peuvent surestimer la résistance par rapport au pressiomètre.</p>
    </CardContent></Card>
  )
}

function Croise() {
  const project = useProject((s) => s.project)
  const groups = React.useMemo(() => controleCroise(project), [project])
  if (!groups.length) return <EmptyState icon={<BookMarked />} title="Rien à contrôler" description="Il faut des essais « Retenus » situés dans des couches définies, avec au moins 2 valeurs par couche pour un coefficient de variation." />
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <Card key={g.name}><CardContent className="p-0"><div className="border-b px-4 py-2.5 text-sm font-semibold">{g.name}</div>
          <Table><TableHeader><TableRow><TableHead>Contrôle</TableHead><TableHead className="text-right">n</TableHead><TableHead className="text-right">Valeur</TableHead><TableHead className="text-right">CV</TableHead><TableHead>Lecture</TableHead></TableRow></TableHeader>
            <TableBody>{g.lines.map((l, i) => <TableRow key={i}><TableCell className="font-medium">{l.label}</TableCell><TableCell className="num text-right">{l.n ?? ''}</TableCell><TableCell className="num text-right">{l.val}</TableCell><TableCell className="num text-right">{l.cv != null ? fmtNum(l.cv, 0) + ' %' : ''}</TableCell><TableCell className={l.warn ? 'text-warning' : 'text-muted-foreground'}>{l.warn ? '⚠ ' : ''}{l.text}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      ))}
      <p className="text-xs text-muted-foreground">Seuils de la fiche : CV ≤ 30 % (au-delà de 40 %, subdiviser) ; qc / p*LM du guide ISO 22476 selon la famille de terrain reconnue d’après le nom de la couche ; cu ≈ Pl*/5,5.</p>
    </div>
  )
}
