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
import { openProject, saveProject } from '@/lib/actions'
import { visibleSondages } from '@/lib/useVisible'
import { CommandPalette } from '@/features/shell/CommandPalette'
import { useProject } from '@/store/project'
import { applyDensity, applyTheme, useUI } from '@/store/ui'
import { Overview } from '@/features/pages/Overview'
import { useImportPreview } from '@/lib/importFiles'
const ImportHost = React.lazy(() => import('@/features/raw/ImportHost'))
import { PageBoundary } from '@/components/PageBoundary'
import { useFichier } from '@/lib/fichierLie'

/** Pages chargées à la demande : le bundle d'entrée ne contient que la coquille et l'aperçu */
const SondagesPage = React.lazy(() => import('@/features/pages/Sondages').then((m) => ({ default: m.SondagesPage })))
const MesuresPage = React.lazy(() => import('@/features/pages/Mesures').then((m) => ({ default: m.MesuresPage })))
const CoupePage = React.lazy(() => import('@/features/pages/Coupe').then((m) => ({ default: m.CoupePage })))
const SynthesePage = React.lazy(() => import('@/features/pages/Synthese').then((m) => ({ default: m.SynthesePage })))
const PlanPage = React.lazy(() => import('@/features/pages/Plan').then((m) => ({ default: m.PlanPage })))
const ReferentielPage = React.lazy(() => import('@/features/pages/Referentiel').then((m) => ({ default: m.ReferentielPage })))
const GuidePage = React.lazy(() => import('@/features/pages/Guide').then((m) => ({ default: m.GuidePage })))
const SondesPage = React.lazy(() => import('@/features/raw/SondesPage').then((m) => ({ default: m.SondesPage })))
const ProfilsPage = React.lazy(() => import('@/features/pages/Profils').then((m) => ({ default: m.ProfilsPage })))
const PrintPage = React.lazy(() => import('@/features/pages/Print').then((m) => ({ default: m.PrintPage })))
const IsoPage = React.lazy(() => import('@/features/pages/Iso').then((m) => ({ default: m.IsoPage })))
const AgressPage = React.lazy(() => import('@/features/pages/Agress').then((m) => ({ default: m.AgressPage })))
const TerrassPage = React.lazy(() => import('@/features/pages/Terrass').then((m) => ({ default: m.TerrassPage })))
const EauPage = React.lazy(() => import('@/features/pages/Eau').then((m) => ({ default: m.EauPage })))
const BrutsPage = React.lazy(() => import('@/features/raw/BrutsPage').then((m) => ({ default: m.BrutsPage })))

export default function App() {
  const { page, theme, setCmd, cmdOpen, density, helpOpen, setHelp: setHelpOpen } = useUI(useShallow((s) => ({ page: s.page, theme: s.theme, setCmd: s.setCmd, cmdOpen: s.cmdOpen, density: s.density, helpOpen: s.helpOpen, setHelp: s.setHelp })))
  const projectName = useProject((s) => s.project.name)
  const importing = useImportPreview((s) => !!s.pending)
  React.useEffect(() => applyDensity(density), [density])
  // ouvert dans AppGeo : la synthèse géotechnique alimente son dossier de calcul (module chargé à part, après l'affichage)
  React.useEffect(() => { if (window.parent === window) return; const t = setTimeout(() => { void import('@/features/appgeo/publier').then((m) => m.demarrer()) }, 1500); return () => clearTimeout(t) }, [])
  // fermeture de l'onglet avec des modifications qui ne sont dans aucun fichier : le navigateur demande confirmation
  React.useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { const q = useProject.getState(); if (q.rev > q.exportedRev && useFichier.getState().etat !== 'actif' && q.project.sondages.length) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f)
  }, [])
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
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); void saveProject() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); void openProject() }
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

  const Page = { apercu: Overview, bruts: () => null, sondes: SondesPage, sondages: SondagesPage, mesures: MesuresPage, coupe: CoupePage, synthese: SynthesePage, plan: PlanPage, profils: ProfilsPage, print: PrintPage, guide: GuidePage, iso: IsoPage, referentiel: ReferentielPage, agress: AgressPage, terrass: TerrassPage, eau: EauPage }[page]
  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-full flex-col md:flex-row bg-background text-foreground">
        <Sidebar />
        <MobileNav />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className={page === 'bruts' ? 'flex min-h-0 flex-1 flex-col' : 'min-h-0 flex-1 overflow-y-auto scroll-thin'}>
            <PageBoundary page={page}>
              <React.Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground" role="status">Chargement…</div>}>
                {page === 'bruts' ? <div className="min-h-0 flex-1"><BrutsPage /></div> : <Page />}
              </React.Suspense>
            </PageBoundary>
          </main>
          <StatusBar />
        </div>
      </div>
      {importing && <React.Suspense fallback={null}><ImportHost /></React.Suspense>}
      <CommandPalette />
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <ConfirmHost />
      <Toaster />
    </TooltipProvider>
  )
}
