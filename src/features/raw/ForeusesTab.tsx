import * as React from 'react'
import { Copy, Drill, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { EmptyState, Field, NumInput } from '@/components/common'
import { confirm } from '@/components/confirm'
import { FOREUSE_CAL, FOREUSE_CST, depOf, type Essai, type Foreuse } from '@/core/raw/api'
import { foreuseActions, rawActions } from '@/store/raw'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn } from '@/lib/utils'

const ok = (v: unknown): v is number => typeof v === 'number' && isFinite(v)
const fx = (v: unknown) => (ok(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : '')

/** Onglet « Paramètres de forage » : bibliothèque des foreuses, puis étalonnage à vide de chaque forage MWD */
export function ForeusesTab() {
  const project = useProject((s) => s.project)
  const { foreuses, essais } = depOf(project)
  const [selId, setSelId] = React.useState('')
  const f = foreuses.find((x) => x.id === selId) ?? foreuses[0]
  const mwd = essais.filter((e) => e.key === 'forage')
  const used = (id: string) => mwd.filter((e) => e.foreuse === id).length
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-sm text-muted-foreground">Une foreuse porte ses constantes (section du vérin, constante du moteur, taillant, rotation), recopiées dans les forages rattachés, et un étalonnage à vide proposé par défaut. Chaque forage garde son propre étalonnage début / fin (NF EN ISO 22476‑15), modifiable dans le tableau du bas.</p>
        <Button onClick={() => setSelId(foreuseActions.add())}><Plus /> Nouvelle foreuse</Button>
      </div>
      {!foreuses.length ? (
        <EmptyState icon={<Drill />} title="Aucune foreuse" description="Créez une foreuse pour y saisir ses constantes et son étalonnage à vide, puis rattachez-y vos forages en paramètres enregistrés.">
          <Button onClick={() => setSelId(foreuseActions.add())}><Plus /> Nouvelle foreuse</Button></EmptyState>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <div className="space-y-1">
            {foreuses.map((x) => (
              <button key={x.id} onClick={() => setSelId(x.id)} className={cn('flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition', x.id === f?.id ? 'border-primary/50 bg-primary/10' : 'border-transparent hover:bg-accent')}>
                <Drill className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate font-medium">{x.nom}</span><Badge variant="secondary" title="forages rattachés">{used(x.id)}</Badge>
              </button>
            ))}
          </div>
          {f && <ForeuseEditor key={f.id} f={f} used={used(f.id)} onDeleted={() => setSelId('')} />}
        </div>
      )}
      <ForagesTable mwd={mwd} foreuses={foreuses} />
    </div>
  )
}

function ForeuseEditor({ f, used, onDeleted }: { f: Foreuse; used: number; onDeleted: () => void }) {
  const patch = (fn: (x: Foreuse) => void) => foreuseActions.patch(f.id, fn)
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3"><div className="flex flex-wrap items-start justify-between gap-2">
          <div><CardTitle className="text-base">Identité et constantes</CardTitle><CardDescription>{used ? `${used} forage(s) rattaché(s) : les constantes y sont recopiées à chaque modification.` : 'Aucun forage rattaché.'}</CardDescription></div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => foreuseActions.duplicate(f.id)}><Copy /> Dupliquer</Button>
            <Button size="sm" variant="outline" className="text-destructive" onClick={async () => { if (await confirm(`Supprimer « ${f.nom} » ?`, used ? `${used} forage(s) seront détachés ; leurs valeurs saisies sont conservées.` : 'La foreuse sera retirée de la bibliothèque.', { action: 'Supprimer', danger: true })) { foreuseActions.remove(f.id); onDeleted() } }}><Trash2 /> Supprimer</Button></div>
        </div></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nom de la foreuse"><Input className="h-9" defaultValue={f.nom} key={f.nom} onBlur={(e) => e.target.value.trim() && patch((x) => { x.nom = e.target.value.trim() })} /></Field>
          <Field label="Marque, modèle, n° de série"><Input className="h-9" defaultValue={f.modele ?? ''} key={'m' + (f.modele ?? '')} onBlur={(e) => patch((x) => { x.modele = e.target.value.trim() })} /></Field>
          <Field label="Date du dernier contrôle"><Input type="date" className="h-9" defaultValue={f.ctrl ?? ''} key={'c' + (f.ctrl ?? '')} onBlur={(e) => patch((x) => { x.ctrl = e.target.value })} /></Field>
          {FOREUSE_CST.map((c) => <Field key={c.k} label={<>{c.l} <span className="font-normal opacity-70">({c.u})</span></>}><NumInput className="h-9 border-input text-left" value={f[c.k]} decimals={c.d || 2} onCommit={(v) => patch((x) => { x[c.k] = v })} ariaLabel={c.l} /></Field>)}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-3"><div className="flex flex-wrap items-start justify-between gap-2">
          <div><CardTitle className="text-base">Étalonnage à vide par défaut</CardTitle><CardDescription>Mesures outil hors sol, avant et après forage. Proposées aux forages rattachés dont l’étalonnage est vide.</CardDescription></div>
          {used > 0 && <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => { foreuseActions.applyCal(f.id, 'vides'); toast.success('Étalonnage recopié dans les forages sans valeur') }}>Compléter les forages</Button>
            <Button size="sm" variant="outline" onClick={async () => { if (await confirm('Remplacer l’étalonnage des forages rattachés ?', `Les valeurs début / fin des ${used} forage(s) seront remplacées par celles de la foreuse (annulable par Ctrl+Z).`, { action: 'Remplacer' })) foreuseActions.applyCal(f.id, 'tout') }}>Remplacer partout</Button>
          </div>}
        </div></CardHeader>
        <CardContent>
          <Table className="max-w-lg">
            <TableHeader><TableRow><TableHead>Paramètre</TableHead><TableHead>Début de forage</TableHead><TableHead>Fin de forage</TableHead></TableRow></TableHeader>
            <TableBody>{FOREUSE_CAL.map((c) => <TableRow key={c.p}>
              <TableCell className="font-medium">{c.p} <span className="text-xs font-normal text-muted-foreground">({c.u})</span></TableCell>
              {[c.d, c.f].map((k) => <TableCell key={k} className="py-1"><NumInput className="h-8 w-24 border-input" value={f.cal?.[k]} onCommit={(v) => patch((x) => { x.cal = { ...x.cal, [k]: v } })} ariaLabel={`${c.p} ${k.endsWith('d') ? 'début' : 'fin'}`} /></TableCell>)}
            </TableRow>)}</TableBody>
          </Table>
          <Field label="Commentaire" className="mt-4"><Textarea rows={2} defaultValue={f.com} key={f.com} onBlur={(e) => patch((x) => { x.com = e.target.value })} /></Field>
        </CardContent>
      </Card>
    </div>
  )
}

/** Tableau de tous les forages MWD : foreuse rattachée et étalonnage début / fin propre à chaque forage */
function ForagesTable({ mwd, foreuses }: { mwd: Essai[]; foreuses: Foreuse[] }) {
  const sds = useProject((s) => s.project.sondages)
  const nom = (id: string) => sds.find((s) => s.id === id)?.name ?? '?'
  const open = (e: Essai) => { useUI.getState().set({ rawSel: e.id }); useUI.getState().setPage('bruts') }
  const rows = [...mwd].sort((a, b) => nom(a.sd).localeCompare(nom(b.sd), 'fr', { numeric: true }) || a.z - b.z)
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Étalonnage de chaque forage</CardTitle>
        <CardDescription>{mwd.length ? 'Valeurs à vide relevées en début et en fin de chaque forage. Une case vide reprend l’étalonnage de la foreuse si vous la rattachez.' : 'Aucun forage en paramètres enregistrés (MWD) dans le projet : importez-les dans Essais bruts.'}</CardDescription></CardHeader>
      {mwd.length > 0 && <CardContent className="overflow-x-auto scroll-thin">
        <Table>
          <TableHeader><TableRow><TableHead>Forage</TableHead><TableHead className="min-w-40">Foreuse</TableHead>
            {FOREUSE_CAL.map((c) => <TableHead key={c.p} colSpan={2} className="text-center">{c.p} <span className="font-normal">({c.u}) début / fin</span></TableHead>)}</TableRow></TableHeader>
          <TableBody>{rows.map((e) => { const fo = foreuses.find((x) => x.id === e.foreuse); return (
            <TableRow key={e.id}>
              <TableCell className="whitespace-nowrap font-medium"><button className="underline-offset-2 hover:underline" onClick={() => open(e)} title="Ouvrir le forage dans Essais bruts">{nom(e.sd)}</button></TableCell>
              <TableCell className="py-1"><Select value={e.foreuse ?? '__none'} onValueChange={(v) => foreuseActions.attach([e.id], v === '__none' ? null : v)}>
                <SelectTrigger className="h-8 text-xs" aria-label={`Foreuse de ${nom(e.sd)}`}><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="__none">— aucune —</SelectItem>{foreuses.map((x) => <SelectItem key={x.id} value={x.id}>{x.nom}</SelectItem>)}</SelectContent></Select></TableCell>
              {FOREUSE_CAL.flatMap((c) => [c.d, c.f]).map((k) => <TableCell key={k} className="px-1 py-1">
                <NumInput className="h-8 w-16 border-input" value={e.par?.[k]} placeholder={fx(fo?.cal?.[k])} onCommit={(v) => rawActions.patch(e.id, (d) => { d.par[k] = v })} ariaLabel={`${k} de ${nom(e.sd)}`} /></TableCell>)}
            </TableRow>) })}</TableBody>
        </Table>
      </CardContent>}
    </Card>
  )
}
