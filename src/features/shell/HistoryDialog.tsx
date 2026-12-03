import * as React from 'react'
import { History, RotateCcw, Download, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { normalizeProject } from '@/core/normalize'
import { download } from '@/lib/io'
import { delSnap, listSnaps, type Snap } from '@/lib/history'
import { useProject } from '@/store/project'

/** Historique des versions du projet (copies locales du navigateur) : restaurer ou exporter une version antérieure */
export function HistoryDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [snaps, setSnaps] = React.useState<Snap[] | null>(null)
  const refresh = React.useCallback(() => { listSnaps().then(setSnaps).catch(() => setSnaps([])) }, [])
  React.useEffect(() => { if (open) refresh() }, [open, refresh])
  const restore = (s: Snap) => {
    const p = normalizeProject(JSON.parse(s.json))
    if (!p) { toast.error('Version illisible'); return }
    useProject.getState().load(p) // le projet courant est lui-même copié dans l'historique avant d'être remplacé
    toast.success('Version restaurée', { description: `${s.name || 'Projet'} · ${new Date(s.t).toLocaleString('fr-FR')}. L’ancien état est conservé dans l’historique.` })
    onOpenChange(false)
  }
  const fmt = (t: number) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><History className="h-4 w-4" />Historique des versions</DialogTitle>
          <DialogDescription>Copies conservées dans ce navigateur : une toutes les 5 minutes de travail et une avant chaque remplacement du projet (20 au maximum). Elles ne remplacent pas l’export .json, à faire régulièrement.</DialogDescription></DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto scroll-thin rounded-lg border">
          {snaps === null ? <p className="p-4 text-sm text-muted-foreground">Chargement…</p> : !snaps.length ? <p className="p-6 text-center text-sm text-muted-foreground">Aucune version enregistrée pour l’instant : la première copie est faite après quelques minutes de travail.</p> : (
            <ul className="divide-y">{snaps.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1"><div className="truncate font-medium">{fmt(s.t)} <span className="font-normal text-muted-foreground">· {s.label}</span></div><div className="truncate text-xs text-muted-foreground">{s.name || 'Projet'} · {s.sondages} sondage(s) · {(s.size / 1024).toFixed(0)} ko</div></div>
                <Button size="sm" variant="outline" onClick={() => restore(s)}><RotateCcw /> Restaurer</Button>
                <Button size="icon-sm" variant="ghost" aria-label="Exporter cette version" title="Exporter cette version (.json)" onClick={() => download(s.json, `${(s.name || 'projet').replace(/[^\w-]+/g, '_')}_${new Date(s.t).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, 'application/json')}><Download /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Supprimer cette version" onClick={() => delSnap(s.id).then(refresh)}><Trash2 /></Button>
              </li>))}</ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
