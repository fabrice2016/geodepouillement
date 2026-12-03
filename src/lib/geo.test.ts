import { describe, expect, it } from 'vitest'
import { convertCrs, fromLonLat, toLonLat } from './geo'

describe('repères de coordonnées', () => {
  it('Lambert-93 : Paris', () => {
    const [x, y] = fromLonLat('lambert93', 2.3522, 48.8566)! // valeur de référence IGN ≈ (652 469 ; 6 862 035)
    expect(Math.abs(x - 652469)).toBeLessThan(2); expect(Math.abs(y - 6862035)).toBeLessThan(2)
  })
  it('Lambert-93 : point de référence (3°E, 46,5°N)', () => {
    const [x, y] = fromLonLat('lambert93', 3, 46.5)!
    expect(x).toBeCloseTo(700000, 1); expect(y).toBeCloseTo(6600000, 1)
  })
  it('aller-retour Lambert-93 et CC49 (Rouen)', () => {
    for (const crs of ['lambert93', 'cc49', 'cc50', 'cc42']) {
      const p = fromLonLat(crs, 1.0993, 49.4432)!, q = toLonLat(crs, p[0], p[1])!
      expect(q[0]).toBeCloseTo(1.0993, 7); expect(q[1]).toBeCloseTo(49.4432, 7)
    }
  })
  it('CC49 : origine (3°E, 49°N) = (1 700 000 ; 8 200 000)', () => {
    const [x, y] = fromLonLat('cc49', 3, 49)!
    expect(x).toBeCloseTo(1700000, 1); expect(y).toBeCloseTo(8200000, 1)
  })
  it('conversion entre repères, nulle depuis le repère local', () => {
    expect(convertCrs('local', 'lambert93', 1, 2)).toBeNull()
    const w = convertCrs('lambert93', 'wgs84', 700000, 6600000)!
    expect(w[0]).toBeCloseTo(3, 6); expect(w[1]).toBeCloseTo(46.5, 6)
  })
})
