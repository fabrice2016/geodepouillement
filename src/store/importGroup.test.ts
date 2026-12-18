/** Aperçus d'import validés : coupes + essais (ou PV + analyses chimiques) enregistrés en un seul pas d'historique */
import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import { nameKey } from '@/lib/niveau'
import { applyChem, chemToTake, type ChemRow } from '@/lib/chemImport'
import { actions, useProject } from './project'

describe('import en un seul Ctrl+Z', () => {
  it('group : plusieurs modifications, un seul pas d’historique ; Ctrl+Z revient à l’état d’avant', () => {
    useProject.setState({ project: blankProject(), past: [], future: [] } as never)
    useProject.getState().edit((d) => { d.name = 'Avant' })
    const before = useProject.getState().project, n0 = useProject.getState().past.length
    useProject.getState().group(() => {
      actions.applyCoupes([{ sondage: 'SC1', top: 0, base: 1.5, litho: 'Marne' }, { sondage: 'TA1', top: 0, base: 3, litho: 'Sable' }], { create: true, key: nameKey })
      useProject.getState().edit((d) => { d.sondages[0].nappe = 2 }, { merge: 'x' })
      useProject.getState().edit((d) => { d.sondages[1].zt = 103 })
    })
    const p = useProject.getState().project
    expect(p.sondages.map((s) => s.name)).toEqual(['SC1', 'TA1'])
    expect(useProject.getState().past.length).toBe(n0 + 1)
    useProject.getState().undo()
    expect(useProject.getState().project).toBe(before)
  })

  it('group sans modification : historique inchangé', () => {
    const n0 = useProject.getState().past.length
    useProject.getState().group(() => {})
    expect(useProject.getState().past.length).toBe(n0)
  })

  it('analyses chimiques : échantillons cochés et rattachés seulement, même profondeur remplacée', () => {
    useProject.setState({ project: { ...blankProject(), sondages: [{ id: 'S1', name: 'SC4', strata: [], data: {} }] } } as never)
    const rows: ChemRow[] = [
      { id: 'A1', desig: 'SC4_1.30-1.45', type: 'sol', z0: 1.3, z1: 1.45, vals: { SO4: { v: 1200 }, pH: { v: 7.2 } }, xaLab: 1, on: true, sdId: 'S1' } as never,
      { id: 'A2', desig: 'SC4 eau', type: 'eau', z0: 3, vals: { SO4: { v: 50, lt: true } }, xaLab: null, on: true, sdId: 'S1' } as never,
      { id: 'A3', desig: '??', type: 'sol', vals: { SO4: { v: 10 } }, xaLab: null, on: true } as never, // sans sondage : ignoré
      { id: 'A4', desig: 'SC4_5', type: 'sol', z0: 5, vals: { SO4: { v: 10 } }, xaLab: null, on: false, sdId: 'S1' } as never, // décoché
    ]
    expect(chemToTake(rows).map((r) => r.id)).toEqual(['A1', 'A2'])
    let n = 0
    useProject.getState().edit((d) => { n = applyChem(d, rows) })
    useProject.getState().edit((d) => { applyChem(d, [{ ...rows[0], vals: { SO4: { v: 900, lt: false } } } as ChemRow]) })
    const sd = useProject.getState().project.sondages[0]
    expect(n).toBe(2)
    expect(sd.data.agsol).toEqual([{ z: 1.3, zb: 1.45, SO4: 900, xaLab: 1 }])
    expect(sd.data.ageau).toEqual([{ z: 3, SO4: 50, lt_SO4: 1 }])
  })
})
