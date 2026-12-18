import { describe, expect, it } from 'vitest'
import { axePrincipal, ordreProfil } from './profil'

const pts = [{ id: 'C', x: 20, y: 1 }, { id: 'A', x: 0, y: 0 }, { id: 'B', x: 10, y: -1 }, { id: 'N', x: 0, y: 0, auto: true }]
describe('profil d’alignement des coupes', () => {
  it('axe principal : sondages alignés est-ouest → 90°', () => { expect(Math.abs(axePrincipal(pts) - 90)).toBeLessThan(5) })
  it('axe principal : alignés sud-ouest → nord-est → 45°', () => { expect(axePrincipal([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 10 }, { id: 'c', x: 20, y: 20 }])).toBeCloseTo(45, 6) })
  it('ordre le long du profil, sans coordonnées à la fin', () => {
    expect(ordreProfil(pts, 90)).toEqual(['A', 'B', 'C', 'N'])
    expect(ordreProfil(pts, 270)).toEqual(['C', 'B', 'A', 'N'])
    expect(ordreProfil(pts, 0)).toEqual(['B', 'A', 'C', 'N']) // vers le nord : y croissant
  })
})
