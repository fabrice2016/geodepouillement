import { describe, expect, it } from 'vitest'
import { splitCells } from './io'
import { guess, isPressioBilan, p0FromNet, rowKeeper, sondageColumnByContent } from './mesuresMap'
import { parseNum } from './io'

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

describe('bilan du pressiomètre : Pl* et Pf* conservés via p0', () => {
  const hdr = splitCells(HDR), f = p0FromNet(hdr, parseNum)!
  const row = (pl: string, pf: string, pls: string, pfs: string) => ['SP1', 'T', 'Essai', '7,00', '32,60', pl, pf, pls, pfs]
  it('p0 = Pl − Pl* : Pl* = Pl − p0 redonne la valeur du fichier', () => {
    expect(f(row('4,40', '3,27', '4,34', '3,21'))).toBe(0.06)
    expect(f(row('2,21', '1,63', '2,16', '1,58'))).toBe(0.05)
  })
  it('repli sur Pf − Pf* sans Pl*, et rien quand Pl* = Pl (valeur déjà nette)', () => {
    expect(p0FromNet(['Essai', 'Pl (MPa)', 'Pf (MPa)', 'Pf* (MPa)'], parseNum)!(['SP1', '3', '2,10', '2,00'])).toBe(0.1)
    expect(f(row('1,69', '1,20', '1,69', '1,19'))).toBeNull()
    expect(p0FromNet(['Essai', 'Em (MPa)', 'Pl (MPa)'], parseNum)).toBeNull()
  })
})

describe('colonne de sondages reconnue par son contenu', () => {
  it('prend la colonne dont les valeurs sont des sondages du projet (SP01 = SP1)', () => {
    const body = [['SP01', '1', '2'], ['sp 2', '2', '3'], ['SP3', '3', '4']]
    expect(sondageColumnByContent(body, ['ignore', 'z', 'p:pressio.EM'], ['SP1', 'SP2', 'SP3'])).toBe(0)
    expect(sondageColumnByContent([['A', '1'], ['B', '2']], ['ignore', 'z'], ['SP1'])).toBe(-1)
  })
})
