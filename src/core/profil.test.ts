import { describe, expect, it } from 'vitest'
import { abscisse, axePrincipal, dansProfil, ordreProfil, pivot } from './profil'

const pts = [{ id: 'C', x: 20, y: 1 }, { id: 'A', x: 0, y: 0 }, { id: 'B', x: 10, y: -1 }, { id: 'N', x: 0, y: 0, auto: true }]
describe('profil d’alignement des coupes', () => {
  it('axe principal : sondages alignés est-ouest → 90°', () => { expect(Math.abs(axePrincipal(pts) - 90)).toBeLessThan(5) })
  it('axe principal : alignés sud-ouest → nord-est → 45°', () => { expect(axePrincipal([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 10 }, { id: 'c', x: 20, y: 20 }])).toBeCloseTo(45, 6) })
  it('ordre le long du profil, sans coordonnées à la fin', () => {
    expect(ordreProfil(pts, 90)).toEqual(['A', 'B', 'C', 'N'])
    expect(ordreProfil(pts, 270)).toEqual(['C', 'B', 'A', 'N'])
    expect(ordreProfil(pts, 0)).toEqual(['B', 'A', 'C', 'N']) // vers le nord : y croissant
  })
  it('profil raccourci : seuls les sondages entre A et B', () => {
    const c = pivot(pts) // milieu de l'emprise : x 10, y 0
    expect(c).toEqual({ x: 10, y: 0 })
    const s = (id: string) => abscisse(pts.find((p) => p.id === id)!, c, 90)
    expect([s('A'), s('B'), s('C')].map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([-10, 0, 10])
    expect(['A', 'B', 'C'].filter((id) => dansProfil(s(id), { a: 5, b: null }))).toEqual(['B', 'C']) // côté A raccourci à 5 m
    expect(['A', 'B', 'C'].filter((id) => dansProfil(s(id), { a: null, b: 0 }))).toEqual(['A', 'B'])
    expect(['A', 'B', 'C'].filter((id) => dansProfil(s(id), null))).toEqual(['A', 'B', 'C'])
  })
})
