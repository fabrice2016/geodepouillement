import type { Plateforme } from './types'

/** Hauteur d'étage par défaut (plancher à plancher, m), hauteur d'acrotère d'une toiture-terrasse et pente d'une toiture à deux pans (°) */
export const H_ETAGE = 2.8
/** hauteur d'un sous-sol par défaut (plancher à plancher, m) */
export const H_SS = 3
export const H_ACRO = 0.6
export const PENTE_TOIT = 35

export interface Niveau { nom: string; z: number }
/** nombre de sous-sols et hauteur d'un sous-sol d'une plateforme */
export const sousSols = (pl: Plateforme | null | undefined) => ({ n: pl && pl.ss && pl.ss > 0 ? Math.round(pl.ss) : 0, h: pl?.hSS && pl.hSS > 0 ? pl.hSS : H_SS })
/** cote finie du plancher le plus bas (dernier sous-sol, sinon RDC) : point de départ des terrassements */
export function zPlancherBas(pl: Plateforme): number | null {
  if (pl.zFini === null) return null
  const s = sousSols(pl)
  return Math.round((pl.zFini - s.n * s.h) * 1000) / 1000
}

export interface Elevation {
  /** nombre de sous-sols et d'étages au-dessus du RDC */
  nSS: number
  nEt: number
  /** planchers, du plus bas au plus haut : R-n … R-1, RDC, R+1 … R+n */
  niveaux: Niveau[]
  /** haut du dernier niveau (dessus de la dernière dalle ou égout de toiture) */
  zHaut: number
  toit: 'terrasse' | 'pans'
  hEt: number
}

/** Étages d'une plateforme (option A : étages identiques au-dessus du RDC) ; null si l'élévation n'est pas renseignée ou sans cote finie */
export function elevationDe(pl: Plateforme | null | undefined): Elevation | null {
  const ss = sousSols(pl)
  if (!pl || (pl.etages === undefined && !ss.n) || pl.zFini === null) return null
  const n = Math.max(0, Math.round(pl.etages ?? 0)), h = pl.hEt && pl.hEt > 0 ? pl.hEt : H_ETAGE, z0 = pl.zFini, r = (z: number) => Math.round(z * 1000) / 1000
  const sous = Array.from({ length: ss.n }, (_, i) => ({ nom: `R-${ss.n - i}`, z: r(z0 - (ss.n - i) * ss.h) }))
  const niveaux = [...sous, ...Array.from({ length: n + 1 }, (_, i) => ({ nom: i === 0 ? 'RDC' : `R+${i}`, z: r(z0 + i * h) }))]
  return { nSS: ss.n, nEt: n, niveaux, zHaut: r(z0 + (n + 1) * h), toit: pl.toit ?? 'terrasse', hEt: h }
}

/** Hauteur de faîtage retenue quand la largeur du bâtiment n'est pas connue (coupe) */
export const H_FAITAGE = 3
/** Hauteur de la toiture au-dessus de zHaut : acrotère, ou faîtage d'un toit à deux pans (pente 35° sur la demi-largeur, si elle est connue) */
export const hToit = (e: Elevation, largeur?: number) => (e.toit === 'pans' ? (largeur ? Math.min(6, (largeur / 2) * Math.tan((PENTE_TOIT * Math.PI) / 180)) : H_FAITAGE) : H_ACRO)

/** Libellé court : « R+2 », « R-2 · R+3 », « RDC » (plain-pied) */
export const libelleElev = (e: Elevation) => `${e.nSS ? `R-${e.nSS} · ` : ''}${e.nEt ? `R+${e.nEt}` : 'RDC'}`
