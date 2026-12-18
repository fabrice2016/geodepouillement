import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { blankProject } from '../normalize'
import type { Project } from '../types'
import { computeEssai, rowsFor } from './api'
import { applyLabPlan, defaultLabForm, labCandidates, parseLabPV, prepareLabImport, pvKind } from './labPv'

/**
 * PV Technosol réels (affaire TEA250285, Saint-Étienne-du-Rouvray), texte positionné extrait par pdf.js puis anonymisé :
 * les valeurs imprimées dans le PV sont prioritaires, le calcul ne sert que pour ce que le PV ne donne pas.
 */
const pages = (n: string) => JSON.parse(readFileSync(join(__dirname, '__fixtures__/pv-reel', n + '.json'), 'utf8'))
const proj = (): Project => ({ ...blankProject(), crs: 'local' })
const applied = (n: string) => {
  const p0 = proj(), M = prepareLabImport([parseLabPV(pages(n), n + '.pdf')], [], p0), a = applyLabPlan(p0, M, defaultLabForm(M))
  return { a, M, p: { ...p0, sondages: a.sondages, depouillement: { essais: a.essais, sondes: a.sondes } } as Project }
}

describe('PV réel EM1 : fiche d\'identification + analyse granulométrique + VBS', () => {
  const pv = parseLabPV(pages('EM1_1.00'), 'EM1_1.00.pdf')
  it('trois pages reconnues, rattachées au même échantillon', () => {
    expect(pages('EM1_1.00').map(pvKind)).toEqual(['fic', 'gra', 'vbs'])
    expect(pv.unk).toEqual([])
    expect(pv.samples).toHaveLength(1)
    const s = pv.samples[0]
    expect(s.h).toMatchObject({ dossier: 'TEA250285', sondage: 'EM1', zEch: [1, 1], zPrel: [1, 1], T: 105, desc: 'Graves sableuses marron', recep: '2025.10.204', dateEssais: '09/10/2025' })
  })
  it('valeurs lues dans le PV', () => {
    const d = pv.samples[0].d
    expect(d.gra.rows).toHaveLength(22)
    expect(d.gra.rows[0]).toEqual({ d: 125, pas: 100 }); expect(d.gra.rows.at(-1)).toEqual({ d: 0.063, pas: 5.3 })
    expect(d.gra.rows.find((r: any) => r.d === 0.2)).toEqual({ d: 0.2, pas: 11.2 })
    expect(d.gra).toMatchObject({ dmax: 57.5, lmax: 99 })
    expect(d.fic).toMatchObject({ wn: 3.2, cls: 'G3', etat: '', cu: '> 6' })
    expect(d.vbs.vbs).toBe(0.32)
  })
  it('essais proposés : valeurs du PV reprises, calcul seulement pour ce que le PV ne donne pas', () => {
    const c = labCandidates(pv.samples[0], proj())
    expect(c.map((x) => x.key)).toEqual(['granulo', 'w'])
    const g = c[0]
    expect(g.par).toEqual({ vbs: 0.32, dmax: 57.5, clsPv: 'G3' })
    expect(g.pvLu).toEqual({ lmax: 99, cu: '> 6', wn: 3.2 })
    expect(g.ovr ?? {}).toEqual({}) // le PV ne donne ni le passant à 80 µm ni le D50 : ils sont calculés sur la courbe
    expect(g.out.p80).toBeCloseTo(6.52, 2); expect(g.out.d50).toBeCloseTo(10.99, 2)
    expect(g.com).toContain('classe GTR du PV : G3'); expect(g.com).toContain('Dmax 57,5 mm')
    expect(c[1].par).toMatchObject({ wd: 3.2, T: 105 }); expect(c[1].out.w).toBe(3.2)
  })
  it('import : essais créés dans EM1 à 1,00 m avec les valeurs du PV', () => {
    const { a } = applied('EM1_1.00')
    expect(a).toMatchObject({ new: 2, rep: 0, sd: ['EM1'] })
    const gra = a.essais.find((e) => e.key === 'granulo')!
    expect(gra.z).toBe(1)
    expect(gra.par).toMatchObject({ vbs: 0.32, dmax: 57.5, clsPv: 'G3' })
    expect((gra as any).pvLu).toMatchObject({ cu: '> 6', lmax: 99 })
    expect(gra.brut).toHaveLength(22)
  })
})

describe('PV réels EM2 et EM3 : indice portant immédiat', () => {
  it('IPI du PV (12) retenu à la place du recalcul sur la courbe (11,5)', () => {
    const pv = parseLabPV(pages('EM2_1.00'), 'EM2_1.00.pdf')
    const c = labCandidates(pv.samples[0], proj())[0]
    expect(c.key).toBe('cbr')
    expect(c.out.IPI).toBeCloseTo(11.54, 1)
    expect(c.ovr).toEqual({ IPI: 12 })
    expect(c.pvLu).toEqual({ ipi: 12, i25: 7, i50: 12, rhod: 1.814, wConf: 2.6, mode: 'OPN' })
    const { a, p } = applied('EM2_1.00')
    const e = a.essais.find((x) => x.key === 'cbr')!
    expect(e.ovr).toEqual({ IPI: 12 }); expect((e as any).pvOvr).toEqual(['IPI'])
    const R = computeEssai(p, e)
    expect(R.out.IPI).toBe(12); expect((R as any).raw.IPI).toBeCloseTo(11.54, 1)

    expect(R.kpis!.map((k) => k.v)).toEqual(['12,0', '7,0', '12,0', expect.any(String)])
    expect(rowsFor(p, e)).toEqual([{ z: 1, CBR: null, IPI: 12 }]) // ligne transmise aux mesures, donc à la coupe, aux profils et à la synthèse
  })
  it('EM3 : IPI recalculé égal à celui du PV, rien à remplacer, mais I(2,5) et I(5) repris du PV', () => {
    const pv = parseLabPV(pages('EM3_1.00'), 'EM3_1.00.pdf')
    const c = labCandidates(pv.samples[0], proj())[0]
    expect(c.ovr).toEqual({}); expect(c.pvLu).toMatchObject({ ipi: 11, i25: 1, i50: 11 })
    const { a, p } = applied('EM3_1.00')
    const e = a.essais.find((x) => x.key === 'cbr')!
    expect(e.ovr).toBeUndefined()
    const R = computeEssai(p, e) as any
    expect(R.pvI).toBe(true); expect(R.out.IPI).toBeCloseTo(11, 6)
    expect(R.kpis.map((k: any) => k.v).slice(0, 3)).toEqual(['11,0', '1,0', '11,0'])
  })
})
