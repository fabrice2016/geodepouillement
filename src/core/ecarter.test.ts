import { describe, expect, it } from 'vitest'
import { ecarter } from './profil'

describe('ecarter', () => {
  it('garde les positions déjà assez espacées', () => { expect(ecarter([0, 50, 100], 30)).toEqual([0, 50, 100]) })
  it('écarte symétriquement deux sondages trop proches', () => { expect(ecarter([0, 100, 110, 200], 30)).toEqual([0, 90, 120, 200]) })
  it('respecte toujours l’écart minimal', () => {
    const r = ecarter([0, 5, 8, 9, 40, 41, 100], 30)
    r.slice(1).forEach((v, i) => expect(v - r[i]).toBeGreaterThanOrEqual(30 - 1e-9))
  })
})
