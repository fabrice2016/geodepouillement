import { useShallow } from 'zustand/react/shallow'
import * as React from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'
import { HelpDialog } from '@/features/shell/HelpDialog'
import { ConfirmHost } from '@/components/confirm'
import { Sidebar, MobileNav } from '@/features/shell/Sidebar'
import { Topbar } from '@/features/shell/Topbar'
import { StatusBar } from '@/features/shell/StatusBar'
import { FLOW, PAGE_TITLE } from '@/features/shell/nav'
import { saveProject } from '@/lib/actions'
import { visibleSondages } from '@/lib/useVisible'
import { CommandPalette } from '@/features/shell/CommandPalette'
import { useProject } from '@/store/project'
import { applyDensity, applyTheme, useUI } from '@/store/ui'
import { Overview } from '@/features/pages/Overview'
import { SondagesPage } from '@/features/pages/Sondages'
import { MesuresPage } from '@/features/pages/Mesures'
import { CoupePage } from '@/features/pages/Coupe'
import { SynthesePage } from '@/features/pages/Synthese'
import { PlanPage } from '@/features/pages/Plan'
import { ReferentielPage } from '@/features/pages/Referentiel'
import { GuidePage } from '@/features/pages/Guide'
import { SondesPage } from '@/features/raw/SondesPage'
import { ProfilsPage } from '@/features/pages/Profils'
import { PrintPage } from '@/features/pages/Print'
import { IsoPage } from '@/features/pages/Iso'
import { AgressPage } from '@/features/pages/Agress'
import { BrutsHost } from '@/features/pages/Bruts'
import { BrutsPage } from '@/features/raw/BrutsPage'

export default function App() {
  const { page, theme, setCmd, cmdOpen, rawMode, density, helpOpen, setHelp: setHelpOpen } = useUI(useShallow((s) => ({ page: s.page, theme: s.theme, setCmd: s.setCmd, cmdOpen: s.cmdOpen, rawMode: s.rawMode, density: s.density, helpOpen: s.helpOpen, setHelp: s.setHelp })))
  const projectName = useProject((s) => s.project.name)
  React.useEffect(() => applyDensity(density), [density])
  React.useEffect(() => { document.title = `${PAGE_TITLE[page]} — ${projectName} — GéoDépouillement` }, [page, projectName])
  React.useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const h = () => applyTheme('system')
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [theme])
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmd(!cmdOpen) }
      else if (e.key === '?' && !typing) { setHelpOpen(true) }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? useProject.getState().redo() : useProject.getState().undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); useProject.getState().redo() }
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); document.getElementById('open-project-input')?.click() }
      else if (e.altKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code)) { const p = FLOW[+e.code.slice(5) - 1]; if (p) { e.preventDefault(); useUI.getState().setPage(p) } }
      else if (e.altKey && (e.key === 'PageDown' || e.key === 'PageUp')) { e.preventDefault(); const i = FLOW.indexOf(useUI.getState().page); useUI.getState().setPage(FLOW[(i + (e.key === 'PageDown' ? 1 : -1) + FLOW.length) % FLOW.length]) }
      else if (e.altKey && !typing && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const { project } = useProject.getState(); const list = visibleSondages(project, useUI.getState().groupFilter); if (!list.length) return
        e.preventDefault(); const i = list.findIndex((s) => s.id === project.activeId); useProject.getState().setActive(list[(Math.max(0, i) + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].id)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [cmdOpen, setCmd])

  const [visited, setVisited] = React.useState(false)
  React.useEffect(() => { if (page === 'bruts' && rawMode === 'advanced') setVisited(true) }, [page, rawMode])
  const Page = { apercu: Overview, bruts: () => null, sondes: SondesPage, sondages: SondagesPage, mesures: MesuresPage, coupe: CoupePage, synthese: SynthesePage, plan: PlanPage, profils: ProfilsPage, print: PrintPage, guide: GuidePage, iso: IsoPage, referentiel: ReferentielPage, agress: AgressPage }[page]
  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-full flex-col md:flex-row bg-background text-foreground">
        <Sidebar />
        <MobileNav />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className={page === 'bruts' ? 'flex min-h-0 flex-1 flex-col' : 'min-h-0 flex-1 overflow-y-auto scroll-thin'}>
            {page === 'bruts' && rawMode === 'advanced' && (
              <div className="flex items-center justify-between gap-3 border-b bg-background px-4 py-2">
                <p className="text-xs text-muted-foreground">Moteur complet : imports d’appareils (.txt, .lim), étalonnage des sondes, films d’essai, PV de laboratoire PDF.</p>
                <button className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-accent" onClick={() => useUI.getState().set({ rawMode: 'native' })}>← Retour aux essais</button>
              </div>
            )}
            {visited && <div className={page === 'bruts' && rawMode === 'advanced' ? 'min-h-0 flex-1' : 'hidden'}><BrutsHost visible={page === 'bruts' && rawMode === 'advanced'} /></div>}
            {page === 'bruts' ? (rawMode === 'native' ? <div className="min-h-0 flex-1"><BrutsPage /></div> : null) : <Page />}
          </main>
          <StatusBar />
        </div>
      </div>
      <CommandPalette />
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <ConfirmHost />
      <Toaster />
    </TooltipProvider>
  )
}
