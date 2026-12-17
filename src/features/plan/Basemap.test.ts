import { describe, expect, it } from 'vitest'
import { planImgMatrix } from './Basemap'

const base = { name: 't', src: 'data:image/png;base64,', w: 200, h: 100 }
describe('calage du plan de masse', () => {
  it('translation + échelle', () => {
    const M = planImgMatrix({ ...base, a: { px: 0, py: 0, x: 100, y: 200 }, b: { px: 100, py: 0, x: 110, y: 200 } }, (x, y) => [x, y])!
    expect(M.mr).toBeCloseTo(0.1); expect(M.mi).toBeCloseTo(0); expect(M.tx).toBeCloseTo(100); expect(M.ty).toBeCloseTo(200)
  })
  it('ordonnée des pixels vers le bas', () => {
    const M = planImgMatrix({ ...base, a: { px: 0, py: 0, x: 100, y: 200 }, b: { px: 0, py: 100, x: 100, y: 190 } }, (x, y) => [x, y])!
    expect(M.mr).toBeCloseTo(0.1); expect(M.mi).toBeCloseTo(0)
  })
  it('rotation de 90°', () => {
    const M = planImgMatrix({ ...base, a: { px: 50, py: 50, x: 0, y: 0 }, b: { px: 150, py: 50, x: 0, y: 10 } }, (x, y) => [x, y])!
    expect(M.mr).toBeCloseTo(0); expect(M.mi).toBeCloseTo(0.1)
    // le pixel (50, 50) tombe bien sur A : m·(50 − 50i) + t = (0, 0)
    expect(M.mr * 50 - M.mi * -50 + M.tx).toBeCloseTo(0); expect(M.mr * -50 + M.mi * 50 + M.ty).toBeCloseTo(0)
  })
  it('points confondus : pas de calage', () => {
    expect(planImgMatrix({ ...base, a: { px: 5, py: 5, x: 1, y: 1 }, b: { px: 5, py: 5, x: 2, y: 2 } }, (x, y) => [x, y])).toBeNull()
  })
  it('plusieurs points : ajustement par moindres carrés', () => {
    // échelle 0,1 sans rotation, un point bruité : le résultat reste proche et l'ensemble exact est retrouvé
    const pts = [{ px: 0, py: 0, x: 100, y: 200 }, { px: 100, py: 0, x: 110, y: 200 }, { px: 100, py: 100, x: 110, y: 190 }, { px: 0, py: 100, x: 100, y: 190 }]
    const M = planImgMatrix({ ...base, a: pts[0], b: pts[1], pts }, (x, y) => [x, y])!
    expect(M.mr).toBeCloseTo(0.1); expect(M.mi).toBeCloseTo(0); expect(M.tx).toBeCloseTo(100); expect(M.ty).toBeCloseTo(200)
  })
})
