import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'

const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))

/* Essai pressiométrique « SP6 2,00 m » (relevés EXPRS, procédure A, sonde de calibrage nul : pe = 0, a = 0, Vc saisi) */
const brut = [[0, 25.5, 42], [0.045, 69.5, 72.5], [0.105, 96.5, 102], [0.145, 129, 133.5], [0.195, 165, 172.5], [0.245, 207.5, 213.5], [0.295, 242, 250], [0.345, 285.5, 296.5], [0.395, 342, 355.5], [0.45, 407, 421]]
  .map(([p, v30, v60]) => ({ p, v15: v30, v30, v60 }))

function essai(bornes: any) {
  const proj = JSON.parse(JSON.stringify(demo))
  const so = proj.depouillement.sondes[0]
  Object.assign(so, { lc: 210, di: 65, dc: 59, dci: 44, unitP: 'MPa', modeCal: 'direct', modeEta: 'direct', Vcdir: 551.78, a: 1.722, Vp: 145.06, pe: [[0, 0], [600, 0]] })
  const e = JSON.parse(JSON.stringify(proj.depouillement.essais.find((x: any) => x.key === 'pressio')))
  Object.assign(e, { sonde: so.id, z: 2, par: { proc: 'A', unitP: 'MPa', hc: 0, gi: 10, tube: 'fendu', nu: 0.33 }, brut, bornes, p0: { mode: 'saisi', val: 0.018 } })
  delete e.calibEff; delete e.resultat
  return createEngine({ proj, dep: proj.depouillement }).compute(e)
}

describe('pLM : extrapolation permise par la norme, choisie par l’utilisateur', () => {
  const b = { auto: false, i1: 4, i2: 6, pf: null }
  it('permise (≥ 2 paliers après pfM) mais non choisie : « pLM > dernier palier »', () => {
    const r = essai(b)
    expect(r.extrapDispo).toBe(true)
    expect(r.pl.mode).toBe('dernier palier')
    expect(r.out.Pl).toBeCloseTo(r.pts[r.pts.length - 1].P, 9)
    expect(r.plExtrap.pl).toBeGreaterThanOrEqual(r.out.Pl)       // D.6 : pLM extrapolée ≥ dernière pression corrigée
  })
  it('choisie : valeur extrapolée retenue (plus basse erreur moyenne, D.4.4)', () => {
    const r = essai({ ...b, extrap: true })
    expect(r.pl.mode).toBe('extrapolée')
    expect(r.out.Pl).toBe(r.plExtrap.pl)
    expect(r.out.Pl).toBeGreaterThanOrEqual(r.pts[r.pts.length - 1].P)
  })
  it('non permise (moins de 2 paliers après pfM) : jamais extrapolée, même si demandé', () => {
    const r = essai({ auto: false, i1: 4, i2: 9, pf: null, extrap: true })     // p2 = dernier palier : aucun palier après pfM
    expect(r.extrapDispo).toBeFalsy()
    expect(r.pl.mode).toBe('dernier palier')
    expect(r.plNote).toMatch(/^pLM > /)
  })
})
