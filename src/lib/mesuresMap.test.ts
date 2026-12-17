import { describe, expect, it } from 'vitest'
import { splitCells } from './io'
import { guess, isPressioBilan, rowKeeper } from './mesuresMap'

const HDR = 'Essai\tContrat\tType essai\tProf. essai (m)\tEm (MPa)\tPl (MPa)\tPf (MPa)\tPl* (MPa)\tPf* (MPa)\tP1 (MPa)\tP2 (MPa)\tEm ISO\t'
describe('import de mesures : bilan du pressiomètre', () => {
  const hdr = splitCells(HDR)
  it('reconnaît le bilan et ses colonnes', () => {
    expect(isPressioBilan(hdr)).toBe(true)
    expect(hdr.map((h) => guess(h, true))).toEqual(['sondage', 'ignore', 'ignore', 'z', 'p:pressio.EM', 'p:pressio.Pl', 'p:pressio.Pf', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore'])
  })
  it('ne garde que les lignes « Essai »', () => {
    const k = rowKeeper(hdr)
    expect(k(['SP1', 'T', 'Essai', '1,00'])).toBe(true)
    expect(k(['Inerties', 'T', 'Calibrage', '0,00'])).toBe(false)
    expect(rowKeeper(['Sondage', 'z'])(['SP1', '1'])).toBe(true)
  })
})
