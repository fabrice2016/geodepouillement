import { ok } from './geocore'
import type { Row } from './types'

/**
 * Agressivité chimique vis-à-vis du béton : classes d'exposition XA1 à XA3 (NF EN 206, tableau 2).
 * Chaque caractéristique donne une classe ; la classe retenue est la plus sévère. Lorsque deux caractéristiques
 * au moins conduisent à cette même classe la plus sévère, l'environnement passe dans la classe supérieure
 * (sauf étude spécifique). Les valeurs « < LQ » sont saisies à la limite de quantification avec un indicateur.
 */
export type Milieu = 'sol' | 'eau'
export interface Crit { k: string; l: string; u: string; d: number; dir: 'up' | 'down'; t: [number, number, number]; max?: number; note?: string }

/** Seuils : bornes basses de XA1, XA2, XA3 (dir 'up' : la valeur croît avec l'agressivité ; 'down' : pH) */
export const CRIT: Record<Milieu, Crit[]> = {
  eau: [
    { k: 'SO4', l: 'SO₄²⁻', u: 'mg/l', d: 0, dir: 'up', t: [200, 600, 3000], max: 6000 },
    { k: 'pH', l: 'pH', u: '', d: 1, dir: 'down', t: [6.5, 5.5, 4.5], max: 4.0 },
    { k: 'CO2', l: 'CO₂ agressif', u: 'mg/l', d: 0, dir: 'up', t: [15, 40, 100], note: 'jusqu’à saturation' },
    { k: 'NH4', l: 'NH₄⁺', u: 'mg/l', d: 0, dir: 'up', t: [15, 30, 60], max: 100 },
    { k: 'Mg', l: 'Mg²⁺', u: 'mg/l', d: 0, dir: 'up', t: [300, 1000, 3000], note: 'jusqu’à saturation' },
  ],
  sol: [
    { k: 'SO4', l: 'SO₄²⁻ total', u: 'mg/kg', d: 0, dir: 'up', t: [2000, 3000, 12000], max: 24000 },
    { k: 'BG', l: 'Acidité Baumann-Gully', u: 'ml/kg', d: 0, dir: 'up', t: [200, Infinity, Infinity], note: 'XA2 et XA3 : non rencontrées en pratique' },
  ],
}
export const XA_LABEL = ['<XA1', 'XA1', 'XA2', 'XA3']
export const XA_TXT = ['non agressif', 'faiblement agressif', 'modérément agressif', 'fortement agressif']
export const XA_COL = ['#dcfce7', '#fef9c3', '#fed7aa', '#fecaca']

/** Classe due à une caractéristique (0 = hors classe) ; une valeur < LQ est prise juste sous la LQ */
export function critClass(c: Crit, v: number | null | undefined, lt = false): number | null {
  if (!ok(v)) return null
  const x = lt ? (c.dir === 'up' ? v - 1e-9 : v + 1e-9) : v
  // XA1 : borne basse incluse (≥, pH ≤) ; XA2 et XA3 : borne exclue (>, pH <)
  if (c.dir === 'up') return x > c.t[2] ? 3 : x > c.t[1] ? 2 : x >= c.t[0] ? 1 : 0
  return x < c.t[2] ? 3 : x < c.t[1] ? 2 : x <= c.t[0] ? 1 : 0
}

/** cls : classe retenue (celle du laboratoire quand le rapport la donne, sinon le calcul) ; calc : classe recalculée d'après les teneurs ; lab : classe reprise du rapport */
export interface XaRes { cls: number; calc: number; lab: boolean; per: { c: Crit; v: number | null; lt: boolean; k: number | null }[]; bumped: boolean; n: number }
export function classify(m: Milieu, r: Row): XaRes {
  const per = CRIT[m].map((c) => { const v = ok(r[c.k]) ? (r[c.k] as number) : null, lt = r['lt_' + c.k] === 1; return { c, v, lt, k: critClass(c, v, lt) } })
  const ks = per.map((p) => p.k).filter((k): k is number => k !== null)
  const mx = ks.length ? Math.max(...ks) : 0
  const same = ks.filter((k) => k === mx && k > 0).length
  const bumped = mx > 0 && mx < 3 && same >= 2
  const calc = bumped ? mx + 1 : mx, lab = ok(r.xaLab) && (r.xaLab as number) >= 0 && (r.xaLab as number) <= 3
  return { cls: lab ? (r.xaLab as number) : calc, calc, lab, per, bumped, n: ks.length || (lab ? 1 : 0) }
}
export const xaOfRow = (m: Milieu) => (r: Row) => { const q = classify(m, r); return q.n ? q.cls : null }
