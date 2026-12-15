import { describe, expect, it } from 'vitest'
import { hull, nearHull, thinPlate } from './surface'

describe('surface lisse (plaque mince)', () => {
  const plan = (x: number, y: number) => 10 + 0.02 * x - 0.01 * y
  const P = [[0, 0], [50, 5], [100, 0], [10, 60], [60, 70], [95, 55], [30, 30]].map(([x, y]) => ({ x, y, v: plan(x, y) }))
  it('reproduit exactement un plan, même entre et hors des points', () => {
    const f = thinPlate(P)!
    for (const [x, y] of [[20, 20], [70, 40], [-5, 80]]) expect(f(x, y)).toBeCloseTo(plan(x, y), 2)
  })
  it('passe près des valeurs aux points de mesure', () => {
    const Q = P.map((p, i) => ({ ...p, v: p.v + (i % 2 ? 1.5 : -1) }))
    const f = thinPlate(Q)!
    Q.forEach((p) => expect(Math.abs(f(p.x, p.y) - p.v)).toBeLessThan(0.05))
  })
  it('refuse moins de 3 points ou des points alignés', () => {
    expect(thinPlate(P.slice(0, 2))).toBeNull()
    expect(thinPlate([0, 1, 2, 3].map((i) => ({ x: i, y: i, v: i })))).toBeNull()
  })
})

describe('enveloppe des sondages', () => {
  const H = hull([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 5, y: 5 }])
  it('garde les 4 coins', () => expect(H.length).toBe(4))
  it('accepte l’intérieur et une marge autour, refuse au-delà', () => {
    expect(nearHull(H, 5, 5, 0)).toBe(true)
    expect(nearHull(H, 11, 5, 2)).toBe(true)
    expect(nearHull(H, 14, 5, 2)).toBe(false)
  })
})
