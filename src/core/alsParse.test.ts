import { describe, expect, it } from 'vitest'
import { matchSondage, parseAls, parseDesig } from './alsParse'

const L = (y: number, ...it: [string, number][]) => ({ y, items: it.map(([s, x]) => ({ s, x, w: s.length * 4 })) })
describe('rapports de laboratoire (agressivité)', () => {
  it('désignations', () => {
    expect(parseDesig('SC4_1.30-1.45')).toEqual({ sd: 'SC4', z0: 1.3, z1: 1.45 })
    expect(parseDesig('SC1 2.40-2.50')).toEqual({ sd: 'SC1', z0: 2.4, z1: 2.5 })
    expect(parseDesig('RF1 + RF2 0.00-1.00').sd).toBeUndefined()
    expect(parseDesig('Pz 2').sd).toBe('Pz2')
    expect(matchSondage('SC04', [{ id: 'a', name: 'SC4' }])).toBe('a')
  })
  it('tableau eau : une colonne par échantillon', () => {
    const r = parseAls([
      L(700, ["N° d'échantillon", 50], ['26-000001-01', 540], ['26-000001-02', 720]),
      L(680, ["Désignation d'échantillon", 50], ['Unité', 420], ['Pz1', 590], ['Pz 2', 770]),
      L(600, ['Analyse physique', 50]),
      L(580, ['pH', 50], ['E/L', 420], ['6,8 (#)', 560], ['6,6 (#)', 740]),
      L(560, ['Dioxyde de carbone agressif', 50], ['mg/l E/L', 410], ['50 (A)', 565], ['66 (A)', 745]),
      L(540, ['Sulfates (SO4)', 50], ['mg/l E/L', 410], ['8,0 (A)', 560], ['<5 (A)', 745]),
      L(520, ['Magnésium (Mg)', 50], ['mg/l E/L', 410], ['3,1 (A)', 560], ['9,4 (A)', 740]),
      L(500, ["Type d'échantillon :", 50], ['Eau souterraine', 540], ['Eau souterraine', 720]),
    ])
    expect(r.samples.map((s) => s.sd)).toEqual(['Pz1', 'Pz2'])
    expect(r.samples[0].type).toBe('eau')
    expect(r.samples[0].vals).toMatchObject({ pH: { v: 6.8 }, CO2: { v: 50 }, SO4: { v: 8 }, Mg: { v: 3.1 } })
    expect(r.samples[1].vals.SO4).toEqual({ v: 5, lt: true })
  })
})
