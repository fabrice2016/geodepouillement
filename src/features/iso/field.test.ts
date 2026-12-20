import { describe, expect, it } from 'vitest'
import { paramOptions, pointsOf } from './field'
import { normalizeProject } from '@/core/normalize'
import type { Project, Sondage } from '@/core/types'

// deux faciès d'une même formation (A1, A2) et un faciès d'une autre (B)
const sd: Sondage = {
  id: 'S', name: 'S', strata: [{ id: 's1', layerId: 'A1', top: 0, base: 2 }, { id: 's2', layerId: 'A2', top: 2, base: 4 }, { id: 's3', layerId: 'B', top: 4, base: 8 }],
  data: { pressio: [1, 3, 5, 7].map((z) => ({ z, EM: z * 2, Pl: z / 4, Pf: z / 6 })) },
} as unknown as Sondage
const project = normalizeProject({ layers: [{ id: 'A1', name: 'A1', form: 'Alluvions' }, { id: 'A2', name: 'A2', form: 'Alluvions' }, { id: 'B', name: 'B', form: 'Craie' }], sondages: [sd] }) as Project

describe('filtre des valeurs par faciès ou par formation', () => {
  const o = paramOptions(project, [sd])[0]
  const zs = (layer?: string) => pointsOf(project, sd, o, 0.5, layer ? { layer } : undefined).map((p) => p.z)
  it('un faciès seul', () => { expect(zs('A1')).toEqual([1]); expect(zs('B')).toEqual([5, 7]) })
  it('une formation : tous ses faciès (identifiants séparés par des virgules)', () => { expect(zs('A1,A2')).toEqual([1, 3]) })
  it('sans filtre : toutes les valeurs', () => { expect(zs()).toEqual([1, 3, 5, 7]) })
})
