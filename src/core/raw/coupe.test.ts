import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'
describe('coupes imprimables du moteur', () => {
  it('construit les pages SVG avec les réglages par défaut', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const A = eng.coupeApi
    const sd = demo.sondages.find((s: any) => s.name === 'SP02')
    const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null }
    const r = A.coupeBuild(C, false)
    expect(r.pages).toBeGreaterThan(0)
    expect(r.html.length).toBeGreaterThan(5000)
    expect(A.coupeUnion(C).length).toBeGreaterThan(2)
  })
})
