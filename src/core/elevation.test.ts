import { describe, expect, it } from 'vitest'
import { elevationDe, hToit, libelleElev, zPlancherBas, H_ACRO, H_ETAGE } from './elevation'

const pl = { id: 'p', nom: 'RDC', grp: 'A', zFini: 23, ep: 0.5 }
describe('élévation', () => {
  it('non renseignée : rien à dessiner', () => { expect(elevationDe(pl)).toBeNull(); expect(elevationDe({ ...pl, etages: 2, zFini: null })).toBeNull() })
  it('R+2 de 2,80 m : planchers et haut du bâtiment', () => {
    const e = elevationDe({ ...pl, etages: 2 })!
    expect(e.niveaux.map((n) => n.nom)).toEqual(['RDC', 'R+1', 'R+2'])
    expect(e.niveaux.map((n) => n.z)).toEqual([23, 25.8, 28.6])
    expect(e.zHaut).toBeCloseTo(23 + 3 * H_ETAGE, 6)
    expect(libelleElev(e)).toBe('R+2'); expect(hToit(e)).toBe(H_ACRO)
  })
  it('plain-pied à deux pans, hauteur d’étage propre', () => {
    const e = elevationDe({ ...pl, etages: 0, hEt: 3, toit: 'pans' })!
    expect(libelleElev(e)).toBe('RDC'); expect(e.zHaut).toBe(26)
    expect(hToit(e, 10)).toBeCloseTo(5 * Math.tan((35 * Math.PI) / 180), 6)
  })
  it('sous-sols sous le RDC', () => {
    const e = elevationDe({ ...pl, ss: 2, etages: 1 })!
    expect(e.niveaux.map((n) => `${n.nom} ${n.z}`)).toEqual(['R-2 17', 'R-1 20', 'RDC 23', 'R+1 25.8'])
    expect(libelleElev(e)).toBe('R-2 · R+1')
    expect(zPlancherBas({ ...pl, ss: 3, hSS: 2.8 })).toBeCloseTo(14.6, 6)
    expect(elevationDe({ ...pl, ss: 1 })!.niveaux.map((n) => n.nom)).toEqual(['R-1', 'RDC'])
  })
})
