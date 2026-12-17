import { describe, expect, it } from 'vitest'
import { gtrClass, gtrEtat, gtrMeteo, gtrUse, pvOpt } from './gtr'

// Seuils de l'annexe 1 du guide GTR (fascicule 2) : pages 12 à 18
describe('gtrClass — sols fins (> 35 % < 63 µm)', () => {
  it.each([[12, 'F1'], [13, 'F2'], [22, 'F2'], [23, 'F3'], [40, 'F3'], [41, 'F4'], [55, 'F4'], [56, 'F4+']])('IP %s → %s', (ip, c) => {
    expect(gtrClass(60, 90, 10, ip, null, null).cls).toBe(c)
  })
  it.each([[2.5, 'F1'], [2.6, 'F2'], [6, 'F2'], [7, 'F3'], [8, 'F3'], [8.5, 'F4']])('VBS %s → %s', (v, c) => {
    expect(gtrClass(60, 90, 10, null, v, null).cls).toBe(c)
  })
  it('35 % exactement = sol intermédiaire', () => expect(gtrClass(35, 80, 10, 5, null, null).cls).toBe('I1'))
})

describe('gtrClass — sols intermédiaires et grenus', () => {
  it('I1 / I2 par VBS (1,5) puis IP (12)', () => {
    expect(gtrClass(25, 80, 10, null, 1.5, null).cls).toBe('I1')
    expect(gtrClass(25, 80, 10, null, 1.6, null).cls).toBe('I2')
    expect(gtrClass(25, 80, 10, 12, null, null).cls).toBe('I1')
    expect(gtrClass(25, 80, 10, 13, null, null).cls).toBe('I2')
  })
  it('S1 à S4 : Cu 6 et 5 % de fines', () => {
    expect(gtrClass(3, 100, 5, null, null, 8).cls).toBe('S1')
    expect(gtrClass(3, 100, 5, null, null, 3).cls).toBe('S2')
    expect(gtrClass(10, 100, 5, null, null, 8).cls).toBe('S3')
    expect(gtrClass(10, 100, 5, null, null, 3).cls).toBe('S4')
  })
  it('G1 à G4 : fraction 2/63 > fraction 0,063/2', () => {
    expect(gtrClass(3, 30, 40, null, null, 8).cls).toBe('G1')
    expect(gtrClass(3, 30, 40, null, null, 3).cls).toBe('G2')
    expect(gtrClass(10, 30, 40, null, null, 8).cls).toBe('G3')
    expect(gtrClass(10, 30, 40, null, null, 3).cls).toBe('G4')
  })
  it('Dmax > 63 mm : VC, rattachée à la fraction 0/63', () => {
    const k = gtrClass(60, 90, 100, 30, null, null)
    expect(k.cls).toBe('VC'); expect(k.sub).toBe('F3')
  })
})

describe('gtrUse / gtrMeteo — insensibilité à l\'eau', () => {
  it('≤ 5 % et VBS < 0,2 ; 5-10 % et VBS < 0,1', () => {
    expect(gtrUse('G1', 3, 0.15)!.rem[0]).toBe('ok')
    expect(gtrUse('G3', 8, 0.05)!.rem[0]).toBe('ok')
    expect(gtrUse('G3', 8, 0.15)!.rem[0]).toBe('cond')
  })
  it('10-12 % : CBRi requis, donc sensible par prudence', () => {
    expect(gtrUse('G3', 11, 0.05)!.rem[0]).toBe('cond')
    expect(gtrMeteo('G3', 11, 0.05)!.cells[2].c).toBe('0111')
  })
})

describe('gtrEtat — Ic', () => {
  it('F2 : th ≤ 0,95 < h ≤ 1,05 < m ≤ 1,15 < s ≤ 1,3 < ts', () => {
    expect(['F2'].flatMap((k) => [0.9, 1, 1.1, 1.2, 1.4].map((i) => gtrEtat(k, i)))).toEqual(['th', 'h', 'm', 's', 'ts'])
  })
  it('F3, F4, I2', () => {
    expect(gtrEtat('F3', 1.25)).toBe('s'); expect(gtrEtat('F3', 1.26)).toBe('ts')
    expect(gtrEtat('F4', 0.8)).toBe('th'); expect(gtrEtat('F4', 1.2)).toBe('s')
    expect(gtrEtat('I2', 1.15)).toBe('m'); expect(gtrEtat('I2', 1.25)).toBe('s')
  })
})

describe('pvOpt — classe lue sur le PV', () => {
  it('VC2G1 ins → G1 sans état ; F2 th → F2 très humide ; S11 → S1 ; vide → rien', () => {
    expect(pvOpt('VC2G1 ins')).toEqual({ cls: 'G1' }); expect(pvOpt('F2 th')).toEqual({ cls: 'F2', etat: 'th' })
    expect(pvOpt('S11')).toEqual({ cls: 'S1' }); expect(pvOpt(null)).toEqual({})
  })
})
