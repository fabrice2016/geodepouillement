import { describe, expect, it } from 'vitest'
import { aire, dansPolygone, empriseDe, rattachements } from './emprise'
import type { Project } from './types'

const carre: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]]

describe('emprises des ouvrages', () => {
  it('teste l’appartenance d’un point', () => {
    expect(dansPolygone(5, 5, carre)).toBe(true)
    expect(dansPolygone(12, 5, carre)).toBe(false)
    expect(aire(carre)).toBe(100)
  })
  it('préfère la plus petite emprise quand elles se chevauchent', () => {
    const p = { sondages: [], emprises: [{ id: 'a', grp: 'Grand', pts: [[-5, -5], [20, -5], [20, 20], [-5, 20]] }, { id: 'b', grp: 'Petit', pts: carre }] } as unknown as Project
    expect(empriseDe(p, 5, 5)?.grp).toBe('Petit')
    expect(empriseDe(p, 15, 15)?.grp).toBe('Grand')
  })
  it('rattache les sondages inclus, et seulement ceux qui changent', () => {
    const p = { sondages: [{ id: 's1', grp: 'Autre' }, { id: 's2', grp: 'Maison' }, { id: 's3' }], emprises: [{ id: 'a', grp: 'Maison', pts: carre }] } as unknown as Project
    const pos: Record<string, { x: number; y: number }> = { s1: { x: 2, y: 2 }, s2: { x: 3, y: 3 }, s3: { x: 30, y: 3 } }
    expect(rattachements(p, (id) => pos[id])).toEqual({ s1: 'Maison' })
  })
})
