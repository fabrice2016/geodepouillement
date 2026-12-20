import { useMemo } from 'react'
import { projetAffiche } from '@/core/affichage'
import type { Project } from '@/core/types'
import { useUI } from '@/store/ui'

/** Projet pour le rendu, selon « Noms affichés » : en Stratigraphie, nom et couleur unique de la formation pour chaque couche */
export function useProjetAffiche(project: Project): Project {
  const mode = useUI((s) => s.nomCouche ?? 'strat')
  return useMemo(() => projetAffiche(project, mode), [project, mode])
}
