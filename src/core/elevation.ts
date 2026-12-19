import type { Plateforme } from './types'

/** Hauteur d'étage par défaut (plancher à plancher, m), hauteur d'acrotère d'une toiture-terrasse et pente d'une toiture à deux pans (°) */
export const H_ETAGE = 2.8
export const H_ACRO = 0.6
export const PENTE_TOIT = 35

export interface Niveau { nom: string; z: number }
export interface Elevation {
  /** planchers : RDC (niveau fini) puis R+1 … R+n */
  niveaux: Niveau[]
  /** haut du dernier niveau (dessus de la dernière dalle ou égout de toiture) */
  zHaut: number
  toit: 'terrasse' | 'pans'
  hEt: number
}

/** Étages d'une plateforme (option A : étages identiques au-dessus du RDC) ; null si l'élévation n'est pas renseignée ou sans cote finie */
export function elevationDe(pl: Plateforme | null | undefined): Elevation | null {
  if (!pl || pl.etages === undefined || pl.zFini === null) return null
  const n = Math.max(0, Math.round(pl.etages)), h = pl.hEt && pl.hEt > 0 ? pl.hEt : H_ETAGE, z0 = pl.zFini
  const niveaux = Array.from({ length: n + 1 }, (_, i) => ({ nom: i === 0 ? 'RDC' : `R+${i}`, z: Math.round((z0 + i * h) * 1000) / 1000 }))
  return { niveaux, zHaut: Math.round((z0 + (n + 1) * h) * 1000) / 1000, toit: pl.toit ?? 'terrasse', hEt: h }
}

/** Hauteur de faîtage retenue quand la largeur du bâtiment n'est pas connue (coupe) */
export const H_FAITAGE = 3
/** Hauteur de la toiture au-dessus de zHaut : acrotère, ou faîtage d'un toit à deux pans (pente 35° sur la demi-largeur, si elle est connue) */
export const hToit = (e: Elevation, largeur?: number) => (e.toit === 'pans' ? (largeur ? Math.min(6, (largeur / 2) * Math.tan((PENTE_TOIT * Math.PI) / 180)) : H_FAITAGE) : H_ACRO)

/** Libellé court : « R+2 », « RDC » (plain-pied) */
export const libelleElev = (e: Elevation) => (e.niveaux.length > 1 ? `R+${e.niveaux.length - 1}` : 'RDC')
