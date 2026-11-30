import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { normalizeProject, toLegacyJson } from '@/core/normalize'
import { useProject } from '@/store/project'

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

export function BrutsHost({ visible }: { visible: boolean }) {
  // mode avancé (moteur complet) : le cadre reste monté pour conserver son état
  const frame = React.useRef<HTMLIFrameElement>(null)
  const state = React.useRef({ ready: false, sent: -1 })
  const [loading, setLoading] = React.useState(true)

  const send = React.useCallback(() => {
    const st = useProject.getState()
    frame.current?.contentWindow?.postMessage({ gd: 'load', project: toLegacyJson(st.project), name: st.project.name, sel: st.project.activeId }, '*')
    state.current.sent = st.rev
  }, [])

  const flush = React.useCallback(() => {
    if (!state.current.ready) return
    while (viewQueue.length) frame.current?.contentWindow?.postMessage({ gd: 'view', v: viewQueue.shift() }, '*')
    while (fileQueue.length) frame.current?.contentWindow?.postMessage({ gd: 'files', files: fileQueue.shift() }, '*')
  }, [])
  React.useEffect(() => {
    window.addEventListener('gd-files', flush)
    return () => window.removeEventListener('gd-files', flush)
  }, [flush])

  React.useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (!frame.current || ev.source !== frame.current.contentWindow) return
      const m = ev.data || {}
      if (m.gd === 'ready') { state.current.ready = true; setLoading(false); send(); setTimeout(flush, 400) }
      else if (m.gd === 'project') {
        const p = normalizeProject(m.project)
        if (!p) return
        if (m.sel && p.sondages.some((s) => s.id === m.sel)) p.activeId = m.sel
        useProject.getState().load(p, { keepHistory: true })
        state.current.sent = useProject.getState().rev
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [send, flush])

  // à l'affichage : renvoyer le projet s'il a changé côté application depuis le dernier envoi
  React.useEffect(() => {
    if (visible && state.current.ready && useProject.getState().rev !== state.current.sent) send()
  }, [visible, send])

  return (
    <div className="relative h-full w-full">
      {loading && <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-background text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement du moteur de dépouillement…</div>}
      <iframe ref={frame} title="Essais bruts" src={import.meta.env.BASE_URL + 'legacy/essais-bruts.html'} className="h-full w-full border-0 bg-white" />
    </div>
  )
}
