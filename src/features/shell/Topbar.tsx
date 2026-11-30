import * as React from 'react'
import { ChevronLeft, ChevronRight, Command as CmdIcon, Download, FileDown, FilePlus2, FileSpreadsheet, FileUp, FlaskConical, Folder, Moon, Redo2, Sun, SunMoon, Undo2, Check, CircleAlert, Cloud } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import { groupsOf } from '@/core/calc'
import { exportSynthCsv, exportXlsx } from '@/lib/io'
import { importRawFiles, loadDemo, newProject, openProjectFile, saveProject } from '@/lib/actions'
import { useVisible } from '@/lib/useVisible'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { PAGE_TITLE } from './nav'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const WITH_CONTEXT = new Set(['sondages', 'mesures', 'coupe', 'plan', 'synthese'])

export function Topbar() {
  const { page, theme, set, setCmd } = useUI()
  const { project, list, active, filter } = useVisible()
  const past = useProject((s) => s.past.length)
  const future = useProject((s) => s.future.length)
  const undo = useProject((s) => s.undo)
  const redo = useProject((s) => s.redo)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const rawRef = React.useRef<HTMLInputElement>(null)
  const groups = groupsOf(project)
  const idx = active ? list.findIndex((s) => s.id === active.id) : -1
  const go = (d: number) => { if (!list.length) return; useProject.getState().setActive(list[(idx + d + list.length) % list.length].id) }

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur">
      <h2 className="mr-2 hidden text-sm font-semibold sm:block">{PAGE_TITLE[page]}</h2>

      {WITH_CONTEXT.has(page) && project.sondages.length > 0 && (
        <div className="flex items-center gap-1.5">
          {groups.length > 0 && (
            <Select value={filter || '__all'} onValueChange={(v) => set({ groupFilter: v === '__all' ? '' : v })}>
              <SelectTrigger className="h-8 w-[150px] text-xs" aria-label="Filtrer par groupe"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all">Tous les groupes</SelectItem>
                {groups.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                {project.sondages.some((s) => !s.grp) && <SelectItem value="__none">(sans groupe)</SelectItem>}
              </SelectContent>
            </Select>
          )}
          {page !== 'synthese' && page !== 'plan' && (
            <div className="flex items-center rounded-md border bg-card">
              <Tip label="Sondage précédent"><Button variant="ghost" size="icon-sm" onClick={() => go(-1)} aria-label="Sondage précédent"><ChevronLeft /></Button></Tip>
              <Select value={active?.id ?? ''} onValueChange={(v) => useProject.getState().setActive(v)}>
                <SelectTrigger className="h-8 w-[130px] border-0 shadow-none text-sm font-medium focus:ring-0" aria-label="Sondage actif"><SelectValue placeholder="Sondage" /></SelectTrigger>
                <SelectContent>{list.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{s.grp ? <span className="ml-2 text-xs text-muted-foreground">{s.grp}</span> : null}</SelectItem>)}</SelectContent>
              </Select>
              <Tip label="Sondage suivant"><Button variant="ghost" size="icon-sm" onClick={() => go(1)} aria-label="Sondage suivant"><ChevronRight /></Button></Tip>
            </div>
          )}
        </div>
      )}

      <div className="ml-auto flex items-center gap-1">
        <Button variant="outline" size="sm" className="mr-1 hidden h-8 w-48 justify-start gap-2 text-muted-foreground lg:flex" onClick={() => setCmd(true)}>
          <CmdIcon className="!size-3.5" /> Rechercher… <kbd className="ml-auto rounded border bg-muted px-1.5 text-[10px] font-medium">Ctrl K</kbd>
        </Button>
        <Tip label="Annuler (Ctrl+Z)"><Button variant="ghost" size="icon" disabled={!past} onClick={undo} aria-label="Annuler"><Undo2 /></Button></Tip>
        <Tip label="Rétablir (Ctrl+Maj+Z)"><Button variant="ghost" size="icon" disabled={!future} onClick={redo} aria-label="Rétablir"><Redo2 /></Button></Tip>
        <SaveStatus />

        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="ml-1 h-8 gap-1.5"><Folder /> Fichier</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>Projet</DropdownMenuLabel>
            <DropdownMenuItem onClick={newProject}><FilePlus2 /> Nouveau projet vierge</DropdownMenuItem>
            <DropdownMenuItem onClick={() => fileRef.current?.click()}><FileUp /> Ouvrir un projet… <span className="ml-auto text-xs text-muted-foreground">.json</span></DropdownMenuItem>
            <DropdownMenuItem onClick={loadDemo}><FlaskConical /> Charger la démonstration</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Importer des relevés</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => rawRef.current?.click()}><FileUp /> Relevés d’appareil, PV PDF… <span className="ml-auto text-xs text-muted-foreground">.pdf .lim .txt</span></DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Exporter</DropdownMenuLabel>
            <DropdownMenuItem onClick={saveProject}><Download /> Projet complet <span className="ml-auto text-xs text-muted-foreground">.json</span></DropdownMenuItem>
            <DropdownMenuItem onClick={() => { exportXlsx(project); toast.success('Classeur Excel exporté') }}><FileSpreadsheet /> Synthèse + mesures <span className="ml-auto text-xs text-muted-foreground">.xlsx</span></DropdownMenuItem>
            <DropdownMenuItem onClick={() => { const n = exportSynthCsv(project); toast.success(`Synthèse exportée (${n} lignes)`) }}><FileDown /> Synthèse <span className="ml-auto text-xs text-muted-foreground">.csv</span></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <input ref={rawRef} type="file" multiple accept=".pdf,.txt,.lim,.bor,.csv,.tsv,text/plain,application/pdf" hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) importRawFiles(f); e.target.value = '' }} />
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) openProjectFile(f); e.target.value = '' }} />

        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Thème">{theme === 'dark' ? <Moon /> : theme === 'light' ? <Sun /> : <SunMoon />}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => set({ theme: 'light' })}><Sun /> Clair</DropdownMenuItem>
            <DropdownMenuItem onClick={() => set({ theme: 'dark' })}><Moon /> Sombre</DropdownMenuItem>
            <DropdownMenuItem onClick={() => set({ theme: 'system' })}><SunMoon /> Système</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Densité</DropdownMenuLabel>
            {(['compact', 'confort', 'tactile'] as const).map((d) => <DropdownMenuItem key={d} onClick={() => set({ density: d })}>{d === 'compact' ? 'Compact (bureau)' : d === 'confort' ? 'Confort' : 'Tactile (terrain, gants)'}{useUI.getState().density === d ? ' ✓' : ''}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}

function SaveStatus() {
  const save = useProject((s) => s.save)
  const last = useProject((s) => s.lastExport)
  const map = {
    idle: { icon: Cloud, label: 'Prêt', cls: 'text-muted-foreground' },
    local: { icon: Check, label: 'Enregistré (navigateur)', cls: 'text-success' },
    exported: { icon: Check, label: `Exporté ${last}`, cls: 'text-success' },
    error: { icon: CircleAlert, label: 'Non enregistré', cls: 'text-destructive' },
  }[save]
  const Icon = map.icon
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className={cn('ml-1 hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs hover:bg-accent xl:flex', map.cls)}><Icon className="h-3.5 w-3.5" />{map.label}</button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 text-sm">
        <p className="font-medium">Sauvegarde</p>
        <p className="mt-1 text-muted-foreground">Vos modifications sont conservées automatiquement dans ce navigateur uniquement, pas dans un fichier. Exportez le projet en <b>.json</b> pour le sauvegarder, le partager ou le rouvrir ailleurs.</p>
        <Button size="sm" className="mt-3" onClick={saveProject}><Download /> Exporter le projet</Button>
      </PopoverContent>
    </Popover>
  )
}
