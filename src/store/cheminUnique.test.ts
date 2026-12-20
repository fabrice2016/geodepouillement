import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import { depOf } from '@/core/raw/api'
import type { Project } from '@/core/types'
import { essaisSous, rawActions } from './raw'
import { useProject } from './project'

const DIRECT = [{ z: 1, EM: 26.47, Pl: 1.69, Pf: 1.2 }, { z: 3, EM: 12.1, Pl: 0.9, Pf: 0.6 }]
const start = () => useProject.setState({ project: { ...blankProject(), sondages: [{ id: 'S1', name: 'SP1', strata: [], data: { pressio: DIRECT.map((r) => ({ ...r })) } }] } as unknown as Project } as never)
const sd = () => useProject.getState().project.sondages[0]

describe('un seul chemin de données : mesures directes converties en essais bruts', () => {
  it('convertit les mesures pressiométriques saisies directement, valeurs inchangées', () => {
    start()
    expect(essaisSous(useProject.getState().project, 'S1', 'pressio')).toHaveLength(0)
    expect(rawActions.convertirMesures('S1', 'pressio')).toBe(2)
    const p = useProject.getState().project
    expect(depOf(p).essais.map((e) => e.statut)).toEqual(['retenu', 'retenu'])
    expect(essaisSous(p, 'S1', 'pressio')).toHaveLength(2)
    expect(sd().data.pressio.map((r) => [r.z, r.EM])).toEqual([[1, 26.47], [3, 12.1]])
  })
  it('ne reconvertit pas, et refuse les types sans essai brut équivalent', () => {
    start(); rawActions.convertirMesures('S1', 'pressio')
    expect(rawActions.convertirMesures('S1', 'pressio')).toBe(0)
    expect(rawActions.convertirMesures('S1', 'agsol')).toBe(0)
  })
  it('après conversion, écarter un essai retire sa mesure sans toucher aux autres', () => {
    start(); rawActions.convertirMesures('S1', 'pressio')
    const e = depOf(useProject.getState().project).essais.find((x) => x.z === 3)!
    rawActions.patch(e.id, (d) => { d.statut = 'ecarte'; d.motif = 'Sonde éclatée' })
    expect(sd().data.pressio.map((r) => r.z)).toEqual([1])
    expect(sd().data.pressio[0].EM).toBe(26.47)
  })
})
