import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import { engine } from '@/core/raw/api'
import { nameKey } from '@/lib/niveau'
import { typeSondageAuto } from '@/core/typeSondage'
import { actions, useProject } from './project'

describe('import de coupes .epf.xml : outil et figurés', () => {
  it('reprend l’outil du sondage, la couleur claire d’une nouvelle lithologie et renvoie les figurés', () => {
    useProject.setState({ project: blankProject() } as never)
    const outil = { k: 'tariere', d: '63', txt: 'Tarière ∅ 63 mm' }
    const r = actions.applyCoupes([
      { sondage: 'SP1', top: 0, base: 0.4, litho: 'Remblais sableux brun', fig: 'Remblais', rgb: '#000000', outil },
      { sondage: 'SP1', top: 0.4, base: 6.5, litho: 'Sable graveleux orangé', fig: 'Sables graveleux', rgb: '#d28732', outil },
      { sondage: 'SP2', top: 0, base: 2, litho: 'Grave', outil: { k: '', d: '76', txt: 'Taillant 76 mm' } },
    ], { create: true, key: nameKey })
    const p = useProject.getState().project
    const sp1 = p.sondages.find((s) => s.name === 'SP1')!, sp2 = p.sondages.find((s) => s.name === 'SP2')!
    expect(sp1.outil).toEqual({ k: 'tariere', d: '63' })
    expect(sp2.outil).toBeUndefined(); expect(sp2.meta).toMatchObject({ outil: 'Taillant 76 mm', diam: '76' })
    const L = (n: string) => p.layers.find((l) => l.name === n)!
    expect(L('Sable graveleux orangé').color).toBe('#d28732')
    expect(L('Remblais sableux brun').color).not.toBe('#000000') // trop sombre : palette par défaut
    expect(r.outils).toBe(2)
    expect(r.figs).toEqual({ [L('Remblais sableux brun').id]: 'Remblais', [L('Sable graveleux orangé').id]: 'Sables graveleux' })
  })
  it('reprend la nappe et sa date ; « Néant » efface la nappe existante', () => {
    useProject.setState({ project: { ...blankProject(), sondages: [{ id: 'A', name: 'SP1', strata: [], data: {}, nappe: 2, nappeDate: '2020-01-01' }, { id: 'B', name: 'SP2', strata: [], data: {}, nappe: 3 }] } } as never)
    const r = actions.applyCoupes([
      { sondage: 'SP1', top: 0, base: 5, litho: 'Limon', sec: true },
      { sondage: 'SP2', top: 0, base: 5, litho: 'Limon', nappe: 1.65, nappeDate: '2023-04-13' },
    ], { create: false, key: nameKey })
    const [a, b] = useProject.getState().project.sondages
    expect([a.nappe, a.nappeDate]).toEqual([undefined, undefined])
    expect([b.nappe, b.nappeDate]).toEqual([1.65, '2023-04-13'])
    expect(r.nappes).toBe(1)
  })
  it('autres niveaux d’eau → équipement (tubage conservé) ; un simple niveau d’eau ne fait pas un piézomètre', () => {
    const tube = { t: 'plein' as const, z0: 0, z1: 3 }
    useProject.setState({ project: { ...blankProject(), sondages: [
      { id: 'A', name: 'SP1', strata: [], data: {} },
      { id: 'B', name: 'PZ2', strata: [], data: {}, equip: { tubes: [tube], fills: [], eau: [{ z: 9 }], capot: 'aucun', fond: true } },
      { id: 'C', name: 'SP3', strata: [], data: {}, equip: { tubes: [], fills: [], eau: [{ z: 9 }], capot: 'aucun', fond: true } },
    ] } } as never)
    const row = (sondage: string, autres: { z: number; date?: string }[]) => ({ sondage, top: 0, base: 5, litho: 'Limon', nappe: 1.65, autres })
    const r = actions.applyCoupes([row('SP1', [{ z: 2.05, date: '2023-04-13' }]), row('PZ2', [{ z: 2.5 }]), row('SP3', [])], { create: false, key: nameKey })
    const [a, b, c] = useProject.getState().project.sondages
    expect(a.equip?.eau).toEqual([{ z: 2.05, date: '2023-04-13' }])
    expect(b.equip).toMatchObject({ tubes: [tube], eau: [{ z: 2.5 }] })
    expect(c.equip).toBeUndefined()
    expect(r.eaux).toBe(2)
    expect(typeSondageAuto(a)).not.toMatch(/piézomètre/)
    expect(typeSondageAuto({ ...a, name: 'SP4', equip: b.equip })).toMatch(/équipé en piézomètre/)
  })
  it('rapproche les noms de motifs Jean Lutz des figurés des coupes', () => {
    const f = engine.coupeApi.cpAutoFig
    expect([f('Remblais'), f('Sables graveleux'), f('Sable'), f('Argile'), f('Craie')]).toEqual(['remblai', 'sabgrav', 'sable', 'argile', 'craie'])
  })
})
