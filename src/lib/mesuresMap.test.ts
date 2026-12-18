import { describe, expect, it } from 'vitest'
import { splitCells } from './io'
import { emNfColumn, guess, isPressioBilan, rowKeeper, sondageColumnByContent } from './mesuresMap'

const HDR = 'Essai\tContrat\tType essai\tProf. essai (m)\tEm (MPa)\tPl (MPa)\tPf (MPa)\tPl* (MPa)\tPf* (MPa)\tP1 (MPa)\tP2 (MPa)\tEm ISO\t'
describe('import de mesures : bilan du pressiomètre', () => {
  const hdr = splitCells(HDR)
  it('reconnaît le bilan et ses colonnes', () => {
    expect(isPressioBilan(hdr)).toBe(true)
    expect(hdr.map((h) => guess(h, true))).toEqual(['sondage', 'ignore', 'ignore', 'z', 'p:pressio.EM', 'p:pressio.Pl', 'p:pressio.Pf', 'p:pressio.Pls', 'p:pressio.Pfs', 'ignore', 'ignore', 'ignore', 'ignore'])
  })
  it('ne garde que les lignes « Essai »', () => {
    const k = rowKeeper(hdr)
    expect(k(['SP1', 'T', 'Essai', '1,00'])).toBe(true)
    expect(k(['Inerties', 'T', 'Calibrage', '0,00'])).toBe(false)
    expect(rowKeeper(['Sondage', 'z'])(['SP1', '1'])).toBe(true)
  })
})

describe('bilan du pressiomètre : valeurs déjà dépouillées conservées', () => {
  it('Pl* et Pf* reconnus dans le bilan seulement ; colonne « Em NF » repérée', () => {
    const hdr = splitCells(HDR + 'Em NF')
    expect(hdr.map((h) => guess(h, true)).slice(7, 9)).toEqual(['p:pressio.Pls', 'p:pressio.Pfs'])
    expect(guess('Pl* (MPa)', false)).toBe('ignore')
    expect(emNfColumn(hdr)).toBe(hdr.length - 1)
    expect(emNfColumn(splitCells(HDR))).toBe(-1)
  })
})

describe('colonne de sondages reconnue par son contenu', () => {
  it('prend la colonne dont les valeurs sont des sondages du projet (SP01 = SP1)', () => {
    const body = [['SP01', '1', '2'], ['sp 2', '2', '3'], ['SP3', '3', '4']]
    expect(sondageColumnByContent(body, ['ignore', 'z', 'p:pressio.EM'], ['SP1', 'SP2', 'SP3'])).toBe(0)
    expect(sondageColumnByContent([['A', '1'], ['B', '2']], ['ignore', 'z'], ['SP1'])).toBe(-1)
  })
})
