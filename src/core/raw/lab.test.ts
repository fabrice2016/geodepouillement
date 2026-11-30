import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'

describe('visuels de laboratoire du moteur', () => {
  it('génère une fiche visuelle pour chaque type d’essai de laboratoire et le SPT', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const seen = new Set<string>()
    const missing: string[] = []
    for (const e of demo.depouillement.essais) {
      if (seen.has(e.key)) continue
      seen.add(e.key)
      if (!['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'spt'].includes(e.key)) continue
      const v = eng.labViz(e)
      if (!v || !v.g.length) missing.push(e.key)
    }
    expect(missing).toEqual([])
  })
})
