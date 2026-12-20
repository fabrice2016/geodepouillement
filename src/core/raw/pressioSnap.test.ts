import { describe, expect, it } from 'vitest'
import { createHash } from 'crypto'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'

/**
 * Filet de sécurité du découpage du moteur : calcul pressiométrique de chaque essai de la démonstration (résultats,
 * lignes transmises, vues graphiques, étalonnage des sondes), pour chaque méthode de pe(V), figé au caractère près.
 */
const empreinte = (v: unknown) => createHash('sha1').update(JSON.stringify(v, (_k, x) => typeof x === 'function' ? 'ƒ' : x)).digest('hex')

describe('pressiomètre : calcul figé', () => {
  for (const meth of ['', 'lineaire', 'puissance', 'hyperbole']) it(`résultats identiques (pe : ${meth || 'par défaut'})`, () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    if (meth) (demo.depouillement.sondes || []).forEach((s: any) => {
      s.peMethod = meth
      // étalonnage à l'air (pe croissante, volume qui sature) et calibrage dans le tube (droite Vr = Vp + a·pr)
      s.eta.rows = [[0, 0], [0.04, 60], [0.07, 150], [0.09, 250], [0.11, 350], [0.13, 450], [0.16, 550], [0.2, 640], [0.26, 700]].map(([p, v60]) => ({ p, v60 }))
      s.cal.rows = [[0.5, 40], [1, 52], [2, 61], [3, 66], [4, 70], [5, 74], [6, 78]].map(([p, v60]) => ({ p, v60 }))
      s.Vcdir = null
    })
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const out: Record<string, string> = {}
    ;(demo.depouillement.sondes || []).forEach((s: any) => { out[`sonde/${s.nom || s.id}`] = empreinte(eng.sondeCalc(s)) })
    const P = demo.depouillement.essais.filter((e: any) => e.key === 'pressio')
    P.forEach((e: any, i: number) => {
      const R = eng.compute(e)
      out[`${i}/calc`] = empreinte(R)
      out[`${i}/lignes`] = empreinte([eng.rowOf(e), eng.rowsOf(e), eng.resultOf(e), eng.rowsGD(e)])
      out[`${i}/vues`] = empreinte(eng.METHODES.pressio.vues(e, R))
      out[`${i}/points`] = empreinte(eng.METHODES.pressio.points(e, { proj: demo, sd: demo.sondages.find((s: any) => s.id === e.sd) }))
    })
    expect(P.length).toBeGreaterThan(20)
    expect(out).toMatchSnapshot()
  })
})
