import * as React from 'react'
import { abscisse, axePrincipal, dansProfil, ordreProfil, pivot } from '@/core/profil'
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
  const lim = prof.lim ?? null
  const ordered = React.useMemo(() => {
    if (!on) return list
    const by = new Map(list.map((s) => [s.id, s]))
    const c = pivot(pts)
    const garde = new Set(pts.filter((p) => !lim || (!p.auto && dansProfil(abscisse(p, c, az), lim))).map((p) => p.id)) // profil raccourci : seuls les sondages entre A et B (et positionnés)
    return ordreProfil(pts, az).filter((id) => garde.has(id)).map((id) => by.get(id)!).filter(Boolean)
  }, [on, list, pts, az, lim])
  return { on, az, ordered, exclus: list.length - ordered.length }
}
