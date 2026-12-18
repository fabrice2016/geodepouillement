import { describe, expect, it } from 'vitest'
import { typeSondage } from './typeSondage'
import type { Sondage } from './types'

const sd = (name: string, o: Partial<Sondage> = {}): Sondage => ({ id: name, name, strata: [], data: {}, ...o })
describe('type de sondage (titre des coupes imprimables)', () => {
  it('préfixe du nom', () => {
    expect(typeSondage(sd('SP1'))).toBe('Sondage pressiométrique')
    expect(typeSondage(sd('RT3'))).toBe('Sondage à la tarière')
    expect(typeSondage(sd('EM2'))).toBe('Fouille à la pelle mécanique')
    expect(typeSondage(sd('PM1'))).toBe('Fouille à la pelle mécanique')
    expect(typeSondage(sd('RF1'))).toBe('Fouille de reconnaissance de fondations existantes')
    expect(typeSondage(sd('RFm2'))).toBe('Fouille manuelle de reconnaissance de fondations existantes')
    expect(typeSondage(sd('TA 2'))).toBe('Sondage à la tarière')
    expect(typeSondage(sd('PD4'))).toBe('Sondage au pénétromètre dynamique')
  })
  it('préfixe inconnu : outil puis essais, sinon « Sondage »', () => {
    expect(typeSondage(sd('X5', { outil: { k: 'pelle', d: '' } }))).toBe('Fouille à la pelle mécanique')
    expect(typeSondage(sd('X5', { meta: { outil: 'Tarière hélicoïdale 63 mm' } }))).toBe('Sondage à la tarière')
    expect(typeSondage(sd('TR2', { outil: { k: 'tariere', d: '' } }))).toBe('Sondage à la tarière')
    expect(typeSondage(sd('X1', { data: { pressio: [{ z: 1 }] } as unknown as Sondage['data'] }))).toBe('Sondage pressiométrique')
    expect(typeSondage(sd('X1'))).toBe('Sondage')
  })
  it('outil choisi prioritaire sur un préfixe deviné, pas sur un préfixe sûr', () => {
    expect(typeSondage(sd('TR6', { outil: { k: 'tariere', d: '' } }))).toBe('Sondage à la tarière')
    expect(typeSondage(sd('EM5', { outil: { k: 'tariere', d: '' } }))).toBe('Fouille à la pelle mécanique')
    expect(typeSondage(sd('SP6', { outil: { k: 'tricone', d: '' } }))).toBe('Sondage pressiométrique')
  })
  it('symbole du plan et saisie de l’utilisateur prioritaires', () => {
    expect(typeSondage(sd('SP1', { sym: 'SC' }))).toBe('Sondage carotté')
    expect(typeSondage(sd('SP1', { meta: { type: 'Sondage destructif avec enregistrement' } }))).toBe('Sondage destructif avec enregistrement')
  })
  it('sondage équipé', () => {
    expect(typeSondage(sd('SC2', { equip: { tubes: [{}], fills: [], eau: [] } as unknown as Sondage['equip'] }))).toBe('Sondage carotté équipé en piézomètre')
  })
})
