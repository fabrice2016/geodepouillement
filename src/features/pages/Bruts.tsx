import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { normalizeProject, toLegacyJson } from '@/core/normalize'
import { useProject } from '@/store/project'
import { toast } from 'sonner'

/**
 * Espace « Essais bruts » : le moteur de dépouillement (courbes pressiométriques ISO 22476-4, CPT, SPT, MWD, étalonnage des sondes,
 * PV de laboratoire PDF, guide ISO 22476) est hébergé dans un cadre isolé et synchronisé avec le projet.
 * Protocole : ready → load ; project (à chaque modification) ; flush → flushed.
 * Le cadre reste monté une fois ouvert, pour ne rien recharger en changeant de page.
 */
/** Fichiers à transmettre au moteur (relevés d'appareils, PV de laboratoire PDF) dès qu'il est prêt */
const fileQueue: File[][] = []
export const queueView = (v: 'coupe' | 'essai') => { viewQueue.push(v); window.dispatchEvent(new Event('gd-files')) }
const viewQueue: string[] = []
export const queueFiles = (files: File[]) => { fileQueue.push(files); window.dispatchEvent(new Event('gd-files')) }

/**
 * Moteur de dépouillement d'origine, utilisé comme service invisible : imports d'appareils (.txt, .lim…) et PV de laboratoire PDF.
 * Le cadre est caché ; seules ses fenêtres (aperçu d'import) s'affichent par-dessus l'application, puis il se masque.
 */
export function EngineHost() {
  const frame = React.useRef<HTMLIFrameElement>(null)
  const state = React.useRef({ ready: false, sent: -1, busy: false })
  const [modal, setModal] = React.useState(false)
  const [loading, setLoading] = React.useState(true)

  const send = React.useCallback(() => {
    const st = useProject.getState()
    frame.current?.contentWindow?.postMessage({ gd: 'load', project: toLegacyJson(st.project), name: st.project.name, sel: st.project.activeId }, '*')
    state.current.sent = st.rev
  }, [])
  const flush = React.useCallback(() => {
    if (!state.current.ready || !fileQueue.length) return
    // le moteur repart toujours du projet courant de l'application
    if (useProject.getState().rev !== state.current.sent) send()
    viewQueue.length = 0
    while (fileQueue.length) { state.current.busy = true; frame.current?.contentWindow?.postMessage({ gd: 'files', files: fileQueue.shift() }, '*') }
  }, [send])
  React.useEffect(() => { window.addEventListener('gd-files', flush); return () => window.removeEventListener('gd-files', flush) }, [flush])
  React.useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (!frame.current || ev.source !== frame.current.contentWindow) return
      const m = ev.data || {}
      if (m.gd === 'ready') { state.current.ready = true; setLoading(false); frame.current.contentWindow?.postMessage({ gd: 'svc', on: true }, '*'); send(); setTimeout(flush, 300) }
      else if (m.gd === 'modal') setModal(!!m.open)
      else if (m.gd === 'toast') { const t = String(m.m || ''); (/impossible|erreur|aucun/i.test(t) ? toast.error : toast)(t) }
      else if (m.gd === 'project') {
        const p = normalizeProject(m.project)
        if (!p) return
        const cur = useProject.getState().project
        p.activeId = cur.activeId && p.sondages.some((s) => s.id === cur.activeId) ? cur.activeId : p.activeId
        useProject.getState().load(p, { keepHistory: true })
        state.current.sent = useProject.getState().rev
        if (state.current.busy) { state.current.busy = false; toast.success('Import terminé', { description: 'Les essais importés sont dans « Essais bruts ». Ctrl+Z pour annuler.', action: { label: 'Ouvrir', onClick: () => { location.hash = '#/bruts' } } }) }
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [send, flush])

  return (
    <>
      {loading && fileQueue.length > 0 && <div className="fixed bottom-10 right-4 z-[60] flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow"><Loader2 className="h-4 w-4 animate-spin" /> Lecture des fichiers…</div>}
      <iframe ref={frame} title="Import des relevés" aria-hidden={!modal} tabIndex={modal ? 0 : -1} src={import.meta.env.BASE_URL + 'legacy/essais-bruts.html'}
        className={modal ? 'fixed inset-0 z-[60] h-full w-full border-0' : 'pointer-events-none fixed left-0 top-0 h-px w-px border-0 opacity-0'} style={{ background: 'transparent', colorScheme: 'normal' }} />
    </>
  )
}
