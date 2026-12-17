import { describe, expect, it } from 'vitest'
import { labCandidates, parseLabPV, pvKind } from './labPv'

// PV « Indice portant immédiat » (NF P 94-078) : lignes { y, items: [{ s, x, y }] } comme celles de pdf.js
const L = (y: number, ...a: [string, number][]) => ({ y, ly: y, items: a.map(([s, x]) => ({ s, x, y })) })
const page = [
  L(800, ['Indice Portant Immédiat', 300]), L(780, ['Mesure sur échantillon compacté dans le moule CBR', 300]),
  L(740, ['Dossier :', 60], ['TEA250285', 200], ['Date des essais :', 400], ['20/10/2025', 600]),
  L(700, ['Sondage n° :', 400], ['EM3', 600]),
  L(680, ['Prof.échantillon (m) :', 400], ['1.00', 600]), L(660, ['Prof.prélt (m) :', 400], ['1.00', 600]),
  L(500, ['mode de compactage', 60], ['OPN', 200]), L(490, ['densité sèche', 60], ['ρd (t/m3) = 1,894', 200]), L(480, ['teneur en eau de confection', 60], ['w (%) = 2,8', 200], ['IPI =', 400], ['11', 440]),
  L(440, ['Enfoncement (mm)', 60], ...['0', '0,5', '1', '1,25', '2', '2,5', '5', '7', '10'].map((v, i) => [v, 200 + 30 * i] as [string, number])),
  L(430, ['Effort en (kN)', 60], ...['0,0', '0,0', '0,0', '0,0', '0,1', '0,2', '2,2', '3,4', '3,1'].map((v, i) => [v, 200 + 30 * i] as [string, number])),
]
describe('PV Indice Portant Immédiat', () => {
  it('reconnu, lu et proposé comme essai CBR/IPI', () => {
    expect(pvKind(page as any)).toBe('ipi')
    const pv = parseLabPV([page as any], 'EM3_1.00.pdf')
    expect(pv.samples).toHaveLength(1)
    const x = pv.samples[0].d.ipi
    expect(x.rows).toHaveLength(9); expect(x.rhod).toBe(1.894); expect(x.w).toBe(2.8); expect(x.ipi).toBe(11); expect(x.mode).toBe('OPN')
    const c = labCandidates(pv.samples[0], { sondages: [], layers: [], par: {}, depouillement: { essais: [] } } as any)[0]
    expect(c.key).toBe('cbr'); expect(c.par.type).toBe('IPI')
    expect(Math.round(c.out.IPI as number)).toBe(11)
    expect(c.com).toMatch(/OPN/)
  })
})
