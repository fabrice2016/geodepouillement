import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import type { Project } from '@/core/types'
import { modelRows } from './modeleRows'

describe('modèle géotechnique par formation', () => {
  const p = { ...blankProject(), layers: [
    { id: 'A', name: 'Sable brun', form: 'Sables', color: '#111111', prof: 'P0', desc: 'desc couche A' },
    { id: 'B', name: 'Sable fin', form: 'Sables', color: '#222222', prof: 'P0' },
    { id: 'C', name: 'Craie', color: '#333333', prof: 'P0', alpha: 0.5 },
  ], formations: [{ name: 'Sables', desc: 'desc formation', alpha: 0.25 }], sondages: [
    { id: 'S1', name: 'SP1', strata: [{ id: 't1', layerId: 'A', top: 0, base: 2 }, { id: 't2', layerId: 'B', top: 2, base: 3 }, { id: 't3', layerId: 'C', top: 3, base: 6 }], data: {} },
  ] } as unknown as Project
  it('par couche : inchangé (description et α de la couche)', () => {
    const r = modelRows(p, p.sondages)
    expect(r.map((x) => [x.name, x.desc, x.alpha.a, x.zb])).toEqual([['Sable brun', 'desc couche A', null, [2]], ['Sable fin', '', null, [3]], ['Craie', '', 0.5, [6]]])
  })
  it('par formation : couches regroupées, description et α de la formation ; une couche sans formation garde les siens', () => {
    const r = modelRows(p, p.sondages, 'formation')
    expect(r.map((x) => [x.name, x.couches, x.form, x.desc, x.alpha.a, x.zb])).toEqual([['Sables', ['Sable brun', 'Sable fin'], true, 'desc formation', 0.25, [2, 3]], ['Craie', ['Craie'], false, '', 0.5, [6]]])
  })
})
