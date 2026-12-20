import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createHash } from 'crypto'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'

/**
 * Filet de sécurité du découpage du moteur : les coupes imprimables de la démonstration, dans plusieurs réglages, doivent
 * rester identiques au caractère près (empreinte SHA-1 du SVG de chaque variante).
 */
const VARIANTES: Record<string, Record<string, unknown>> = {
  defaut: {},
  portrait: { orient: 'p' },
  formation: { g: { nomMode: 'strat' } },
  facies: { g: { nomMode: 'litho', wNm: 30 } },
  toutesPistes: { all: true, off: {} },
  edition: { edit: true },
}
const empreinte = (s: string) => createHash('sha1').update(s).digest('hex')

describe('coupes imprimables : rendu figé', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-01-15T10:00:00Z')) })
  afterAll(() => vi.useRealTimers())
  it('SVG identique pour chaque sondage et chaque variante', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    // deux faciès d'une même formation, une couleur de formation : chemins « formation » du rendu couverts
    if (demo.layers?.length >= 2) { demo.layers[0].form = 'Formation A'; demo.layers[1].form = 'Formation A'; demo.formations = [{ name: 'Formation A', color: '#123456' }] }
    const A = createEngine({ proj: demo, dep: demo.depouillement }).coupeApi
    const out: Record<string, string> = {}
    for (const sd of demo.sondages) for (const [k, v] of Object.entries(VARIANTES)) {
      const { edit, ...o } = v as { edit?: boolean }
      const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null, ...o }
      out[`${sd.name}/${k}`] = empreinte(A.coupeBuild(C, !!edit).html)
    }
    expect(Object.keys(out).length).toBeGreaterThan(10)
    expect(out).toMatchSnapshot()
  })
})
