import { describe, expect, it } from 'vitest'
import { pv, TEST } from './catalog'
import { actions, useProject } from '@/store/project'
import { blankProject } from './normalize'
import type { Project, Row } from './types'

const P = (id: string) => TEST.pressio.derived.find((d) => d.id === id)!
const ctx = { proj: { par: {} } as unknown as Project, sd: { data: {}, strata: [] } as never }
const val = (id: string, r: Record<string, number | null>) => pv('pressio', { ...P(id), derived: true } as never, r as Row, ctx)

describe('pressiomètre : Pl* et Pf* importés du bilan', () => {
  it('la valeur importée est utilisée telle quelle, le calcul Pl − p0 sinon', () => {
    expect(val('Pls', { z: 1, Pl: 4.4, Pf: 3.27, Pls: 4.34, Pfs: 3.21 })).toBe(4.34)
    expect(val('Pfs', { z: 1, Pl: 4.4, Pf: 3.27, Pls: 4.34, Pfs: 3.21 })).toBe(3.21)
    expect(val('Pls', { z: 1, Pl: 4.4, Pf: 3.27, p0: 0.06 })).toBeCloseTo(4.34, 6)
  })
  it('modifier Pl, Pf ou p0 abandonne la valeur importée correspondante', () => {
    const p = { ...blankProject(), sondages: [{ id: 'S1', name: 'SP1', strata: [], data: { pressio: [{ z: 1, EM: 20, Pl: 4.4, Pf: 3.27, Pls: 4.34, Pfs: 3.21 }] } }] } as unknown as Project
    useProject.setState({ project: p } as never)
    actions.updateRow('S1', 'pressio', 0, 'Pl', 4.5)
    let r: any = useProject.getState().project.sondages[0].data.pressio[0]
    expect(r.Pls).toBeUndefined(); expect(r.Pfs).toBe(3.21)
    actions.updateRow('S1', 'pressio', 0, 'p0', 0.1)
    r = useProject.getState().project.sondages[0].data.pressio[0]
    expect(r.Pfs).toBeUndefined()
  })
})
