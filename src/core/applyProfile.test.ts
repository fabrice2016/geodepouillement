import { describe, expect, it } from 'vitest'
import { blankProject } from './normalize'
import { applyProfile, strataFromProfile } from './applyProfile'
import type { Layer, Project, Sondage } from './types'

const L = (id: string, top?: number, base?: number): Layer => ({ id, name: id, color: '#cccccc', prof: 'P0', top, base })
const proj = (): Project => ({
  ...blankProject(),
  layers: [L('Remblai', 0, 1.5), L('Argile', 1.5, 6), L('Craie', 6)],
  sondages: [
    { id: 'a', name: 'SP1', grp: 'G', strata: [], data: { forage: [{ z: 10 } as never] } } as Sondage,
    { id: 'b', name: 'SP2', grp: 'G', strata: [{ id: 't', layerId: 'Argile', top: 0, base: 3 }], data: { forage: [{ z: 4 } as never] } } as Sondage,
  ],
})

describe('profil de sol → sondages', () => {
  it('génère les strates, la dernière descend au fond du sondage', () => {
    const st = strataFromProfile(proj().layers, 10)!
    expect(st.map((t) => [t.layerId, t.top, t.base])).toEqual([['Remblai', 0, 1.5], ['Argile', 1.5, 6], ['Craie', 6, 10]])
  })
  it('tronque au fond d’un sondage peu profond', () => {
    const st = strataFromProfile(proj().layers, 4)!
    expect(st.map((t) => [t.layerId, t.top, t.base])).toEqual([['Remblai', 0, 1.5], ['Argile', 1.5, 4]])
  })
  it('remplace ou ignore les sondages déjà décrits et affecte le profil du groupe', () => {
    const p = proj()
    expect(applyProfile(p, 'P0', ['a', 'b'], 'empty', true)).toEqual({ done: 1, skipped: 1 })
    expect(p.sondages[1].strata).toHaveLength(1)
    expect(p.gprof.G).toBe('P0')
    expect(applyProfile(p, 'P0', ['a', 'b'], 'replace', false)).toEqual({ done: 2, skipped: 0 })
    expect(p.sondages[1].strata.map((t) => t.base)).toEqual([1.5, 4])
  })
  it('sans limite : rien n’est modifié', () => {
    expect(strataFromProfile([L('x')], 5)).toBeNull()
  })
})
