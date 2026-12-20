import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createHash } from 'crypto'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'

/**
 * Filet de sécurité du découpage du moteur : pour chaque essai de la démonstration (14 types), calcul, vues graphiques,
 * lignes transmises à la synthèse et fiche visuelle de laboratoire, figés au caractère près.
 */
const empreinte = (v: unknown) => createHash('sha1').update(JSON.stringify(v, (_k, x) => typeof x === 'function' ? 'ƒ' : x === undefined ? '∅' : x)).digest('hex')
const sur = (f: () => unknown) => { try { return f() } catch (x) { return 'ERREUR ' + String((x as Error).message) } }

describe('essais : calcul et rendu figés', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-01-15T10:00:00Z')) })
  afterAll(() => vi.useRealTimers())
  it('chaque essai de la démonstration', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const out: Record<string, string> = {}
    const n: Record<string, number> = {}
    for (const e of demo.depouillement.essais) {
      const k = `${e.key}/${n[e.key] = (n[e.key] || 0) + 1}`
      const R = sur(() => eng.compute(e))
      out[`${k}/calc`] = empreinte(R)
      out[`${k}/vues`] = empreinte(sur(() => eng.METHODES[e.key].vues?.(e, R)))
      out[`${k}/lignes`] = empreinte(sur(() => [eng.rowOf(e), eng.rowsOf(e), eng.resultOf(e), eng.rowsGD(e), eng.rowsGD(e, 'panda')]))
      out[`${k}/fiche`] = empreinte(sur(() => eng.labViz(e)))
      if (e.key === 'forage') out[`${k}/mwd`] = empreinte(sur(() => eng.mwdAnnot(e, eng.compute(e).rows)))
    }
    out.catalogue = empreinte(eng.CATALOGUE)
    expect(Object.keys(n).length).toBe(14)
    expect(out).toMatchSnapshot()
  })
})
