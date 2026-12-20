import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import type { Project } from '@/core/types'
import { actions, useProject } from './project'

describe('couches : transfert entre formation et lithologie', () => {
  const init = () => useProject.setState({ project: { ...blankProject(), profiles: [{ id: 'P1', name: 'A' }, { id: 'P2', name: 'B' }], layers: [
    { id: 'L1', name: 'Sable brun', color: '#ccc', prof: 'P1' },
    { id: 'L2', name: 'Craie', litho: 'Craie beige', color: '#ccc', prof: 'P1' },
    { id: 'L3', name: 'Autre profil', color: '#ccc', prof: 'P2' },
  ] } as unknown as Project } as never)
  const L = () => useProject.getState().project.layers.map((l) => [l.name, l.litho ?? null])
  it('recopie les noms de couche dans la lithologie, profil affiché seulement', () => {
    init(); expect(actions.transferLayers('P1', 'toLitho')).toEqual({ n: 2, vides: 0 })
    expect(L()).toEqual([['Sable brun', 'Sable brun'], ['Craie', 'Craie'], ['Autre profil', null]])
  })
  it('échange formation et lithologie ; une couche sans lithologie garde son nom', () => {
    init(); expect(actions.transferLayers('P1', 'swap')).toEqual({ n: 1, vides: 1 })
    expect(L()).toEqual([['Sable brun', null], ['Craie beige', 'Craie'], ['Autre profil', null]])
  })
  it('recopie la lithologie dans la formation', () => {
    init(); expect(actions.transferLayers('P1', 'toName')).toEqual({ n: 1, vides: 1 })
    expect(L()[1]).toEqual(['Craie beige', 'Craie beige'])
  })
})

describe('couches : formation commune à plusieurs lithologies', () => {
  it('le nom affiché en stratigraphie est la formation, à défaut le nom de la couche ; vide efface le champ', async () => {
    const { nomCouche } = await import('@/core/types')
    expect(nomCouche({ name: 'Sable brun', form: 'Sables de Fontainebleau' }, 'strat')).toBe('Sables de Fontainebleau')
    expect(nomCouche({ name: 'Sable brun', form: 'Sables de Fontainebleau', litho: 'Sable fin brun' }, 'litho')).toBe('Sable fin brun')
    expect(nomCouche({ name: 'Craie' }, 'strat')).toBe('Craie')
    useProject.setState({ project: { ...blankProject(), layers: [{ id: 'L1', name: 'Sable brun', color: '#ccc', prof: 'P0' }] } as unknown as Project } as never)
    actions.updateLayer('L1', { form: 'Sables de Fontainebleau' }); expect(useProject.getState().project.layers[0].form).toBe('Sables de Fontainebleau')
    actions.updateLayer('L1', { form: undefined }); expect('form' in useProject.getState().project.layers[0]).toBe(false)
  })
  it('la formation est conservée à la normalisation', async () => {
    const { normalizeProject } = await import('@/core/normalize')
    const p = normalizeProject({ ...blankProject(), layers: [{ id: 'L1', name: 'Sable brun', form: ' Sables de Fontainebleau ', color: '#cccccc', prof: 'P0' }] } as never)
    expect(p!.layers[0].form).toBe('Sables de Fontainebleau')
  })
})
