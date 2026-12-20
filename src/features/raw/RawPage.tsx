import { GRID_HINT, gridKeyDown } from '@/lib/gridKeys'
import { useShallow } from 'zustand/react/shallow'
import * as React from 'react'
import { ChevronRight, MoreHorizontal, Layers, Copy, FlaskConical, Info, Plus, Search, Trash2, ClipboardPaste, CheckCircle2, CheckCheck } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { EmptyState, Field, NumInput, TextInput } from '@/components/common'
import { confirm } from '@/components/confirm'
import { CAT, STATUTS, computeEssai, depOf, headline, motifsPour, type Essai, type Statut } from '@/core/raw/api'
import { paramsOf } from '@/core/catalog'
import { parseNum, splitCells } from '@/lib/io'
import { useVisible } from '@/lib/useVisible'
import { rawActions } from '@/store/raw'
import { actions, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn, fmtNum } from '@/lib/utils'
import { RawCoupe } from './RawCoupe'
import { PressioBody } from './PressioBody'
import { GenericBody } from './GenericBody'
import { OverrideBar, OverridePopover } from './Override'
import { toast } from 'sonner'

export const DOT: Record<Statut, string> = { retenu: 'bg-success', ecarte: 'bg-muted-foreground/40', revoir: 'bg-warning' }
export const PCOL = ['#2563eb', '#ea580c', '#16a34a', '#9333ea', '#dc2626']

export function RawNative() {
  const { project, list, active, filter } = useVisible()
  const { rawSel, set } = useUI(useShallow((s) => ({ rawSel: s.rawSel, set: s.set })))
  const [q, setQ] = React.useState('')
  const [stat, setStat] = React.useState<'all' | Statut>('all')
  const [typ, setTyp] = React.useState('')
  const [openSd, setOpenSd] = React.useState<Record<string, boolean>>({})
  const [newOpen, setNewOpen] = React.useState(false)
  const all = depOf(project).essais
  const sel = all.find((e) => e.id === rawSel) ?? null
  const ids = new Set(list.map((s) => s.id))
  const match = (e: Essai) => ids.has(e.sd) && (stat === 'all' || e.statut === stat) && (!typ || e.key === typ) && (!q || (CAT[e.key].label + ' ' + (CAT[e.key].short ?? '') + ' ' + e.z).toLowerCase().includes(q.toLowerCase()))
  const filtering = !!q || stat !== 'all' || !!typ
  const types = [...new Set(all.filter((e) => ids.has(e.sd)).map((e) => e.key))].sort((a, b) => CAT[a].label.localeCompare(CAT[b].label))
  const selSd = sel?.sd ?? (rawSel.startsWith('sd:') ? rawSel.slice(3) : active?.id)
  const isOpen = (id: string) => filtering || (openSd[id] ?? id === selSd)
  const flat = list.flatMap((sd) => all.filter((e) => e.sd === sd.id && match(e)).sort((a, b) => CAT[a.key].label.localeCompare(CAT[b.key].label) || a.z - b.z))
  React.useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const i = flat.findIndex((x) => x.id === rawSel)
      if (ev.altKey && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) { ev.preventDefault(); const n = flat[Math.max(0, Math.min(flat.length - 1, i + (ev.key === 'ArrowRight' ? 1 : -1)))]; if (n) set({ rawSel: n.id }) }
      else if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter' && i >= 0) { ev.preventDefault(); rawActions.patch(flat[i].id, (d) => { d.statut = 'retenu' }); const n = flat[i + 1]; if (n) set({ rawSel: n.id }); else toast.success('Dernier essai : tous les essais sont passés en revue') }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })
  const known = new Set(project.sondages.map((x) => x.id))
  const orphanIds = all.filter((e) => !known.has(e.sd)).map((e) => e.id)
  const hidden = { grp: all.filter((e) => known.has(e.sd) && !ids.has(e.sd)).length, orphan: orphanIds.length, orphanIds }
  const counts = { retenu: all.filter((e) => e.statut === 'retenu').length, revoir: all.filter((e) => e.statut === 'revoir').length, ecarte: all.filter((e) => e.statut === 'ecarte').length }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-[310px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-b bg-card/40 md:border-b-0 md:border-r">
        <div className="space-y-2 p-3">
          <div className="flex gap-2">
            <div className="relative flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="h-9 pl-8" aria-label="Filtrer les essais" placeholder="Filtrer les essais…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <Button size="icon" variant="outline" onClick={() => setNewOpen(true)} aria-label="Nouvel essai" title="Nouvel essai"><Plus /></Button>
          </div>
          <ToggleGroup type="single" value={stat} onValueChange={(v) => setStat((v || 'all') as any)} className="w-full">
            <ToggleGroupItem value="all" className="flex-1">Tous {all.length}</ToggleGroupItem>
            <ToggleGroupItem value="revoir" className="flex-1">À revoir {counts.revoir}</ToggleGroupItem>
            <ToggleGroupItem value="retenu" className="flex-1">Retenus {counts.retenu}</ToggleGroupItem>
          </ToggleGroup>
          {(() => { const todo = all.filter((e) => ids.has(e.sd) && e.statut === 'revoir' && match(e)); return todo.length > 0 && (
            <Button size="sm" variant="outline" className="w-full" onClick={() => { rawActions.retainMany(todo.map((e) => e.id)); toast.success(`${todo.length} essai(s) retenu(s)${counts.ecarte ? ' · les essais écartés restent écartés' : ''}`) }}><CheckCheck /> Retenir tous les essais à revoir ({todo.length})</Button>
          ) })()}
          <div className="flex items-center gap-2">
            <Select value={typ || '__all'} onValueChange={(v) => setTyp(v === '__all' ? '' : v)}><SelectTrigger className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="__all">Tous les types d’essai</SelectItem>{types.map((k) => <SelectItem key={k} value={k}>{CAT[k].label} ({all.filter((e) => e.key === k && ids.has(e.sd)).length})</SelectItem>)}</SelectContent></Select>
            {!filtering && <Button variant="ghost" size="xs" className="shrink-0 text-muted-foreground" onClick={() => { const anyOpen = list.some((sd) => isOpen(sd.id)); setOpenSd(Object.fromEntries(list.map((sd) => [sd.id, !anyOpen]))) }}>{list.some((sd) => isOpen(sd.id)) ? 'Tout replier' : 'Tout déplier'}</Button>}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto scroll-thin px-2 pb-3 max-h-60 md:max-h-none">
          {hidden.grp > 0 && <div className="mx-1 mb-2 flex items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-foreground"><span>{hidden.grp} essai(s) masqué(s) par le filtre de groupe « {filter === '__none' ? 'Sans groupe' : filter} »</span><Button size="xs" variant="outline" onClick={() => useUI.getState().set({ groupFilter: '' })}>Tout afficher</Button></div>}
          {hidden.orphan > 0 && <div className="mx-1 mb-2 flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-foreground"><span>{hidden.orphan} essai(s) rattaché(s) à un sondage supprimé</span><Button size="xs" variant="outline" onClick={() => { const sid = actions.addSondage('Récupérés'); rawActions.reattach(hidden.orphanIds, sid) }}>Rattacher à un sondage</Button></div>}
          {list.map((sd) => {
            const es = all.filter((e) => e.sd === sd.id && match(e)).sort((a, b) => CAT[a.key].label.localeCompare(CAT[b.key].label) || a.z - b.z)
            if (!es.length && filtering) return null
            const open = isOpen(sd.id)
            const nRev = es.filter((e) => e.statut === 'revoir').length
            const byType: [string, Essai[]][] = []
            es.forEach((e) => { const g = byType[byType.length - 1]; if (g && g[0] === e.key) g[1].push(e); else byType.push([e.key, [e]]) })
            return (
              <div key={sd.id} className="mb-1">
                <div className={cn('group flex items-center gap-1 rounded-md pr-1 hover:bg-accent/60', sd.id === selSd && 'bg-accent/40')}>
                  <button className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1.5 text-left" onClick={() => setOpenSd((o) => ({ ...o, [sd.id]: !open }))} aria-expanded={open}>
                    <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
                    <span className="text-sm font-semibold">{sd.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{sd.grp}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      {nRev > 0 && <span className="rounded bg-warning/15 px-1.5 text-[11px] font-medium text-warning" title="Essais à revoir">{nRev}</span>}
                      <span className="text-[11px] tabular-nums text-muted-foreground">{es.length}</span>
                    </span>
                  </button>
                  <Button variant="ghost" size="icon-sm" className={cn('h-7 w-7', rawSel === 'sd:' + sd.id ? 'text-primary' : 'text-muted-foreground')} title="Coupe de tous les essais du sondage" aria-label={`Coupe des essais de ${sd.name}`} onClick={() => { set({ rawSel: 'sd:' + sd.id }); setOpenSd((o) => ({ ...o, [sd.id]: true })) }}><Layers /></Button>
                  <Button variant="ghost" size="icon-sm" className="h-7 w-7 text-muted-foreground" aria-label={`Ajouter un essai à ${sd.name}`} title="Nouvel essai dans ce sondage" onClick={() => { useProject_set(sd.id); setNewOpen(true) }}><Plus /></Button>
                </div>
                {open && (
                  <div className="ml-3 border-l pl-1.5">
                    {byType.map(([k, rows]) => (
                      <div key={k} className="py-0.5">
                        <div className="truncate px-1.5 pt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{CAT[k].short || CAT[k].label} <span className="font-normal normal-case">· {rows.length}</span></div>
                        {rows.map((e) => (
                          <button key={e.id} onClick={() => set({ rawSel: e.id })} title={`${CAT[e.key].label} · ${fmtNum(e.z, 2)} m · ${STATUTS[e.statut]}`} className={cn('flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[13px] transition-colors', e.id === rawSel ? 'bg-primary/10 text-foreground' : 'hover:bg-accent')}>
                            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[e.statut])} />
                            <span className="num w-14 shrink-0 text-right text-xs">{fmtNum(e.z, 2)} m</span>
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{headline(project, e)}</span>
                          </button>
                        ))}
                      </div>
                    ))}
                    {!es.length && <div className="px-2 py-1 text-xs text-muted-foreground">Aucun essai.</div>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </aside>
      <div className="min-h-0 overflow-y-auto scroll-thin">
        {rawSel.startsWith('sd:') && project.sondages.some((x) => 'sd:' + x.id === rawSel) ? <RawCoupe key={rawSel} sdId={rawSel.slice(3)} onOpen={(id) => set({ rawSel: id })} onNew={() => setNewOpen(true)} /> : sel ? <EssaiView key={sel.id} id={sel.id} /> : (
          <div className="mx-auto max-w-2xl p-6"><EmptyState icon={<FlaskConical />} title={all.length ? 'Choisissez un essai' : 'Aucun essai brut'} description={all.length ? 'Sélectionnez un essai dans la liste (relevés, paramètres, résultats), ou cliquez le nom d’un sondage pour voir la coupe de tous ses essais.' : project.sondages.length ? 'Créez un essai (pressiomètre, SPT, laboratoire…) ou importez vos relevés et PV PDF (bouton « Importer ») ; les essais retenus alimentent automatiquement les mesures.' : 'Le projet n’a pas encore de sondage : « Nouvel essai » le crée en même temps que l’essai. Vous pouvez aussi importer vos relevés et PV PDF (bouton « Importer »), les sondages sont alors créés d’après les fichiers.'}>
            <Button onClick={() => setNewOpen(true)}><Plus /> Nouvel essai</Button></EmptyState></div>
        )}
      </div>
      <NewDialog open={newOpen} onOpenChange={setNewOpen} defaultSd={active?.id} />
    </div>
  )
}
const useProject_set = (id: string) => { import('@/store/project').then((m) => m.useProject.getState().setActive(id)) }

function NewDialog({ open, onOpenChange, defaultSd }: { open: boolean; onOpenChange: (o: boolean) => void; defaultSd?: string }) {
  const { project } = useVisible()
  const [key, setKey] = React.useState('pressio')
  const [sd, setSd] = React.useState(defaultSd ?? '')
  const [z, setZ] = React.useState<number | null>(1)
  const NEW = '__new'
  const nextName = `SP${String(project.sondages.length + 1).padStart(2, '0')}`
  const [newName, setNewName] = React.useState(nextName)
  React.useEffect(() => { if (open) { setSd(project.sondages.length ? (project.activeId ?? defaultSd ?? project.sondages[0].id) : NEW); setNewName(nextName) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const taken = sd === NEW && project.sondages.some((s) => s.name.trim().toLowerCase() === newName.trim().toLowerCase())
  const create = () => {
    const sid = sd === NEW ? actions.addSondage(newName.trim() || nextName) : sd
    const id = rawActions.add(key, sid, z ?? 0)
    useUI.getState().set({ rawSel: id })
    if (sd === NEW) toast.success(`Sondage ${newName.trim() || nextName} créé avec l’essai`)
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nouvel essai</DialogTitle><DialogDescription>Les paramètres et l’étalonnage du dernier essai du même type dans ce sondage sont repris.</DialogDescription></DialogHeader>
        <div className="grid gap-4">
          <Field label="Type d’essai"><Select value={key} onValueChange={setKey}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.values(CAT).map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Sondage"><Select value={sd} onValueChange={setSd}><SelectTrigger aria-label="Sondage"><SelectValue /></SelectTrigger><SelectContent>{project.sondages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}<SelectItem value={NEW}>+ Nouveau sondage…</SelectItem></SelectContent></Select></Field>
          {sd === NEW && <Field label="Nom du nouveau sondage"><Input value={newName} onChange={(ev) => setNewName(ev.target.value)} aria-label="Nom du nouveau sondage" aria-invalid={taken} autoFocus />{taken && <p className="mt-1 text-xs text-destructive">Ce nom existe déjà : choisissez-le dans la liste ou donnez un autre nom.</p>}</Field>}
          <Field label="Profondeur (m)"><NumInput className="h-9 border-input text-left" value={z} onCommit={setZ} /></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button disabled={!sd || z === null || taken} onClick={create}>{sd === NEW ? 'Créer le sondage et l’essai' : 'Créer'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EssaiView({ id }: { id: string }) {
  const { project } = useVisible()
  const e = depOf(project).essais.find((x) => x.id === id)!
  const C = CAT[e.key]
  const R = computeEssai(project, e)
  const sd = project.sondages.find((s) => s.id === e.sd)
  // le sondage de l'essai devient le sondage actif (barre d'état, coupe, mesures)
  React.useEffect(() => { if (e && useProject.getState().project.activeId !== e.sd) useProject.getState().setActive(e.sd) }, [e?.sd]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">{C.label} <span className="font-normal text-muted-foreground">· {sd?.name} · {fmtNum(e.z, 2)} m</span></h1>
          <p className="text-xs text-muted-foreground">{C.norme}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" value={e.statut} onValueChange={(v) => v && rawActions.patch(e.id, (d) => { d.statut = v as Statut; if (v === 'retenu') delete d.motif })} aria-label="Statut de l’essai">
            {(Object.keys(STATUTS) as Statut[]).map((s) => <ToggleGroupItem key={s} value={s} className={cn(s === 'retenu' && 'data-[state=on]:text-success', s === 'revoir' && 'data-[state=on]:text-warning')}><span className={cn('h-1.5 w-1.5 rounded-full', DOT[s])} />{STATUTS[s]}</ToggleGroupItem>)}
          </ToggleGroup>
          <Button size="sm" onClick={() => { rawActions.patch(e.id, (d) => { d.statut = 'retenu' }); const all = depOf(project).essais.filter((x) => x.sd === e.sd).sort((a, b) => a.key.localeCompare(b.key) || a.z - b.z); const nx = all.slice(all.findIndex((x) => x.id === e.id) + 1).find((x) => x.statut === 'revoir'); if (nx) useUI.getState().set({ rawSel: nx.id }); else toast.success('Plus d’essai à revoir dans ce sondage') }}><CheckCircle2 /> Retenir et suivant</Button>
          <OverridePopover e={e} R={R} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Autres actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => { const n = rawActions.duplicate(e.id); if (n) useUI.getState().set({ rawSel: n }) }}><Copy /> Dupliquer l’essai</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={async () => { if (await confirm('Supprimer cet essai ?', 'Ses relevés et les mesures qui en découlent seront supprimés (annulable avec Ctrl+Z).', { action: 'Supprimer', danger: true })) { rawActions.remove(e.id); useUI.getState().set({ rawSel: '' }) } }}><Trash2 /> Supprimer l’essai</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Sondage<Select value={e.sd} onValueChange={(v) => rawActions.patch(e.id, (d) => { d.sd = v })}><SelectTrigger className="h-8 w-28 text-sm text-foreground"><SelectValue /></SelectTrigger><SelectContent>{project.sondages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Profondeur<NumInput className="h-8 w-20 border-input text-left text-sm text-foreground" value={e.z} decimals={3} onCommit={(v) => v !== null && rawActions.patch(e.id, (d) => { d.z = v })} />m</label>
        {e.statut !== 'retenu' && <label className="flex min-w-56 items-center gap-1.5 text-xs text-muted-foreground" title="Pourquoi l’essai est écarté ou à revoir : repris dans les synthèses exportées">Motif
          <input key={e.id + (e.motif ?? '')} list={`motifs-${e.key}`} defaultValue={e.motif ?? ''} placeholder="choisir ou saisir…" aria-label="Motif de l’écart"
            className={cn('h-8 w-56 rounded-md border bg-transparent px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring', !e.motif ? 'border-warning' : 'border-input')}
            onBlur={(ev) => { const m = ev.target.value.trim(); if (m !== (e.motif ?? '')) rawActions.patch(e.id, (d) => { if (m) d.motif = m; else delete d.motif }, false) }}
            onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur() }} />
          <datalist id={`motifs-${e.key}`}>{motifsPour(e.key).map((m) => <option key={m} value={m} />)}</datalist></label>}
        {Array.isArray(e.exclP) && e.exclP.length > 0 && <span className="text-xs text-muted-foreground">Paramètres écartés seuls : {e.exclP.map((id: string) => `${paramsOf(e.key)?.find((q) => q.id === id)?.l ?? id}${e.motifP?.[id] ? ` (${e.motifP[id]})` : ''}`).join(', ')}</span>}
        <label className="flex min-w-48 flex-1 items-center gap-1.5 text-xs text-muted-foreground">Commentaire<TextInput className="h-8 border-input text-sm text-foreground" value={e.com} placeholder="Observation, justification du statut…" onCommit={(v) => rawActions.patch(e.id, (d) => { d.com = v }, false)} /></label>
      </div>

      <OverrideBar e={e} R={R} />
      {e.key === 'pressio' ? <PressioBody e={e} R={R} /> : <GenericBody e={e} R={R} />}
    </div>
  )
}

/* ---------------------------------------------------------------- relevés */
export const condOk = (e: Essai, si?: Record<string, string>) => !si || Object.entries(si).every(([k, v]) => String(e.par?.[k]) === String(v))
export function Releves({ e }: { e: Essai }) {
  const C = CAT[e.key]
  const [paste, setPaste] = React.useState('')
  const [open, setOpen] = React.useState(false)
  if (!C.brut) return <EmptyState icon={<Info />} title="Pas de relevés pour cet essai" description="Les valeurs de cet essai se saisissent dans l’onglet Paramètres." />
  if (!condOk(e, C.brut.si)) return <EmptyState icon={<Info />} title="Relevés non utilisés avec ce réglage" description="Ils ne servent pas pour la méthode choisie dans Paramètres." />
  const cols = C.brut.cols.filter((c) => !c.procs || c.procs.includes(e.par.proc ?? 'A'))
  const doPaste = (replace: boolean) => {
    const rows = paste.split(/\r?\n/).filter((l) => l.trim()).map(splitCells)
    const start = rows.length && rows[0].every((c) => parseNum(c) === null) ? 1 : 0
    const parsed = rows.slice(start).map((r) => { const o: Record<string, number | null> = {}; cols.forEach((c, i) => { o[c.k] = parseNum(r[i] ?? '') }); return o }).filter((o) => Object.values(o).some((v) => v !== null))
    if (!parsed.length) { toast.error('Rien à coller'); return }
    rawActions.patch(e.id, (d) => { d.brut = replace ? (parsed as any) : ([...d.brut, ...parsed] as any) })
    toast.success(`${parsed.length} ligne(s) ${replace ? 'importée(s)' : 'ajoutée(s)'}`); setPaste(''); setOpen(false)
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => rawActions.patch(e.id, (d) => { d.brut.push(Object.fromEntries(cols.map((c) => [c.k, null])) as any) })}><Plus /> Ligne</Button>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild><Button size="sm" variant="outline"><ClipboardPaste /> Coller depuis Excel</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-[420px]"><p className="mb-2 text-xs text-muted-foreground">Colonnes attendues, dans l’ordre : <b>{cols.map((c) => c.l).join(' · ')}</b></p>
            <Textarea rows={6} value={paste} onChange={(ev) => setPaste(ev.target.value)} className="font-mono text-xs" placeholder="Collez ici…" />
            <div className="mt-2 flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => doPaste(false)}>Ajouter</Button><Button size="sm" onClick={() => doPaste(true)}>Remplacer</Button></div></PopoverContent>
        </Popover>
        {e.brut.length > 0 && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => rawActions.patch(e.id, (d) => { d.brut = [] })}><Trash2 /> Tout effacer</Button>}
      </div>
      <div className="max-h-[520px] overflow-auto rounded-lg border scroll-thin" onKeyDown={(ev) => gridKeyDown(ev, {
        addRow: () => rawActions.patch(e.id, (d) => { d.brut.push(Object.fromEntries(cols.map((c) => [c.k, null])) as any) }),
        insertRow: (r) => rawActions.patch(e.id, (d) => { d.brut.splice(r + 1, 0, Object.fromEntries(cols.map((c) => [c.k, null])) as any) }),
        deleteRow: (r) => rawActions.patch(e.id, (d) => { d.brut.splice(r, 1) }),
      })}>
        <Table>
          <TableHeader className="sticky top-0 bg-card"><TableRow><TableHead className="w-10">#</TableHead>{cols.map((c) => <TableHead key={c.k} className="min-w-[84px] text-right">{c.l}{c.u && <span className="ml-1 opacity-60">{c.u === 'unité P' ? e.par.unitP : c.u}</span>}</TableHead>)}{e.key === 'boite' && <><TableHead className="text-center">Exclure du calcul</TableHead><TableHead>Motif (obligatoire)</TableHead></>}<TableHead className="w-10" /></TableRow></TableHeader>
          <TableBody>
            {e.brut.map((r, i) => (
              <TableRow key={i}><TableCell className="num text-xs text-muted-foreground">{i + 1}</TableCell>
                {cols.map((c) => <TableCell key={c.k} className="py-0.5"><NumInput value={r[c.k]} decimals={4} onCommit={(v) => rawActions.patch(e.id, (d) => { d.brut[i][c.k] = v })} /></TableCell>)}
                {e.key === 'boite' && <><TableCell className="py-0.5 text-center"><input type="checkbox" aria-label={`Exclure l’éprouvette ${i + 1} du calcul`} checked={!!(r as any).excl} onChange={(ev) => rawActions.patch(e.id, (d) => { (d.brut[i] as any).excl = ev.target.checked ? 1 : 0 })} /></TableCell><TableCell className="py-0.5"><input className="h-8 w-56 rounded-md border bg-transparent px-2 text-sm disabled:opacity-50" disabled={!(r as any).excl} placeholder="ex. résultat aberrant, éprouvette défectueuse…" defaultValue={(r as any).motif ?? ''} onBlur={(ev) => rawActions.patch(e.id, (d) => { (d.brut[i] as any).motif = ev.target.value }, false)} /></TableCell></>}
                <TableCell className="py-0.5"><Button variant="ghost" size="icon-sm" aria-label="Supprimer la ligne" className="text-muted-foreground hover:text-destructive" onClick={() => rawActions.patch(e.id, (d) => { d.brut.splice(i, 1) })}><Trash2 /></Button></TableCell></TableRow>
            ))}
            {!e.brut.length && <TableRow><TableCell colSpan={cols.length + 4} className="py-8 text-center text-muted-foreground">Aucune ligne. Ajoutez-en ou collez un tableau.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {e.brut.length > 0 && <p className="text-[11px] text-muted-foreground">{GRID_HINT}</p>}
    </div>
  )
}

/* ---------------------------------------------------------------- paramètres */
export function ChampInput({ e, c, scope }: { e: Essai; c: import('@/core/raw/api').Champ; scope: 'par' | 'calib' }) {
  const val = e[scope]?.[c.k]
  const set = (v: any) => rawActions.patch(e.id, (d) => { (d[scope] as any)[c.k] = v })
  return (
    <Field label={<>{c.l}{c.u ? <span className="font-normal opacity-70"> ({c.u})</span> : null}</>} hint={c.help}>
      {c.opts ? (
        <Select value={String(val ?? c.def)} onValueChange={(v) => set(v)}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(c.opts).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
      ) : (
        <NumInput className="h-9 border-input text-left" value={typeof val === 'number' ? val : parseNum(String(val ?? ''))} decimals={4} placeholder="—" onCommit={(v) => set(v)} />
      )}
    </Field>
  )
}
