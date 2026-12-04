import { computeEssai, depOf, type Essai } from '@/core/raw/api'
import { ok } from '@/core/geocore'
import type { Project } from '@/core/types'

/** Écart de profondeur (m) en deçà duquel deux essais d'un même sondage sont considérés comme voisins */
export const TOL_VOISIN = 1.5

export interface Voisin { e: Essai; out: Record<string, number | null>; dz: number; /** trouvé dans la même couche, au-delà de ±1,5 m */ couche: boolean }

const strateDe = (project: Project, sdId: string, z: number) => project.sondages.find((s) => s.id === sdId)?.strata.find((q) => z >= q.top && z < q.base)

/**
 * Essai de type `key` le plus proche de `e` dans le même sondage et fournissant `need` :
 * d'abord à ±1,5 m, sinon dans la même couche (strate de e).
 */
export function voisin(project: Project, e: Essai, key: string, need: string[]): Voisin | null {
  const st = strateDe(project, e.sd, e.z)
  let best: Voisin | null = null
  for (const x of depOf(project).essais) {
    if (x.sd !== e.sd || x.key !== key || x.id === e.id || x.statut === 'ecarte') continue
    const dz = Math.abs(x.z - e.z)
    const near = dz <= TOL_VOISIN, same = !!st && x.z >= st.top && x.z < st.base
    if (!near && !same) continue
    const out = computeEssai(project, x).out
    if (!need.some((k) => ok(out[k]))) continue
    // à ±1,5 m on garde le plus proche ; la même couche ne sert qu'en l'absence de voisin proche
    if (!best || (near && !!best.couche) || (near === !best.couche && dz < best.dz)) best = { e: x, out, dz, couche: !near }
  }
  return best
}

export interface Lien { label: string; value: number; unit: string; d: number; from: Voisin }
/** Valeurs que les autres essais du sondage peuvent fournir, par type d'essai consulté */
const SOURCES: Record<string, { key: string; k: string; l: string; u: string; d: number }[]> = {
  atterberg: [{ key: 'atterberg', k: 'wL', l: 'wL', u: '%', d: 1 }, { key: 'atterberg', k: 'wP', l: 'wP', u: '%', d: 1 }, { key: 'atterberg', k: 'IP', l: 'IP', u: '%', d: 1 }],
  w: [{ key: 'w', k: 'w', l: 'w naturelle', u: '%', d: 1 }, { key: 'w', k: 'rho', l: 'ρ', u: 'Mg/m³', d: 2 }, { key: 'w', k: 'rhod', l: 'ρd', u: 'Mg/m³', d: 2 }, { key: 'w', k: 'rhos', l: 'ρs', u: 'Mg/m³', d: 2 }],
  granulo: [{ key: 'granulo', k: 'p80', l: '< 80 µm', u: '%', d: 1 }, { key: 'granulo', k: 'p2', l: '< 2 µm', u: '%', d: 1 }, { key: 'granulo', k: 'd50', l: 'D50', u: 'mm', d: 3 }],
}
export const LAB_LIES = ['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'cbr', 'proctor']

/** Valeurs des autres essais de laboratoire du même sondage (voisins à ±1,5 m, sinon même couche) utiles pour l'essai e */
export function liensDe(project: Project, e: Essai): Lien[] {
  const out: Lien[] = []
  for (const [key, defs] of Object.entries(SOURCES)) {
    if (key === e.key) continue
    const v = voisin(project, e, key, defs.map((d) => d.k))
    if (!v) continue
    for (const d of defs) if (ok(v.out[d.k])) out.push({ label: d.l, value: v.out[d.k] as number, unit: d.u, d: d.d, from: v })
  }
  return out
}

/** ρs manquant d'un essai de teneur en eau : repris d'un essai voisin qui l'a (retourne null si déjà saisi ou introuvable) */
export function rhosVoisin(project: Project, e: Essai): Voisin | null {
  if (e.key !== 'w' || ok(e.par.rhos)) return null
  return voisin(project, e, 'w', ['rhos'])
}
