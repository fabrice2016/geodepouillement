import { describe, expect, it } from 'vitest'
import { blankProject } from './normalize'
import { profileLayers } from './applyProfile'
import { actions, useProject } from '@/store/project'
import type { Layer } from './types'

const L = (id: string, base?: number): Layer => ({ id, name: id, color: '#cccccc', prof: 'P0', base })

describe('moveLayer', () => {
  it('garde les limites en place et déplace la lithologie', () => {
    const p = { ...blankProject(), layers: [L('Remblai', 2.3), L('Limon', 3.4), L('Craie', 8), L('Molle', 8), L('Fond')] }
    p.profiles = [{ id: 'P0', name: 'Profil' }]
    useProject.setState({ project: p })
    actions.moveLayer('Craie', 0)
    let ls = profileLayers(useProject.getState().project, 'P0')
    expect(ls.map((l) => l.name)).toEqual(['Craie', 'Remblai', 'Limon', 'Molle', 'Fond'])
    expect(ls.map((l) => l.base)).toEqual([2.3, 3.4, 8, 8, undefined])
    actions.moveLayer('Fond', 3)
    ls = profileLayers(useProject.getState().project, 'P0')
    expect(ls.map((l) => l.name)).toEqual(['Craie', 'Remblai', 'Limon', 'Fond', 'Molle'])
    expect(ls[4].base).toBeUndefined()
  })
})

describe('moveStratum', () => {
  it('garde les limites du sondage et déplace la lithologie', () => {
    const p = { ...blankProject(), sondages: [{ id: 's', name: 'SP1', strata: [
      { id: 'a', layerId: 'R', top: 0, base: 1.2 }, { id: 'b', layerId: 'L', top: 1.2, base: 3.15 },
      { id: 'c', layerId: 'M', top: 3.15, base: 5.8 }, { id: 'd', layerId: 'C', top: 5.8, base: 8 }], data: {} }] } as never
    useProject.setState({ project: p })
    actions.moveStratum('s', 'd', 2)
    const st = [...useProject.getState().project.sondages[0].strata].sort((a, b) => a.top - b.top)
    expect(st.map((t) => t.layerId)).toEqual(['R', 'L', 'C', 'M'])
    expect(st.map((t) => [t.top, t.base])).toEqual([[0, 1.2], [1.2, 3.15], [3.15, 5.8], [5.8, 8]])
  })
})
