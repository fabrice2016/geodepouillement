import { describe, expect, it } from 'vitest'
import { classify, critClass, CRIT } from './agress'

describe('agressivité NF EN 206', () => {
  it('sol : sulfates et Baumann-Gully', () => {
    expect(classify('sol', { z: 1, SO4: 450, lt_SO4: 1, BG: 19 }).cls).toBe(0)
    expect(classify('sol', { z: 1, SO4: 2500, BG: 50 }).cls).toBe(1)
    expect(classify('sol', { z: 1, SO4: 5000 }).cls).toBe(2)
    expect(classify('sol', { z: 1, SO4: 2500, BG: 250 }).cls).toBe(2) // deux caractéristiques en XA1 : classe supérieure
  })
  it('eau : pH et bornes', () => {
    const pH = CRIT.eau.find((c) => c.k === 'pH')!
    expect(critClass(pH, 7)).toBe(0); expect(critClass(pH, 6.5)).toBe(1); expect(critClass(pH, 5)).toBe(2); expect(critClass(pH, 4.2)).toBe(3)
    expect(classify('eau', { z: 3, SO4: 700, pH: 7.2 }).cls).toBe(2)
  })
})
