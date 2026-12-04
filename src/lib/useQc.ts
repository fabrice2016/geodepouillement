import * as React from 'react'
import { runQc, type QcItem } from '@/core/qc'
import { useProject } from '@/store/project'
import type { Project } from '@/core/types'

// Les contrôles ne lisent que les sondages, les couches et les paramètres : modifier un essai brut ne les relance pas.
// Un seul calcul par état, partagé par le menu, la barre d'état et l'aperçu.
let lastK: unknown[] | null = null
let lastR: QcItem[] = []
const keyOf = (p: Project) => [p.sondages, p.layers, p.par, p.profiles, p.refPlan]
const fresh = (p: Project) => !!lastK && keyOf(p).every((x, i) => x === lastK![i])
export const qcOf = (p: Project) => { if (!fresh(p)) { lastR = runQc(p); lastK = keyOf(p) } return lastR }

/**
 * Contrôles qualité du projet courant. Pendant un geste continu (glisser une limite, un repère),
 * le résultat précédent reste affiché et le recalcul a lieu 300 ms après la dernière modification.
 */
export function useQc() {
  const project = useProject((s) => s.project)
  const [, bump] = React.useReducer((x: number) => x + 1, 0)
  const ok = lastK === null ? (qcOf(project), true) : fresh(project)
  React.useEffect(() => {
    if (ok) return
    const t = setTimeout(() => { qcOf(useProject.getState().project); bump() }, 300)
    return () => clearTimeout(t)
  }, [project, ok])
  return lastR
}
