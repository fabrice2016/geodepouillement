import { GRID_HINT, gridKeyDown } from '@/lib/gridKeys'
import * as React from 'react'
import { NivellementImport } from './NivellementImport'
import { ImportAllButton } from '@/features/shell/ImportAllButton'
import { Copy, Plus, Search, Trash2, Scissors, Waves, MapPin, FolderPlus, MoreHorizontal, ArrowDownToLine, ArrowLeftRight, GripVertical, FileSpreadsheet, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useReorder } from '@/components/reorder'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { EmptyState, Field, NumInput, PageHeader, Swatch, TextInput, DateInput } from '@/components/common'
import { MiniLog } from '@/components/MiniLog'
import { EquipCard } from './EquipCard'
import { confirm } from '@/components/confirm'
import { countRows, depthMax, groupColor, groupsOf } from '@/core/calc'
import { ok } from '@/core/geocore'
import { visibleSondages, validFilter } from '@/lib/useVisible'
import { actions, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn, fmtNum } from '@/lib/utils'
import { toast } from 'sonner'
import { MapPicker } from '@/features/plan/MapPicker'
import { isGeoref, toLonLat } from '@/lib/geo'
import type { Sondage } from '@/core/types'
import { useProjetAffiche } from '@/lib/useAffiche'

export function SondagesPage() {
  const project = useProject((s) => s.project)
  const rawFilter = useUI((s) => s.groupFilter)
  const filter = validFilter(project, rawFilter) ? rawFilter : ''
  const [q, setQ] = React.useState('')
  const [groupsOpen, setGroupsOpen] = React.useState(false)
  const [nivOpen, setNivOpen] = React.useState(false)
  const list = visibleSondages(project, filter).filter((s) => !q || (s.name + (s.grp ?? '')).toLowerCase().includes(q.toLowerCase()))
  const active = project.sondages.find((s) => s.id === project.activeId) ?? project.sondages[0]

  if (!project.sondages.length)
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState icon={<MapPin />} title="Aucun sondage" description="Créez votre premier sondage, ou chargez la démonstration depuis le menu Fichier. Les sondages peuvent aussi être créés automatiquement en important leurs coupes et leurs essais.">
          <div className="flex flex-wrap justify-center gap-2"><Button onClick={() => actions.addSondage()}><Plus /> Nouveau sondage</Button><ImportAllButton className="h-auto py-1.5" /></div>
        </EmptyState>
      </div>
    )

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-b bg-card/40 lg:border-b-0 lg:border-r">
        <div className="space-y-2 p-3">
          <div className="flex gap-2">
            <div className="relative flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer…" className="h-9 pl-8" aria-label="Filtrer les sondages" /></div>
            <Button size="icon" onClick={() => { const id = actions.addSondage(undefined, filter && filter !== '__none' ? filter : undefined); toast.success('Sondage créé'); void id }} aria-label="Nouveau sondage"><Plus /></Button>
          </div>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => setGroupsOpen(true)}><FolderPlus /> Groupes & ouvrages ({groupsOf(project).length})</Button>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => setNivOpen(true)} title="Importer X, Y et cote NGF depuis un fichier Excel ou CSV (relevé du topographe)"><FileSpreadsheet /> Importer un nivellement (Excel / CSV)</Button>
          <ImportAllButton className="h-auto w-full justify-start py-1.5" />
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto scroll-thin px-2 pb-3 max-h-[40vh] lg:max-h-none">
          {list.map((s) => (
            <li key={s.id} draggable={!q && !filter} onDragStart={(e) => { e.dataTransfer.setData('text/sondage', s.id); e.dataTransfer.effectAllowed = 'move' }} onDragOver={(e) => { if (e.dataTransfer.types.includes('text/sondage')) e.preventDefault() }} onDrop={(e) => { const id = e.dataTransfer.getData('text/sondage'); if (id && id !== s.id) { e.preventDefault(); actions.moveSondage(id, s.id) } }} className="group relative">
              {!q && !filter && <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-muted-foreground/0 group-hover:text-muted-foreground" aria-hidden><GripVertical className="h-3.5 w-3.5" /></span>}
              <button onKeyDown={(e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); actions.moveSondage(s.id, e.key === 'ArrowUp' ? -1 : 1) } }} title={!q && !filter ? 'Glisser pour réordonner (ou Alt + ↑ / ↓)' : undefined} onClick={() => useProject.getState().setActive(s.id)} className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors', s.id === active?.id ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-accent')}>
                <MiniStrip sdId={s.id} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-medium"><span className="truncate">{s.name}</span>{!s.strata.length && <Badge variant="warning" className="px-1 py-0">sans strate</Badge>}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{s.grp && <><span className="h-1.5 w-1.5 rounded-full" style={{ background: groupColor(project, s.grp) }} />{s.grp} ·</>} {fmtNum(depthMax(s), 1)} m · {countRows(s)} mes.</span>
                </span>
              </button>
            </li>
          ))}
          {!list.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Aucun sondage ne correspond.</li>}
        </ul>
      </aside>
      <div className="min-h-0 overflow-y-auto scroll-thin">{active && <Detail key={active.id} id={active.id} />}</div>
      <GroupsDialog open={groupsOpen} onOpenChange={setGroupsOpen} />
      <NivellementImport open={nivOpen} onOpenChange={setNivOpen} />
    </div>
  )
}

function MiniStrip({ sdId }: { sdId: string }) {
  const project = useProjetAffiche(useProject((s) => s.project)) // couleur de la formation en mode Stratigraphie
  const sd = project.sondages.find((s) => s.id === sdId)!
  const dm = Math.max(1, depthMax(sd))
  return (
    <svg width={10} height={34} className="shrink-0 rounded-[2px] ring-1 ring-border"><rect width={10} height={34} fill="hsl(var(--muted))" />
      {sd.strata.map((t) => <rect key={t.id} width={10} y={(t.top / dm) * 34} height={Math.max(1, ((t.base - t.top) / dm) * 34)} fill={project.layers.find((l) => l.id === t.layerId)?.color ?? '#ccc'} />)}
    </svg>
  )
}

function Detail({ id }: { id: string }) {
  const project = useProject((s) => s.project)
  const setPage = useUI((s) => s.setPage)
  const sd = project.sondages.find((s) => s.id === id)!
  const groups = groupsOf(project)
  const [newGrp, setNewGrp] = React.useState('')
  const [pick, setPick] = React.useState(false)
  const lev = ok(sd.zt)
  const sorted = [...sd.strata].sort((a, b) => a.top - b.top)
  const stratOptions = [...new Set([...project.sondages.flatMap((s) => s.strata.map((t) => t.strat ?? '')), ...project.layers.map((l) => l.form ?? '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
  const ro = useReorder((tId, to) => actions.moveStratum(sd.id, tId, to))
  const nappeShown = ok(sd.nappe) ? (project.ngf && lev ? sd.zt! - sd.nappe : sd.nappe) : null
  const total = sorted.length ? Math.max(...sorted.map((t) => t.base)) : 0

  return (
    <div className="space-y-5 p-3">
      <PageHeader keepTitle title={sd.name} sub={`${fmtNum(total, 1)} m de strates · ${countRows(sd)} mesures · ${Object.keys(sd.data).length} type(s) d’essai`}
        actions={<>
          <Button variant="outline" size="sm" onClick={() => setPage('mesures')}>Mesures</Button>
          <Button variant="outline" size="sm" onClick={() => setPage('coupe')}>Coupe</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Plus d’actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => { actions.duplicateSondage(sd.id); toast.success('Sondage dupliqué (strates copiées, sans mesures)') }}><Copy /> Dupliquer</DropdownMenuItem>
              <DropdownMenuItem onClick={async () => { if (await confirm('Copier les strates vers tous les sondages ?', `Les strates de « ${sd.name} » remplaceront celles de tous les autres sondages.`, { action: 'Copier', danger: true })) { actions.copyStrataToAll(sd.id); toast.success('Strates copiées') } }}><ArrowDownToLine /> Copier les strates vers tous</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={async () => { if (await confirm(`Supprimer « ${sd.name} » ?`, 'Ses strates et toutes ses mesures seront supprimées (annulable avec Ctrl+Z).', { action: 'Supprimer', danger: true })) actions.deleteSondages([sd.id]) }}><Trash2 /> Supprimer</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-5 min-w-0">
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Identification et implantation</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Nom"><Input className="h-9" defaultValue={sd.name} key={sd.name} onBlur={(e) => e.target.value.trim() && actions.updateSondage(sd.id, { name: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></Field>
              <Field label="Groupe / ouvrage">
                <Select value={sd.grp ?? '__none'} onValueChange={(v) => { if (v === '__new') return; actions.updateSondage(sd.id, { grp: v === '__none' ? undefined : v }) }}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__none">(aucun)</SelectItem>{groups.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Nouveau groupe"><div className="flex gap-1.5"><Input className="h-9" placeholder="ex. Ouvrage F" value={newGrp} onChange={(e) => setNewGrp(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newGrp.trim()) { actions.updateSondage(sd.id, { grp: newGrp.trim() }); setNewGrp('') } }} /><Button variant="outline" size="icon" className="shrink-0" disabled={!newGrp.trim()} onClick={() => { actions.updateSondage(sd.id, { grp: newGrp.trim() }); setNewGrp('') }} aria-label="Affecter"><Plus /></Button></div></Field>
              <Field label={project.crs === 'wgs84' ? 'Longitude (°)' : 'X (m)'}><NumInput className="h-9 border-input bg-transparent text-left" value={sd.x} decimals={project.crs === 'wgs84' ? 7 : 2} onCommit={(v) => actions.updateSondage(sd.id, { x: v ?? undefined })} placeholder="auto" /></Field>
              <Field label={project.crs === 'wgs84' ? 'Latitude (°)' : 'Y (m)'}><NumInput className="h-9 border-input bg-transparent text-left" value={sd.y} decimals={project.crs === 'wgs84' ? 7 : 2} onCommit={(v) => actions.updateSondage(sd.id, { y: v ?? undefined })} placeholder="auto" /></Field>
              <Field label="Cote de tête (m NGF)"><NumInput className="h-9 border-input bg-transparent text-left" value={sd.zt} decimals={2} onCommit={(v) => actions.updateSondage(sd.id, { zt: v ?? undefined })} placeholder="non nivelé" /></Field>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
                <Button size="sm" variant="outline" disabled={!isGeoref(project.crs) && !project.planImg} onClick={() => setPick(true)}><MapPin /> Pointer sur la carte</Button>
                <span className="text-xs text-muted-foreground">{isGeoref(project.crs) || project.planImg ? 'Cliquez l’emplacement sur un fond IGN, OpenStreetMap ou sur votre plan de masse : X et Y sont renseignés.' : 'Choisissez un repère géoréférencé (Couches & paramètres › Projet) ou importez un plan de masse (Plan d’implantation).'}</span>
              </div>
            </CardContent>
          </Card>
          {pick && <MapPicker sd={sd} onClose={() => setPick(false)} />}

          {(ok(sd.lat) || ok(sd.lon) || sd.meta?.machine || sd.meta?.debut || sd.meta?.chantier || sd.meta?.contrat || sd.meta?.tubage || sd.meta?.echant || sd.data.forage?.length || Object.keys(sd.data).includes('forage')) && <ForageCard sd={sd} />}

          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><CardTitle className="flex items-center gap-2 text-base"><Waves className="h-4 w-4 text-blue-500" /> Nappe</CardTitle><CardDescription>Niveau d’eau mesuré : sert au calcul de u₀ et σ’v₀.</CardDescription></div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={project.ngf} onCheckedChange={(v) => actions.setNgf(v)} /> Saisie en m NGF</label>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label={project.ngf ? 'Niveau de la nappe (m NGF)' : 'Profondeur de la nappe (m/TN)'} hint={project.ngf && !lev ? 'Renseignez d’abord la cote de tête pour saisir en NGF.' : sd.nappe !== undefined ? `≈ ${fmtNum(project.ngf ? sd.nappe : lev ? sd.zt! - sd.nappe : null, 2)} ${project.ngf ? 'm/TN' : 'm NGF'}` : undefined}>
                <NumInput className="h-9 border-input text-left" value={nappeShown} decimals={2} disabled={project.ngf && !lev} placeholder="aucune"
                  onCommit={(v) => actions.updateSondage(sd.id, { nappe: v === null ? undefined : project.ngf && lev ? sd.zt! - v : v })} />
              </Field>
              <Field label="Date du relevé"><DateInput value={sd.nappeDate} onChange={(v) => actions.updateSondage(sd.id, { nappeDate: v })} ariaLabel="Date du relevé" /></Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div><CardTitle className="text-base">Stratigraphie</CardTitle><CardDescription>Les limites se déplacent aussi à la souris sur la <button className="underline underline-offset-2 hover:text-foreground" onClick={() => setPage('coupe')}>coupe</button>.</CardDescription></div>
                <Button size="sm" variant="outline" onClick={() => { const lid = project.layers.length ? undefined : actions.addLayer(); actions.addStratum(sd.id, lid) }}><Plus /> Strate</Button>
              </div>
            </CardHeader>
            <CardContent>
              {!project.layers.length ? (
                <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Aucune couche définie. « Strate » crée une première couche (« Couche 1 ») que vous pourrez renommer et décrire dans <button className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setPage('referentiel')}>Couches &amp; paramètres</button>.</div>
              ) : !sorted.length ? (
                <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Aucune strate : ajoutez-en une avec « Strate ».</div>
              ) : (
                <div onKeyDown={(e) => gridKeyDown(e, { addRow: () => actions.addStratum(sd.id), insertRow: (r) => { const t = sorted[r]; if (t) actions.splitStratum(sd.id, t.id, (t.top + t.base) / 2) }, deleteRow: (r) => { const t = sorted[r]; if (t) actions.deleteStratum(sd.id, t.id) } })}>
                <Table>
                  <TableHeader><TableRow><TableHead className="w-14 px-1"><span className="sr-only">Ordre</span></TableHead><TableHead>Couche</TableHead><TableHead className="min-w-40"><span className="flex items-center gap-1">Stratigraphie<DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" className="h-6 w-6" aria-label="Transférer entre lithologie et stratigraphie" title="Transférer entre lithologie et stratigraphie"><ArrowLeftRight /></Button></DropdownMenuTrigger><DropdownMenuContent align="start">{([['toStrat', 'Lithologie → stratigraphie'], ['toLitho', 'Stratigraphie → lithologie']] as const).map(([dir, lab]) => [sd.id as string | null, null].map((who) => <DropdownMenuItem key={dir + (who ?? 'all')} onSelect={() => { const n = actions.transferStrat(who, dir); toast.success(`${lab} : ${n} strate(s) modifiée(s)`, { description: (who ? 'Ce sondage.' : 'Tous les sondages du projet.') + (dir === 'toLitho' ? ' Les couches absentes du profil sont créées.' : '') + ' Ctrl+Z pour annuler.' }) }}>{lab} ({who ? 'ce sondage' : 'tous les sondages'})</DropdownMenuItem>))}</DropdownMenuContent></DropdownMenu></span></TableHead><TableHead className="w-24 text-right">Toit (m)</TableHead><TableHead className="w-24 text-right">Base (m)</TableHead><TableHead className="w-20 text-right">Ép. (m)</TableHead><TableHead className="w-20" /></TableRow></TableHeader>
                  <TableBody>
                    {sorted.map((t, i) => {
                      const prev = sorted[i - 1]
                      const gap = prev && Math.abs(prev.base - t.top) > 0.01
                      return (
                        <TableRow key={t.id} {...ro.row(t.id, i)} className={cn(gap && 'bg-warning/5', ro.row(t.id, i).className)}>
                          <TableCell className="px-1">{ro.handle(t.id, i, sorted.length, project.layers.find((l) => l.id === t.layerId)?.name ?? 'strate')}</TableCell>
                          <TableCell>
                            <Select value={t.layerId} onValueChange={(v) => actions.updateStratum(sd.id, t.id, { layerId: v })}>
                              <SelectTrigger className="h-8 border-transparent bg-transparent shadow-none hover:border-input"><SelectValue /></SelectTrigger>
                              <SelectContent>{project.layers.map((l) => <SelectItem key={l.id} value={l.id}><span className="flex items-center gap-2"><Swatch color={l.color} />{l.name}</span></SelectItem>)}</SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell><StratCell value={t.strat ?? ''} options={stratOptions} auto={project.layers.find((l) => l.id === t.layerId)?.form?.trim()} onChange={(v) => actions.updateStratum(sd.id, t.id, { strat: v })} /></TableCell>
                          <TableCell><NumInput value={t.top} onCommit={(v) => v !== null && actions.updateStratum(sd.id, t.id, { top: v })} /></TableCell>
                          <TableCell><NumInput value={t.base} onCommit={(v) => v !== null && actions.updateStratum(sd.id, t.id, { base: v })} /></TableCell>
                          <TableCell className="num text-right text-muted-foreground">{fmtNum(t.base - t.top)}</TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="icon-sm" aria-label="Scinder en deux" title="Scinder au milieu" onClick={() => actions.splitStratum(sd.id, t.id, (t.top + t.base) / 2)}><Scissors /></Button>
                            <Button variant="ghost" size="icon-sm" aria-label="Supprimer la strate" className="text-muted-foreground hover:text-destructive" onClick={() => actions.deleteStratum(sd.id, t.id)}><Trash2 /></Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
                <p className="mt-1.5 text-[11px] text-muted-foreground">{GRID_HINT.replace('insérer une ligne', 'scinder la strate')}</p>
                </div>
              )}
            </CardContent>
          </Card>
          <EquipCard sd={sd} />
        </div>
        <Card className="hidden h-fit lg:block"><CardContent className="p-3"><MiniLog sd={sd} layers={project.layers} height={360} /></CardContent></Card>
      </div>
    </div>
  )
}

/** Renseignements lus dans l'en-tête des relevés d'enregistreur (machine, dates, chantier, contrat, GPS) : modifiables, et GPS → X, Y du repère */
function ForageCard({ sd }: { sd: Sondage }) {
  const project = useProject((s) => s.project)
  const m = sd.meta ?? {}
  const geo = isGeoref(project.crs)
  const hasGps = ok(sd.lat) && ok(sd.lon)
  const placed = ok(sd.x) && ok(sd.y)
  const txt = (k: string, label: string, ph = '') => <Field label={label}><Input className="h-9" defaultValue={m[k] ?? ''} key={k + (m[k] ?? '')} placeholder={ph} onBlur={(e) => e.target.value !== (m[k] ?? '') && actions.setMeta(sd.id, k, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></Field>
  const dt = (k: string, label: string) => <Field label={label}><Input type="datetime-local" className="h-9" value={(m[k] ?? '').slice(0, 16)} onChange={(e) => actions.setMeta(sd.id, k, e.target.value)} /></Field>
  const [copyOpen, setCopyOpen] = React.useState(false)
  const ded = !hasGps && placed && geo ? toLonLat(project.crs, sd.x!, sd.y!) : null
  const apply = (crs?: string) => {
    const n = actions.applyGps(crs, true)
    n ? toast.success(`Position calculée pour ${n} sondage(s)${crs ? ' · repère du projet : Lambert-93' : ''}`) : toast.error('Aucune position GPS à convertir')
  }
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div className="space-y-1.5"><CardTitle className="text-base">Relevé de forage</CardTitle><CardDescription>Lu dans l’en-tête du fichier de l’enregistreur ; modifiable. Alimente l’en-tête des coupes et le plan.</CardDescription></div>
        {project.sondages.length > 1 && <Button size="sm" variant="outline" className="shrink-0" onClick={() => setCopyOpen(true)}><Copy /> Appliquer à d’autres sondages…</Button>}
      </CardHeader>
      <MetaCopyDialog sd={sd} open={copyOpen} onOpenChange={setCopyOpen} />
      <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {txt('machine', 'Machine')}
        {txt('chantier', 'Chantier')}
        {txt('contrat', 'Contrat')}
        {dt('debut', 'Début')}
        {dt('fin', 'Fin')}
        {m.tubage !== undefined && txt('tubage', 'Tubage')}
        {m.echant !== undefined && <div className="sm:col-span-2 lg:col-span-3">{txt('echant', 'Échantillons')}</div>}
        {m.carot !== undefined && <div className="sm:col-span-2 lg:col-span-3">{txt('carot', 'Taux de carottage')}</div>}
        <Field label="Latitude (°)"><NumInput className="h-9 border-input bg-transparent text-left" value={sd.lat} decimals={7} placeholder={ded ? `≈ ${fmtNum(ded[1], 6)} (X, Y)` : 'non lue'} onCommit={(v) => actions.updateSondage(sd.id, { lat: v ?? undefined })} /></Field>
        <Field label="Longitude (°)"><NumInput className="h-9 border-input bg-transparent text-left" value={sd.lon} decimals={7} placeholder={ded ? `≈ ${fmtNum(ded[0], 6)} (X, Y)` : 'non lue'} onCommit={(v) => actions.updateSondage(sd.id, { lon: v ?? undefined })} /></Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
          {hasGps && geo && <Button size="sm" variant="outline" onClick={() => apply()}><MapPin /> {placed ? 'Recalculer X, Y depuis le GPS' : 'Calculer X, Y depuis le GPS'}</Button>}
          {ded && <Button size="sm" variant="outline" onClick={() => { actions.gpsFromXY([sd.id]); toast.success('Latitude et longitude déduites de X, Y') }}><MapPin /> Déduire latitude et longitude de X, Y</Button>}
          {hasGps && !geo && <Button size="sm" variant="outline" onClick={() => apply('lambert93')}><MapPin /> Passer le projet en Lambert-93 et positionner</Button>}
          <span className="text-xs text-muted-foreground">{!hasGps ? (ded ? 'Aucune position GPS dans le relevé : elle peut être déduite de X, Y.' : 'Aucune position GPS dans le relevé.') : !geo ? 'Le projet est en repère local : le GPS est conservé mais X, Y ne peuvent pas être calculés.' : placed ? 'Position déjà renseignée (X, Y).' : 'X, Y sont vides : le GPS n’a pas encore été converti.'}</span>
        </div>
      </CardContent>
    </Card>
  )
}

const META_F: [string, string, boolean][] = [['machine', 'Machine', true], ['chantier', 'Chantier', true], ['contrat', 'Contrat', true], ['debut', 'Début', false], ['fin', 'Fin', false]]
/** Recopie machine, chantier, contrat (et au choix les dates) vers d'autres sondages */
function MetaCopyDialog({ sd, open, onOpenChange }: { sd: Sondage; open: boolean; onOpenChange: (o: boolean) => void }) {
  const project = useProject((s) => s.project)
  const others = project.sondages.filter((s) => s.id !== sd.id)
  const [ids, setIds] = React.useState<Set<string>>(new Set())
  const [keys, setKeys] = React.useState<Set<string>>(new Set())
  React.useEffect(() => { if (open) { setIds(new Set(others.map((s) => s.id))); setKeys(new Set(META_F.filter((f) => f[2]).map((f) => f[0]))) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const tog = (set: Set<string>, k: string, f: (s: Set<string>) => void) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); f(n) }
  const m = sd.meta ?? {}
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Appliquer le relevé de {sd.name}</DialogTitle><DialogDescription>Les champs cochés remplacent ceux des sondages choisis (un champ vide les efface).</DialogDescription></DialogHeader>
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Champs</div>
          {META_F.map(([k, l]) => <label key={k} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={keys.has(k)} onCheckedChange={() => tog(keys, k, setKeys)} /><span className="w-20">{l}</span><span className="truncate text-muted-foreground">{(k === 'debut' || k === 'fin' ? (m[k] ?? '').replace('T', ' ') : m[k]) || '(vide)'}</span></label>)}
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sondages<button className="font-medium normal-case tracking-normal text-primary hover:underline" onClick={() => setIds(ids.size === others.length ? new Set() : new Set(others.map((s) => s.id)))}>{ids.size === others.length ? 'Aucun' : 'Tous'}</button></div>
          <div className="max-h-56 overflow-y-auto scroll-thin">{others.map((s) => <label key={s.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={ids.has(s.id)} onCheckedChange={() => tog(ids, s.id, setIds)} />{s.name}</label>)}</div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!ids.size || !keys.size} onClick={() => { const n = actions.copyMeta(sd.id, [...keys], [...ids]); toast.success(`Relevé appliqué à ${n} sondage(s)`, { description: 'Ctrl+Z pour annuler' }); onOpenChange(false) }}>Appliquer à {ids.size} sondage(s)</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function GroupsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const project = useProject((s) => s.project)
  const groups = groupsOf(project)
  const [name, setName] = React.useState('')
  const [sel, setSel] = React.useState<Set<string>>(new Set())
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const [tous, setTous] = React.useState(false)
  const parNom = (a: Sondage, b: Sondage) => a.name.localeCompare(b.name, 'fr', { numeric: true })
  const libres = project.sondages.filter((s) => !s.grp)
  const affectes = project.sondages.filter((s) => s.grp).sort((a, b) => (a.grp ?? '').localeCompare(b.grp ?? '', 'fr', { numeric: true }) || parNom(a, b))
  const choix = tous ? [...libres, ...affectes] : libres
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Groupes & ouvrages</DialogTitle><DialogDescription>Un groupe filtre l’affichage et la synthèse ; il peut avoir son propre profil de sol. Renommer un groupe met à jour tous ses sondages.</DialogDescription></DialogHeader>
        <Table>
          <TableHeader><TableRow><TableHead>Nom</TableHead><TableHead className="text-right">Sondages</TableHead><TableHead>Profil de sol</TableHead><TableHead className="text-right">Niveau bas (NGF)</TableHead></TableRow></TableHeader>
          <TableBody>
            {groups.map((g) => (
              <TableRow key={g}>
                <TableCell><div className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: groupColor(project, g) }} /><TextInput value={g} onCommit={(v) => v && v !== g && actions.renameGroup(g, v)} /></div>
                  <div className="mt-1 flex flex-wrap gap-1 pl-4">
                    {project.sondages.filter((s) => s.grp === g).sort(parNom).map((s) => (
                      <span key={s.id} className="inline-flex items-center gap-0.5 rounded border bg-muted/40 py-0.5 pl-1.5 pr-0.5 text-[11px]">{s.name}
                        <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Retirer ${s.name} de ${g}`} title={`Retirer ${s.name} de l’ouvrage`} onClick={() => { actions.updateSondage(s.id, { grp: undefined }); toast.success(`${s.name} retiré de ${g}`) }}><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div></TableCell>
                <TableCell className="num text-right">{project.sondages.filter((s) => s.grp === g).length}</TableCell>
                <TableCell>
                  <Select value={project.gprof[g] ?? project.profiles[0].id} onValueChange={(v) => useProject.getState().edit((d) => { d.gprof[g] = v })}>
                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>{project.profiles.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                  </Select>
                </TableCell>
                <TableCell><NumInput value={project.gniv[g]} decimals={2} placeholder="—" onCommit={(v) => useProject.getState().edit((d) => { if (v === null) delete d.gniv[g]; else d.gniv[g] = v })} /></TableCell>
              </TableRow>
            ))}
            {!groups.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Aucun groupe pour l’instant.</TableCell></TableRow>}
          </TableBody>
        </Table>
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div className="text-sm font-medium">Affecter des sondages à un groupe</div>
            <span className="text-xs text-muted-foreground">{libres.length} restant(s) à affecter</span>
            {affectes.length > 0 && <button type="button" className="ml-auto text-xs text-primary underline-offset-2 hover:underline" onClick={() => { setTous(!tous); if (tous) setSel((x) => new Set([...x].filter((id) => libres.some((s) => s.id === id)))) }}>{tous ? 'Masquer les sondages déjà affectés' : `Montrer aussi les ${affectes.length} déjà affecté(s), pour les changer de groupe`}</button>}
          </div>
          {choix.length ? (
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto scroll-thin">
              {choix.map((s) => (
                <label key={s.id} className={cn('flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs', sel.has(s.id) && 'border-primary bg-primary/5', s.grp && 'border-dashed')}>
                  <Checkbox checked={sel.has(s.id)} onCheckedChange={() => toggle(s.id)} />{s.name}
                  {s.grp && <span className="inline-flex items-center gap-1 text-muted-foreground">· <span className="h-2 w-2 rounded-full" style={{ background: groupColor(project, s.grp) }} />{s.grp}</span>}
                </label>
              ))}
            </div>
          ) : <p className="text-xs text-muted-foreground">Tous les sondages sont affectés à un groupe.</p>}
          <div className="flex gap-2"><Input className="h-9" list="grp-list" placeholder="Groupe (existant ou nouveau)" value={name} onChange={(e) => setName(e.target.value)} />
            <datalist id="grp-list">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            <Button disabled={!sel.size} onClick={() => { sel.forEach((id) => actions.updateSondage(id, { grp: name.trim() || undefined })); toast.success(`${sel.size} sondage(s) affecté(s)`); setSel(new Set()); setName('') }}>Affecter ({sel.size})</Button></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Fermer</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const STRAT_NONE = '__none__', STRAT_NEW = '__new__'
/** Unité stratigraphique d'une strate : choix parmi celles du projet, ou saisie d'une nouvelle */
/** `auto` : formation de la couche de la strate, retenue (et affichée en grisé) tant qu'aucune unité n'est saisie pour la strate */
function StratCell({ value, options, onChange, auto }: { value: string; options: string[]; onChange: (v: string) => void; auto?: string }) {
  const [typing, setTyping] = React.useState(false)
  const list = value && !options.includes(value) ? [value, ...options] : options
  if (typing || !list.length) return <TextInput value={value} placeholder={auto || 'ex. Alluvions anciennes'} ariaLabel="Unité stratigraphique" onCommit={(v) => { onChange(v); setTyping(false) }} />
  return (
    <Select value={value || STRAT_NONE} onValueChange={(v) => (v === STRAT_NEW ? setTyping(true) : onChange(v === STRAT_NONE ? '' : v))}>
      <SelectTrigger aria-label="Unité stratigraphique" className="h-8 border-transparent bg-transparent shadow-none hover:border-input"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={STRAT_NONE}><span className="text-muted-foreground">{auto ? `${auto} (formation de la couche)` : '— aucune —'}</span></SelectItem>
        {list.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
        <SelectItem value={STRAT_NEW}>＋ Nouvelle unité…</SelectItem>
      </SelectContent>
    </Select>
  )
}
