import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'

const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
describe('moteur des essais bruts', () => {
  it('calcule tous les essais de la démo sans erreur', () => {
    const S: any = { proj: demo, dep: demo.depouillement }
    const eng = createEngine(S)
    const byKey: Record<string, number> = {}
    let bad = 0
    for (const e of demo.depouillement.essais) {
      const r = eng.compute(e)
      byKey[e.key] = (byKey[e.key] || 0) + 1
      if (r.flags?.some((f: any) => /Erreur de calcul/.test(f.t))) bad++
    }
    expect(bad).toBe(0)
    const p = demo.depouillement.essais.find((e: any) => e.key === 'pressio')
    const r = eng.compute(p)
    expect(r.out.EM).toBeGreaterThan(0)
  })

  it('pressiomètre : alerte quand p2 s’écarte de pfMi, jamais d’extrapolation de pLM', () => {
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const base = demo.depouillement.essais.find((e: any) => e.key === 'pressio')
    const n = base.brut.length
    let avec = 0, sans = 0
    for (let i2 = 2; i2 < n; i2++) {
      const e = JSON.parse(JSON.stringify(base)); e.bornes = { auto: false, i1: 0, i2, pf: null }
      const r = eng.compute(e)
      const alerte = r.flags.some((f: any) => /s'écarte de pfMi/.test(f.t))
      const attendu = typeof r.pfMi === 'number' && r.p2 > 0 && Math.abs(r.p2 - r.pfMi) / r.p2 > 0.2
      expect(alerte).toBe(attendu)
      alerte ? avec++ : sans++
      expect(r.pl?.mode).not.toBe('extrapolée')                                   // pas d'extrapolation de pLM
      if (r.pl?.mode === 'dernier palier') expect(r.out.Pl).toBeCloseTo(r.pts[r.pts.length - 1].P, 9) // « pLM > p »
    }
    expect(avec + sans).toBeGreaterThan(0)
  })
})
