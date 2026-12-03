import { useShallow } from 'zustand/react/shallow'
import { AlertTriangle, Check, CircleAlert, CircleDot, Keyboard, ShieldCheck } from 'lucide-react'
import { activeSondage, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { useQc } from '@/lib/useQc'
import { saveProject } from '@/lib/actions'
import { countRows } from '@/core/calc'
import { cn } from '@/lib/utils'
import { Tip } from '@/components/ui/tooltip'

/** Barre d'état en bas de fenêtre, comme dans une application de bureau */
export function StatusBar() {
  const project = useProject((s) => s.project)
  const save = useProject((s) => s.save)
  const rev = useProject((s) => s.rev)
  const exportedRev = useProject((s) => s.exportedRev)
  const last = useProject((s) => s.lastExport)
  const { setPage, setHelp, page } = useUI(useShallow((s) => ({ setPage: s.setPage, setHelp: s.setHelp, page: s.page })))
  const qc = useQc()
  const nErr = qc.filter((q) => q.sev === 'err').length
  const nWarn = qc.filter((q) => q.sev === 'warn').length
  const dirty = rev > exportedRev
  const sd = activeSondage(project)
  const nRows = project.sondages.reduce((n, s) => n + countRows(s), 0)
  const item = 'flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground'
  return (
    <footer className="hidden h-7 shrink-0 items-center gap-1 border-t bg-sidebar px-2 text-[11px] text-muted-foreground md:flex" aria-label="Barre d’état">
      {save === 'error' ? (
        <Tip label="Le stockage du navigateur est plein ou indisponible : exportez le projet."><button className={cn(item, 'text-destructive')} onClick={saveProject}><CircleAlert className="h-3 w-3" /> Non enregistré</button></Tip>
      ) : dirty ? (
        <Tip label="Conservé dans ce navigateur. Ctrl+S exporte le projet en .json."><button className={item} onClick={saveProject}><CircleDot className="h-3 w-3 text-warning" /> Modifications non exportées</button></Tip>
      ) : (
        <Tip label="Projet conservé dans ce navigateur"><span className={cn(item, 'hover:bg-transparent')}><Check className="h-3 w-3 text-success" /> {last ? `Exporté à ${last}` : 'Enregistré'}</span></Tip>
      )}
      <span className="mx-1 h-3.5 w-px bg-border" />
      <span className="truncate px-1.5">{project.sondages.length} sondage(s) · {project.layers.length} couche(s) · {nRows.toLocaleString('fr-FR')} mesure(s)</span>
      {sd && page !== 'apercu' && <><span className="mx-1 h-3.5 w-px bg-border" /><button className={item} onClick={() => setPage('sondages')}>Sondage actif : <b className="font-medium text-foreground">{sd.name}</b>{sd.grp ? ` · ${sd.grp}` : ''}</button></>}
      <div className="ml-auto flex items-center gap-1">
        {project.sondages.length > 0 && (
          <Tip label="Contrôles qualité : ouvrir l’aperçu"><button className={item} onClick={() => setPage('apercu')}>
            {nErr + nWarn === 0 ? <><ShieldCheck className="h-3 w-3 text-success" /> Contrôles OK{qc.length ? ` · ${qc.length} info(s)` : ''}</> : <>
              {nErr > 0 && <span className="flex items-center gap-1 text-destructive"><CircleAlert className="h-3 w-3" />{nErr}</span>}
              {nWarn > 0 && <span className="flex items-center gap-1 text-warning"><AlertTriangle className="h-3 w-3" />{nWarn}</span>}
            </>}
          </button></Tip>
        )}
        <button className={item} onClick={() => setHelp(true)}><Keyboard className="h-3 w-3" /> Raccourcis <kbd className="rounded border bg-muted px-1 text-[11px]">?</kbd></button>
      </div>
    </footer>
  )
}
