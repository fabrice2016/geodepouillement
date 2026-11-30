import type { Equip } from './types'

export const EQ_MAT: Record<string, { l: string; c: string }> = {
  ciment: { l: 'Ciment', c: '#b9b9b9' }, bentonite: { l: 'Bentonite', c: '#8b6f4e' },
  sable: { l: 'Sable et gravier (massif filtrant)', c: '#e8b84a' }, deblais: { l: 'Déblais / remblai', c: '#d9cfbd' },
}
export const EQ_TUB: Record<string, string> = { plein: 'Tube plein', crepine: 'Crépine', tete: 'Tube de tête' }
export const EQ_TUBE_COL = '#2e9e3e'
export const EQ_CAPOT: Record<string, string> = { aucun: 'Aucun', bouche: 'Bouchon de tête', affleurant: 'Capot affleurant' }
export const OUTILS: Record<string, string> = { tariere: 'Tarière', tricone: 'Tricône', carottier: 'Carottier', mft: 'Marteau fond de trou', lames: 'Trépan à lames (PDC)', battage: 'Battage / pointe' }

export const hasEquip = (e?: Equip) => !!e && (e.tubes.length > 0 || e.fills.length > 0 || e.eau.length > 0)
export const blankEquip = (): Equip => ({ tubes: [], fills: [], eau: [], capot: 'aucun', fond: true })
/** Piézomètre type : tube plein sur la moitié haute, crépine sur la moitié basse, ciment puis massif filtrant */
export function piezoType(depth: number): Equip {
  const D = Math.round(depth * 20) / 20, c = Math.round((D / 2) * 20) / 20
  return { tubes: [{ t: 'plein', z0: 0, z1: c, d: '100/115' }, { t: 'crepine', z0: c, z1: D, d: '100/115' }], fills: [{ m: 'ciment', z0: 0, z1: Math.min(1, D) }, { m: 'sable', z0: Math.min(1, D), z1: D }], eau: [], capot: 'bouche', fond: true }
}
