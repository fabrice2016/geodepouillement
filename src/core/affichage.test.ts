import { describe, expect, it } from 'vitest'
import { blankProject, normalizeProject } from './normalize'
import { couchesAffichees, couleurFormation } from './affichage'
import type { Project } from './types'

const p = { ...blankProject(), layers: [
  { id: 'A', name: 'Sable brun', form: 'Terrain de couverture', litho: 'Sable fin brun', color: '#111111', prof: 'P0' },
  { id: 'B', name: 'Craie', color: '#222222', prof: 'P0' },
  { id: 'C', name: 'Sable marron', form: 'terrain de couverture ', color: '#333333', prof: 'P0' },
] } as unknown as Project

describe('couches affichées (Noms affichés)', () => {
  it('Stratigraphie : nom de la formation et une seule couleur, celle de sa première couche ; sans formation, la couche', () => {
    expect(couchesAffichees(p, 'strat').map((l) => [l.id, l.name, l.color])).toEqual([['A', 'Terrain de couverture', '#111111'], ['B', 'Craie', '#222222'], ['C', 'terrain de couverture', '#111111']])
  })
  it('couleur choisie pour la formation prioritaire', () => {
    const q = { ...p, formations: [{ name: 'Terrain de couverture', color: '#abcdef' }] }
    expect(couleurFormation(q, 'TERRAIN DE COUVERTURE')).toBe('#abcdef')
    expect(couchesAffichees(q, 'strat').map((l) => l.color)).toEqual(['#abcdef', '#222222', '#abcdef'])
  })
  it('Lithologie : lithologie (à défaut le nom) et couleur propre de chaque couche', () => {
    expect(couchesAffichees(p, 'litho').map((l) => [l.name, l.color])).toEqual([['Sable fin brun', '#111111'], ['Craie', '#222222'], ['Sable marron', '#333333']])
  })
  it('la couleur de formation est conservée au rechargement', () => {
    const r = normalizeProject({ ...p, formations: [{ name: 'Terrain de couverture', color: '#abcdef' }, { name: 'X', color: 'rouge' }] } as never)!
    expect(r.formations).toEqual([{ name: 'Terrain de couverture', color: '#abcdef' }, { name: 'X' }])
  })
})
