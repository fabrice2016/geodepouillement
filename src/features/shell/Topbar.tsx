import { useShallow } from 'zustand/react/shallow'
import * as React from 'react'
import { ChevronLeft, ChevronRight, CircleHelp, Command as CmdIcon, Download, FileDown, FilePlus2, FileSpreadsheet, FileUp, FlaskConical, Folder, History, Moon, Redo2, Save, Sun, SunMoon, Undo2, Unlink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tip } from '@/components/ui/tooltip'
import { groupsOf } from '@/core/calc'
import { exportSynthCsv, exportXlsx } from '@/lib/io'
import { exportCopy, loadDemo, newProject, openProject, openProjectFile, saveProject } from '@/lib/actions'
import { delier, enregistrerSous, fichierSupporte, useFichier } from '@/lib/fichierLie'
import { useVisible } from '@/lib/useVisible'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { HistoryDialog } from './HistoryDialog'
import { IMPORT_FORMATS, IMPORT_LABEL, useImportAll } from './ImportAllButton'
import { PAGE_GROUP, PAGE_TITLE } from './nav'
import { setPageSlot } from '@/components/pageSlot'
import { toast } from 'sonner'

/** Pages filtrées par groupe (useVisible) : le filtre doit y être visible, sinon il agit en silence */
const WITH_CONTEXT = new Set(['sondages', 'mesures', 'coupe', 'plan', 'synthese', 'profils', 'iso'])
/** Pages centrées sur un sondage : navigation précédent / suivant */
const WITH_SONDAGE = new Set(['mesures', 'coupe']) // les pages avec leur propre liste de sondages (Sondages, Essais bruts) n'ont pas de sélecteur en double

export function Topbar() {
  const { page, theme, set, setCmd } = useUI(useShallow((s) => ({ page: s.page, theme: s.theme, set: s.set, setCmd: s.setCmd })))
  const { project, list, active, filter } = useVisible()
  const past = useProject((s) => s.past.length)
  const future = useProject((s) => s.future.length)
  const undo = useProject((s) => s.undo)
  const redo = useProject((s) => s.redo)
  const [hist, setHist] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const fic = useFichier()
  const imp = useImportAll()
  React.useEffect(() => {
    const t = setInterval(() => { const q = useProject.getState(); if (q.rev > q.exportedRev + 20 && useFichier.getState().etat !== 'actif') toast.warning('Modifications non exportées', { description: 'Pensez à enregistrer le projet (.json) : le navigateur ne garde qu’une copie locale.', id: 'export-reminder', action: { label: 'Exporter', onClick: () => void saveProject() } }) }, 15 * 60 * 1000)
    return () => clearInterval(t)
  }, [])
  const groups = groupsOf(project)
  const idx = active ? list.findIndex((s) => s.id === active.id) : -1
  const go = (d: number) => { if (!list.length) return; useProject.getState().setActive(list[(idx + d + list.length) % list.length].id) }

  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b py-1.5 print:hidden bg-background/80 px-4 backdrop-blur">
      <nav aria-label="Fil d’Ariane" className="mr-2 hidden items-center gap-1.5 whitespace-nowrap text-sm sm:flex"><span className="text-muted-foreground">{PAGE_GROUP[page]}</span><ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" /><span aria-current="page" className="font-semibold">{PAGE_TITLE[page]}</span></nav>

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
          {WITH_SONDAGE.has(page) && (
            <div className="flex items-center rounded-md border bg-card">
              <Tip label="Sondage précédent (Alt ↑)"><Button variant="ghost" size="icon-sm" onClick={() => go(-1)} aria-label="Sondage précédent"><ChevronLeft /></Button></Tip>
              <Select value={active?.id ?? ''} onValueChange={(v) => useProject.getState().setActive(v)}>
                <SelectTrigger className="h-8 w-[120px] border-0 shadow-none text-sm font-medium focus:ring-0" aria-label="Sondage actif"><SelectValue placeholder="Sondage">{active?.name}</SelectValue></SelectTrigger>
                <SelectContent>{list.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{s.grp ? <span className="ml-2 text-xs text-muted-foreground">{s.grp}</span> : null}</SelectItem>)}</SelectContent>
              </Select>
              <Tip label="Sondage suivant (Alt ↓)"><Button variant="ghost" size="icon-sm" onClick={() => go(1)} aria-label="Sondage suivant"><ChevronRight /></Button></Tip>
            </div>
          )}
        </div>
      )}

      {/* aide, sous-titre et boutons de la page (PageHeader) */}
      <div ref={setPageSlot} data-page-slot className="flex min-w-0 flex-1 items-center gap-2" />

      <div className="flex shrink-0 items-center gap-1">
        <Tip label="Rechercher (Ctrl K)"><Button variant="outline" size="sm" className="mr-1 h-8 gap-2 text-muted-foreground 2xl:w-48 2xl:justify-start" onClick={() => setCmd(true)} aria-label="Rechercher">
          <CmdIcon className="!size-3.5" /><span className="hidden 2xl:inline">Rechercher…</span><kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[11px] font-medium 2xl:inline">Ctrl K</kbd>
        </Button></Tip>
        <Tip label="Annuler (Ctrl+Z)"><Button variant="ghost" size="icon" disabled={!past} onClick={undo} aria-label="Annuler"><Undo2 /></Button></Tip>
        <Tip label="Rétablir (Ctrl+Maj+Z)"><Button variant="ghost" size="icon" disabled={!future} onClick={redo} aria-label="Rétablir"><Redo2 /></Button></Tip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="ml-1 h-8 gap-1.5"><Folder /> Fichier</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>Projet</DropdownMenuLabel>
            <DropdownMenuItem onClick={newProject}><FilePlus2 /> Nouveau projet vierge</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openProject()}><FileUp /> Ouvrir un projet… <span className="ml-auto text-xs text-muted-foreground">Ctrl O</span></DropdownMenuItem>
            <DropdownMenuItem onClick={loadDemo}><FlaskConical /> Charger la démonstration</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Enregistrer{fic.nom ? <span className="ml-1 font-normal text-muted-foreground">· {fic.nom}</span> : null}</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => void saveProject()}><Save /> {fichierSupporte ? (fic.nom ? 'Enregistrer' : 'Enregistrer sous…') : 'Enregistrer (téléchargement .json)'} <span className="ml-auto text-xs text-muted-foreground">Ctrl S</span></DropdownMenuItem>
            {fichierSupporte && fic.nom && <DropdownMenuItem onClick={() => void enregistrerSous()}><Save /> Enregistrer sous un autre fichier…</DropdownMenuItem>}
            {fichierSupporte && fic.nom && <DropdownMenuItem onClick={() => { delier(); toast.message('Fichier délié : le projet reste dans ce navigateur') }}><Unlink /> Ne plus enregistrer dans {fic.nom}</DropdownMenuItem>}
            <DropdownMenuItem onClick={() => setHist(true)}><History /> Historique des versions…</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Importer</DropdownMenuLabel>
            <DropdownMenuItem onClick={imp.open}><FileUp /> {IMPORT_LABEL}… <span className="ml-auto pl-3 text-xs text-muted-foreground">{IMPORT_FORMATS}</span></DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Exporter</DropdownMenuLabel>
            <DropdownMenuItem onClick={exportCopy}><Download /> Copie du projet (.json)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => { exportXlsx(project); toast.success('Classeur Excel exporté') }}><FileSpreadsheet /> Synthèse + mesures <span className="ml-auto text-xs text-muted-foreground">.xlsx</span></DropdownMenuItem>
            <DropdownMenuItem onClick={() => { const n = exportSynthCsv(project); toast.success(`Synthèse exportée (${n} lignes)`) }}><FileDown /> Synthèse <span className="ml-auto text-xs text-muted-foreground">.csv</span></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <HistoryDialog open={hist} onOpenChange={setHist} />
        {imp.input}
        <input ref={fileRef} id="open-project-input" type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) openProjectFile(f); e.target.value = '' }} />

        <Tip label="Raccourcis et gestes (?)"><Button variant="ghost" size="icon" aria-label="Raccourcis et aide" onClick={() => useUI.getState().setHelp(true)}><CircleHelp /></Button></Tip>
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
