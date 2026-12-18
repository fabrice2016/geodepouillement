import type { Equip } from './types'

export const EQ_MAT: Record<string, { l: string; c: string }> = {
  ciment: { l: 'Ciment', c: '#b9b9b9' }, bentonite: { l: 'Bentonite', c: '#8b6f4e' },
  sable: { l: 'Sable et gravier (massif filtrant)', c: '#e8b84a' }, deblais: { l: 'Déblais / remblai', c: '#d9cfbd' },
}
export const EQ_TUB: Record<string, string> = { plein: 'Tube plein', crepine: 'Crépine', tete: 'Tube de tête' }
/** Couleurs modifiables de l'équipement (mêmes clés et même stockage que les coupes imprimables : « dep.eqcol ») */
export const EQ_DEF: Record<string, string> = { ciment: '#b9b9b9', bentonite: '#8b6f4e', sable: '#e8b84a', deblais: '#d9cfbd', plein: '#2e9e3e', crepine: '#2e9e3e' }
export const EQ_COL_LABEL: Record<string, string> = { plein: 'Tube plein', crepine: 'Crépine', ciment: 'Ciment', bentonite: 'Bentonite', sable: 'Massif filtrant', deblais: 'Déblais' }
export const EQ_COL: Record<string, string> = { ...EQ_DEF }
let eqVer = 0
const eqSubs = new Set<() => void>()
const eqSave = () => { try { localStorage.setItem('dep.eqcol', JSON.stringify(Object.fromEntries(Object.keys(EQ_DEF).filter((k) => (EQ_MAT[k] ? EQ_MAT[k].c : EQ_COL[k]) !== EQ_DEF[k]).map((k) => [k, EQ_MAT[k] ? EQ_MAT[k].c : EQ_COL[k]])))) } catch { /* ignoré */ } }
export function setEqColor(k: string, v: string) {
  if (EQ_MAT[k]) EQ_MAT[k].c = v; else EQ_COL[k] = v
  eqSave(); eqVer++; eqSubs.forEach((f) => f())
}
export const eqColor = (k: string) => (EQ_MAT[k] ? EQ_MAT[k].c : EQ_COL[k])
export const eqSubscribe = (f: () => void) => { eqSubs.add(f); return () => { eqSubs.delete(f) } }
export const eqVersion = () => eqVer
try { const q = JSON.parse(localStorage.getItem('dep.eqcol') || '{}'); Object.keys(q).forEach((k) => { if (EQ_DEF[k] && /^#[0-9a-f]{6}$/i.test(q[k])) { if (EQ_MAT[k]) EQ_MAT[k].c = q[k]; else EQ_COL[k] = q[k] } }) } catch { /* ignoré */ }
export const EQ_CAPOT: Record<string, string> = { aucun: 'Aucun', bouche: 'Bouchon de tête', affleurant: 'Capot affleurant' }
export const OUTILS: Record<string, string> = { tariere: 'Tarière', tricone: 'Tricône', carottier: 'Carottier', mft: 'Marteau fond de trou', lames: 'Trépan à lames (PDC)', battage: 'Battage / pointe', pelle: 'Pelle mécanique', manuel: 'Outils manuels (pioche, pelle…)' }

export const hasEquip = (e?: Equip) => !!e && (e.tubes.length > 0 || e.fills.length > 0 || e.eau.length > 0)
/** Piézomètre : un tubage ou un remplissage de l'annulaire (de simples niveaux d'eau mesurés ne font pas un piézomètre) */
export const isPiezo = (e?: Equip) => !!e && (e.tubes.length > 0 || e.fills.length > 0)
export const blankEquip = (): Equip => ({ tubes: [], fills: [], eau: [], capot: 'aucun', fond: true })
/** Piézomètre type : tube plein sur la moitié haute, crépine sur la moitié basse, ciment puis massif filtrant */
export function piezoType(depth: number): Equip {
  const D = Math.round(depth * 20) / 20, c = Math.round((D / 2) * 20) / 20
  return { tubes: [{ t: 'plein', z0: 0, z1: c, d: '100/115' }, { t: 'crepine', z0: c, z1: D, d: '100/115' }], fills: [{ m: 'ciment', z0: 0, z1: Math.min(1, D) }, { m: 'sable', z0: Math.min(1, D), z1: D }], eau: [], capot: 'bouche', fond: true }
}
