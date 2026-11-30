import { useMemo } from 'react'
import { runQc } from '@/core/qc'
import { useProject } from '@/store/project'

/** Contrôles qualité du projet courant (recalculés à chaque modification) */
export function useQc() {
  const rev = useProject((s) => s.rev)
  const project = useProject((s) => s.project)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => runQc(project), [rev, project])
}
