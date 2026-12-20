import { useShallow } from 'zustand/react/shallow'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { NAV } from './nav'
import { Ruler, SlidersHorizontal, Moon, FilePlus2, FlaskConical, Download } from 'lucide-react'
import { loadDemo, loadDemoCavites, newProject, saveProject } from '@/lib/actions'

export function CommandPalette() {
  const { cmdOpen, setCmd, setPage, set, theme } = useUI(useShallow((s) => ({ cmdOpen: s.cmdOpen, setCmd: s.setCmd, setPage: s.setPage, set: s.set, theme: s.theme })))
  const project = useProject((s) => s.project)
  const run = (fn: () => void) => () => { setCmd(false); fn() }
  return (
    <CommandDialog open={cmdOpen} onOpenChange={setCmd}>
      <CommandInput placeholder="Aller à une page, un sondage, une action…" />
      <CommandList>
        <CommandEmpty>Aucun résultat.</CommandEmpty>
        <CommandGroup heading="Pages">
          {NAV.flatMap((g) => g.items).map((it) => { const I = it.icon; return <CommandItem key={it.page} value={`page ${it.label} ${it.hint}`} onSelect={run(() => setPage(it.page))}><I /> {it.label}<span className="ml-auto text-xs text-muted-foreground">{it.hint}</span></CommandItem> })}
        </CommandGroup>
        {project.sondages.length > 0 && (
          <CommandGroup heading="Sondages">
            {project.sondages.map((s) => (
              <CommandItem key={s.id} value={`sondage ${s.name} ${s.grp ?? ''}`} onSelect={run(() => { useProject.getState().setActive(s.id); setPage('sondages') })}>
                <Ruler /> {s.name}<span className="ml-auto text-xs text-muted-foreground">{s.grp}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Actions">
          <CommandItem value="action nouveau projet" onSelect={run(newProject)}><FilePlus2 /> Nouveau projet vierge</CommandItem>
          <CommandItem value="action charger démonstration exemple" onSelect={run(loadDemo)}><FlaskConical /> Charger la démonstration</CommandItem>
          <CommandItem value="action charger exemple cavités forage mwd vides" onSelect={run(loadDemoCavites)}><FlaskConical /> Charger l’exemple « forages avec cavités »</CommandItem>
          <CommandItem value="action enregistrer projet fichier json" onSelect={run(() => void saveProject())}><Download /> Enregistrer le projet (fichier .json)</CommandItem>
          <CommandItem value="action seuils interprétation paramètres classes compacité" onSelect={run(() => { location.hash = '#/referentiel/seuils' })}><SlidersHorizontal /> Seuils d’interprétation des paramètres</CommandItem>
          <CommandItem value="action thème sombre clair" onSelect={run(() => set({ theme: theme === 'dark' ? 'light' : 'dark' }))}><Moon /> Basculer le thème</CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
