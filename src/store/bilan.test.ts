import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import { computeEssai, depOf } from '@/core/raw/api'
import { pfNet, plNet } from '@/core/raw/net'
import type { Project } from '@/core/types'
import { rawActions } from './raw'
import { useProject } from './project'

const ROWS = [
  { sondage: 'SP1', row: { z: 1, EM: 26.47, Pl: 1.69, Pf: 1.2, Pls: 1.69, Pfs: 1.19 } },
  { sondage: 'SP1', row: { z: 7, EM: 32.6, Pl: 4.4, Pf: 3.27, Pls: 4.34, Pfs: 3.21 } },
]
const start = () => useProject.setState({ project: { ...blankProject(), sondages: [{ id: 'S1', name: 'SP1', strata: [], data: {} }] } as unknown as Project } as never)

describe('import du bilan pressiométrique dans Essais bruts', () => {
  it('crée des essais retenus, conserve Pl* et Pf*, alimente les mesures, et la réimportation met à jour', () => {
    start()
    expect(rawActions.importBilan(ROWS, { replace: false, create: true }, 'bilan.txt')).toMatchObject({ created: 2, updated: 0 })
    let p = useProject.getState().project
    const es = [...depOf(p).essais].sort((a, b) => a.z - b.z)
    expect(es.map((e) => e.statut)).toEqual(['retenu', 'retenu'])
    const R = computeEssai(p, es[1]).out as Record<string, number>
    expect([R.EM, R.Pl, R.Pf]).toEqual([32.6, 4.4, 3.27]); expect([plNet(R), pfNet(R)]).toEqual([4.34, 3.21])
    expect(p.sondages[0].data.pressio).toMatchObject([{ z: 1, EM: 26.47, Pls: 1.69, Pfs: 1.19 }, { z: 7, EM: 32.6, Pls: 4.34, Pfs: 3.21 }])
    expect(rawActions.importBilan(ROWS, { replace: false, create: true }, 'bilan.txt')).toMatchObject({ created: 0, updated: 2 })
    p = useProject.getState().project
    expect(depOf(p).essais).toHaveLength(2)
  })
  it('une valeur saisie dans Essais bruts reprend la main sur la valeur nette importée', () => {
    start(); rawActions.importBilan(ROWS, { replace: false, create: true }, 'b.txt')
    const e = depOf(useProject.getState().project).essais.find((x) => x.z === 7)!
    rawActions.patch(e.id, (d) => { const o = { ...(d.ovr ?? {}) }; o.Pl = 4.5; delete o.Pls; d.ovr = o })
    const R = computeEssai(useProject.getState().project, depOf(useProject.getState().project).essais.find((x) => x.z === 7)!).out as Record<string, number>
    expect(plNet(R)).toBeCloseTo(4.5 - 0.06, 6); expect(pfNet(R)).toBe(3.21)
  })
})
