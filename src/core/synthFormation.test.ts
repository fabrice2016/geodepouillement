import { describe, expect, it } from 'vitest'
import { blankProject } from './normalize'
import { globalSummary } from './calc'
import type { Project } from './types'

describe('synthèse par formation', () => {
  const p = { ...blankProject(), layers: [
    { id: 'A', name: 'Sable brun', form: 'Sables de Fontainebleau', color: '#c9b48a', prof: 'P0' },
    { id: 'B', name: 'Sable fin', form: 'Sables de Fontainebleau', color: '#d8c9a3', prof: 'P0' },
    { id: 'C', name: 'Craie', color: '#9fb7a0', prof: 'P0' },
  ], sondages: [
    { id: 'S1', name: 'SP1', strata: [{ id: 't1', layerId: 'A', top: 0, base: 2 }, { id: 't2', layerId: 'B', top: 2, base: 3 }, { id: 't3', layerId: 'C', top: 3, base: 6 }], data: {} },
    { id: 'S2', name: 'SP2', strata: [{ id: 't4', layerId: 'B', top: 0, base: 1.5 }, { id: 't5', layerId: 'C', top: 1.5, base: 5 }], data: {} },
  ] } as unknown as Project
  it('par couche : une synthèse par couche (inchangé)', () => {
    expect(globalSummary(p, p.sondages).map((g) => g.name)).toEqual(['Sable brun', 'Sable fin', 'Craie'])
  })
  it('par formation : couches de même formation regroupées, épaisseurs cumulées ; sans formation, la couche reste seule', () => {
    const g = globalSummary(p, p.sondages, { by: 'formation' })
    expect(g.map((x) => [x.name, x.couches, x.sondages, x.thick])).toEqual([
      ['Sables de Fontainebleau', ['Sable brun', 'Sable fin'], ['SP1', 'SP2'], 4.5],
      ['Craie', ['Craie'], ['SP1', 'SP2'], 6.5],
    ])
  })
})
