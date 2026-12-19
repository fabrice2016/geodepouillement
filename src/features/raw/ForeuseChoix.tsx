import { Drill } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { depOf, type Essai } from '@/core/raw/api'
import { foreuseActions } from '@/store/raw'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'

/** Foreuse d'un forage MWD : ses constantes et son étalonnage par défaut alimentent les paramètres ci-dessous */
export function ForeuseChoix({ e }: { e: Essai }) {
  const foreuses = useProject((s) => depOf(s.project).foreuses)
  const go = () => { useUI.getState().set({ etalTab: 'forage' }); useUI.getState().setPage('sondes') }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/40 p-2 text-sm">
      <Drill className="h-4 w-4 text-muted-foreground" /><span className="font-medium">Foreuse</span>
      <Select value={e.foreuse ?? '__none'} onValueChange={(v) => { if (v === '__new') { const id = foreuseActions.add(); foreuseActions.attach([e.id], id); go() } else foreuseActions.attach([e.id], v === '__none' ? null : v) }}>
        <SelectTrigger className="h-8 w-56" aria-label="Foreuse du forage"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="__none">— aucune (saisie directe) —</SelectItem>{foreuses.map((f) => <SelectItem key={f.id} value={f.id}>{f.nom}</SelectItem>)}<SelectItem value="__new">+ Nouvelle foreuse…</SelectItem></SelectContent>
      </Select>
      <Button size="sm" variant="ghost" onClick={go}>Étalonnage & calibrage</Button>
      <span className="text-xs text-muted-foreground">Les constantes de la foreuse remplacent celles ci-dessous ; son étalonnage ne remplit que les cases vides.</span>
    </div>
  )
}
