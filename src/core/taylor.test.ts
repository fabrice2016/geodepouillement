import { describe, expect, it } from 'vitest'
import { nombreTaylor, stabTaylor } from './taylor'
import { angleTalus, penteTalus } from './talus'

// Nombres de stabilité publiés par Taylor (1937, 1948), N = c / (F·γ·H)
const REF: [number, number, number][] = [
  [90, 0, 0.261], [75, 0, 0.219], [60, 0, 0.191], [30, 0, 0.181],
  [75, 5, 0.195], [60, 10, 0.138], [60, 20, 0.097], [45, 10, 0.110], [45, 20, 0.068], [30, 10, 0.075], [30, 20, 0.025], [15, 5, 0.070],
]

describe('Taylor', () => {
  it.each(REF)('β = %i°, φ = %i° : N proche des abaques', (b, p, n) => {
    expect(Math.abs(nombreTaylor(b, p) - n)).toBeLessThan(Math.max(0.006, n * 0.06))
  })
  it('talus vertical, sol purement cohérent : hauteur critique ≈ 3,83 c/γ', () => {
    const r = stabTaylor(20, 0, 20, 3.83, 90)!
    expect(r.F).toBeCloseTo(1, 1)
  })
  it('sol sans cohésion : F = tan φ / tan β', () => {
    expect(stabTaylor(0, 30, 20, 4, 26.57)!.F).toBeCloseTo(Math.tan(Math.PI / 6) / 0.5, 2)
  })
  it('F décroît avec la hauteur et la raideur', () => {
    const a = stabTaylor(10, 25, 19, 3, 45)!.F, b = stabTaylor(10, 25, 19, 6, 45)!.F, c = stabTaylor(10, 25, 19, 3, 63.4)!.F
    expect(b).toBeLessThan(a); expect(c).toBeLessThan(a)
  })
  it('pente « H pour V » : 3 H pour 2 V = 33,7°, 1 pour 1 = 45° et 100 %', () => {
    expect(angleTalus(1.5)).toBeCloseTo(33.69, 2); expect(angleTalus(1)).toBeCloseTo(45, 6); expect(penteTalus(1)).toBeCloseTo(100, 6)
  })
})
