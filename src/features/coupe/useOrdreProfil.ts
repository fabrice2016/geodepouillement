import * as React from 'react'
import { axePrincipal, ordreProfil } from '@/core/profil'
import { posOf } from '@/features/pages/Plan'
import { useUI } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

/**
 * Ordre des sondages le long du profil tracé sur le plan (page Coupe, « Profil sur le plan »).
 * Partagé par la coupe multi-sondages et les iso-valeurs (coupe et rideaux 3D). Sans profil actif : ordre de la liste.
 */
export function useOrdreProfil(project: Project, list: Sondage[], actif = true) {
  const prof = useUI((s) => s.coupeProfil) ?? { on: false, az: null }
  const on = actif && prof.on && list.length > 1
  const pts = React.useMemo(() => (on ? list.map((s) => ({ id: s.id, ...posOf(project, s) })) : []), [on, project, list])
  const azAuto = React.useMemo(() => axePrincipal(pts), [pts])
  const az = prof.az ?? azAuto
  const ordered = React.useMemo(() => {
    if (!on) return list
    const by = new Map(list.map((s) => [s.id, s]))
    return ordreProfil(pts, az).map((id) => by.get(id)!).filter(Boolean)
  }, [on, list, pts, az])
  return { on, az, ordered }
}
