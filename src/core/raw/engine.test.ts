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
    console.log(byKey)
    expect(bad).toBe(0)
    const p = demo.depouillement.essais.find((e: any) => e.key === 'pressio')
    const r = eng.compute(p)
    console.log(Object.keys(r), JSON.stringify(r.out))
    expect(r.out.EM).toBeGreaterThan(0)
  })
})
