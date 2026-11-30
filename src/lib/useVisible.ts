import { useMemo } from 'react'
import { activeSondage, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

export const inGroup = (s: Sondage, f: string) => !f || (f === '__none' ? !s.grp : s.grp === f)
export const visibleSondages = (p: Project, f: string) => p.sondages.filter((s) => inGroup(s, f))

/** Sondages visibles selon le filtre de groupe, et sondage actif (toujours dans la liste visible si possible) */
export function useVisible() {
  const project = useProject((s) => s.project)
  const f = useUI((s) => s.groupFilter)
  return useMemo(() => {
    const list = visibleSondages(project, f)
    const act = activeSondage(project)
    const active = act && list.some((s) => s.id === act.id) ? act : list[0]
    return { project, list, active, filter: f }
  }, [project, f])
}
