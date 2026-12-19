import { describe, expect, it } from 'vitest'
import { blankProject, normalizeProject, toLegacyJson } from '@/core/normalize'
import { depOf, engine } from '@/core/raw/api'
import { medianeEtal } from '@/core/raw/etal'
import type { Project } from '@/core/types'
import { foreuseActions } from './raw'
import { useProject } from './project'

const essai = (id: string, par: Record<string, number | null> = {}) => engine.normEssai({ id, sd: 'S1', key: 'forage', z: 0, statut: 'retenu', par, brut: [] })
const start = () => useProject.setState({ project: { ...blankProject(), sondages: [{ id: 'S1', name: 'F1', strata: [], data: {} }],
  depouillement: { app: 'DepouillementEssais', version: 2, essais: [essai('E1'), essai('E2', { cPOd: 9 })], sondes: [] } } as unknown as Project } as never)
const par = (id: string) => depOf(useProject.getState().project).essais.find((e) => e.id === id)!.par

describe('foreuses des paramètres de forage', () => {
  it('rattacher recopie les constantes et ne remplit que l’étalonnage vide', () => {
    start()
    const id = foreuseActions.add('Atelier A')
    foreuseActions.patch(id, (f) => { f.Sv = 50; f.km = 1.2; f.cal = { cPOd: 5, cPOf: 6, cVIAd: 220 } })
    foreuseActions.attach(['E1', 'E2'], id)
    expect(par('E1')).toMatchObject({ Sv: 50, km: 1.2, cPOd: 5, cPOf: 6, cVIAd: 220 })
    expect(par('E2')).toMatchObject({ Sv: 50, cPOd: 9, cPOf: 6 })
    foreuseActions.patch(id, (f) => { f.Sv = 60; f.cal.cPOd = 4 })
    expect(par('E1')).toMatchObject({ Sv: 60, cPOd: 5 })        // constante suivie, étalonnage propre au forage conservé
    foreuseActions.applyCal(id, 'tout')
    expect([par('E1').cPOd, par('E2').cPOd]).toEqual([4, 4])
  })
  it('supprimer détache les forages, et la bibliothèque survit à l’export puis à la réimportation', () => {
    start()
    const id = foreuseActions.add(); foreuseActions.attach(['E1'], id)
    const back = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(useProject.getState().project))))!
    expect(depOf(back).foreuses.map((f) => f.id)).toEqual([id]); expect(depOf(back).essais.find((e) => e.id === 'E1')!.foreuse).toBe(id)
    foreuseActions.remove(id)
    expect(depOf(useProject.getState().project).foreuses).toEqual([]); expect(depOf(useProject.getState().project).essais[0].foreuse).toBeNull()
  })
  it('crée une foreuse par machine des relevés et y rattache les forages libres', () => {
    start()
    useProject.getState().edit((d) => { d.sondages[0].meta = { machine: 'SOCOMAFOR 25' } })
    expect(foreuseActions.fromMachines()).toEqual({ creees: 1, rattaches: 2 })
    const dep = depOf(useProject.getState().project)
    expect(dep.foreuses.map((f) => f.nom)).toEqual(['SOCOMAFOR 25']); expect(dep.essais.every((e) => e.foreuse === dep.foreuses[0].id)).toBe(true)
    expect(foreuseActions.fromMachines()).toEqual({ creees: 0, rattaches: 0 })
  })
  it('valeur d’étalonnage = médiane hors des 10 premiers cm, arrondie', () => {
    const rows = [{ z: 0.02, PO: 40 }, { z: 0.1, PO: 5.123 }, { z: 0.2, PO: 6.2 }, { z: 0.3, PO: 4.9 }, { z: 0.4, PO: null }]
    expect(medianeEtal(rows, 'PO')).toBe(5.12)
    expect(medianeEtal([{ z: 0.5, VIA: 219.6 }], 'VIA')).toBe(220)
    expect(medianeEtal([], 'CR')).toBeNull()
  })
})
