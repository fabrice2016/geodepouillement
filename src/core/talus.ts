import { stratumRows } from './calc'
import { ok, PARD } from './geocore'
import { stabTaylor } from './taylor'
import type { Project, Sondage } from './types'

/** Coefficient de sécurité minimal par défaut d'un talus de fouille */
export const F_TALUS = 1.5

/** Pente d'un talus de H horizontal pour 1 vertical : angle (°) et pente (%) */
export const angleTalus = (h: number) => (Math.atan2(1, h) * 180) / Math.PI
export const penteTalus = (h: number) => 100 / h

/** Essais donnant c', φ' et cu : clé d'essai, colonne, grandeur */
const SRC: [string, string, 'c' | 'phi' | 'cu'][] = [
  ['boite', 'c', 'c'], ['boite', 'phi', 'phi'], ['triax', 'c', 'c'], ['triax', 'phi', 'phi'], ['triax', 'cu', 'cu'],
  ['phico', 'c', 'c'], ['phico', 'phi', 'phi'], ['scisso', 'cu', 'cu'],
]

export interface CisMesure { c: number | null; phi: number | null; cu: number | null; n: number }
/** Moyennes des c', φ' et cu mesurés dans une couche, tous sondages confondus */
export function cisMesure(p: Project, layerId: string): CisMesure {
  const acc: Record<'c' | 'phi' | 'cu', number[]> = { c: [], phi: [], cu: [] }
  for (const sd of p.sondages) for (const st of sd.strata) {
    if (st.layerId !== layerId) continue
    for (const [k, col, g] of SRC) for (const r of stratumRows(sd.data[k] ?? [], st, sd.strata)) { const v = r[col]; if (ok(v) && (v as number) >= 0) acc[g].push(v as number) }
  }
  const moy = (a: number[]) => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null)
  return { c: moy(acc.c), phi: moy(acc.phi), cu: moy(acc.cu), n: acc.c.length + acc.phi.length + acc.cu.length }
}

export interface CisCouche { c: number | null; phi: number | null; cu: number | null; gam: number }
/** Paramètres retenus pour une couche : valeurs saisies, sinon moyennes des essais */
export function cisCouche(p: Project, layerId: string, mes?: CisMesure): CisCouche {
  const l = p.layers.find((x) => x.id === layerId), m = mes ?? cisMesure(p, layerId)
  return {
    c: ok(l?.c) ? (l!.c as number) : m.c, phi: ok(l?.phi) ? (l!.phi as number) : m.phi, cu: ok(l?.cu) ? (l!.cu as number) : m.cu,
    gam: ok(l?.gam) ? (l!.gam as number) : p.par.gam ?? PARD.gam,
  }
}

export interface VerifCond { F: number; couche: string; N: number }
export interface StabLigne {
  /** court terme (cu, φ = 0) et long terme (c', φ') : couche la plus défavorable de la hauteur du talus */
  ct: VerifCond | null
  lt: VerifCond | null
  /** coefficient retenu (le plus faible des deux) et condition correspondante */
  F: number | null
  cond: 'CT' | 'LT' | null
  /** couches traversées sans paramètre de cisaillement */
  sansParam: string[]
}

/**
 * Stabilité du talus de fouille au droit d'un sondage par la méthode de Taylor : hauteur H (m) depuis le TN, pente h H pour 1 V.
 * Chaque couche traversée est vérifiée comme si elle constituait tout le talus ; on retient la plus défavorable.
 */
export function stabTalus(p: Project, sd: Sondage, H: number, h: number, cache = new Map<string, CisCouche>()): StabLigne {
  const vide: StabLigne = { ct: null, lt: null, F: null, cond: null, sansParam: [] }
  if (!(H > 0.05) || !(h > 0)) return vide
  const beta = angleTalus(h)
  const ids = [...new Set(sd.strata.filter((s) => s.base > s.top && s.top < H - 1e-6).map((s) => s.layerId))]
  let ct: VerifCond | null = null, lt: VerifCond | null = null
  const sans: string[] = []
  for (const id of ids) {
    let k = cache.get(id)
    if (!k) { k = cisCouche(p, id); cache.set(id, k) }
    const nom = p.layers.find((l) => l.id === id)?.name ?? id
    let pris = false
    if (ok(k.cu) && (k.cu as number) > 0) { const r = stabTaylor(k.cu as number, 0, k.gam, H, beta); pris = true; if (r && (!ct || r.F < ct.F)) ct = { F: r.F, couche: nom, N: r.N } }
    if (ok(k.phi) || (ok(k.c) && (k.c as number) > 0)) { const r = stabTaylor(ok(k.c) ? (k.c as number) : 0, ok(k.phi) ? (k.phi as number) : 0, k.gam, H, beta); pris = true; if (r && (!lt || r.F < lt.F)) lt = { F: r.F, couche: nom, N: r.N } }
    if (!pris) sans.push(nom)
  }
  const cond = ct && lt ? (ct.F <= lt.F ? 'CT' : 'LT') : ct ? 'CT' : lt ? 'LT' : null
  return { ct, lt, F: cond === 'CT' ? ct!.F : cond === 'LT' ? lt!.F : null, cond, sansParam: sans }
}
