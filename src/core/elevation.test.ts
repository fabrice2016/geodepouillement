import { describe, expect, it } from 'vitest'
import { elevationDe, hToit, libelleElev, H_ACRO, H_ETAGE } from './elevation'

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
})
