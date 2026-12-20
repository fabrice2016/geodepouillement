import { describe, expect, it } from 'vitest'
import { betaAdmissible, betaPassant, courbeBeta, fsTalus, hMax, hPourV, nAbaque, pointA } from './taylorAbaque'
import { nombreTaylor } from './taylor'

// Lectures de l'abaque de Taylor-Biarez (Fig. 9.23) : [β, tan φ, c/(γH)]
const LECTURES: [number, number, number][] = [
  [30, 0.1, 0.108], [30, 0.3, 0.039], [50, 0.2, 0.115], [50, 0.5, 0.050], [50, 0.8, 0.017],
  [60, 0.1, 0.162], [60, 0.4, 0.092], [70, 0.2, 0.158], [70, 0.5, 0.102],
]
const phi = (t: number) => (Math.atan(t) * 180) / Math.PI

describe('abaque de Taylor-Biarez', () => {
  it.each(LECTURES)('β = %i°, tan φ = %f : courbe à la lecture de l’abaque près', (b, t, x) => {
    expect(Math.abs(nAbaque(b, phi(t)) - x)).toBeLessThan(0.005)
  })
  it('table fidèle au calcul de Taylor entre les nœuds', () => {
    for (const [b, p] of [[33, 7.5], [47.3, 12.2], [72, 3.3], [58, 21.6]]) expect(Math.abs(nAbaque(b, p) - nombreTaylor(b, p))).toBeLessThan(0.003)
  })
  it('courbe β : part de x = N(β, 0) et rejoint l’axe en tan β', () => {
    const c = courbeBeta(30)
    expect(c[0][1]).toBe(0); expect(c.at(-1)![0]).toBe(0); expect(c.at(-1)![1]).toBeCloseTo(Math.tan(Math.PI / 6), 6)
  })
  it('sans cohésion (Excel, feuille 1) : Fs = tan φ / tan β', () => {
    expect(fsTalus({ gam: 20, c: 0, phi: 31, H: 3.7 }, 22)).toBeCloseTo(1.4872, 3)
    expect(betaAdmissible({ gam: 20, c: 0, phi: 31, H: 3.7 }, 1.5)).toBeCloseTo(phi(Math.tan((31 * Math.PI) / 180) / 1.5), 3)
  })
  it('Excel, feuille 2 : γ 20, c 4, φ 38, H 3,5, Fs 1,5 → B entre les courbes 40° et 50°', () => {
    const s = { gam: 20, c: 4, phi: 38, H: 3.5 }
    const [xa, ya] = pointA(s)
    expect(xa).toBeCloseTo(0.05714, 4); expect(ya).toBeCloseTo(0.78129, 4)
    const b = betaAdmissible(s, 1.5)!
    expect(b).toBeGreaterThan(40); expect(b).toBeLessThan(50)
    expect(fsTalus(s, b)).toBeCloseTo(1.5, 2)                  // Fs = OA / OB sur la courbe trouvée
  })
  it('hauteur maximale : le talus de cette hauteur a exactement le Fs visé', () => {
    const s = { gam: 19, c: 10, phi: 25 }, H = hMax(s, 50, 1.5)
    expect(fsTalus({ ...s, H }, 50)).toBeCloseTo(1.5, 2)
  })
  it('au-delà de la courbe 90° : talus vertical admissible', () => {
    expect(betaPassant(0.3, 0.2)).toBeNull()
    expect(hPourV(45)).toBeCloseTo(1, 6)
  })
})
