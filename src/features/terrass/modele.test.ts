import { describe, expect, it } from 'vitest'
import { bordDe, construireModele, decoupe, enveloppe, surfaces } from './modele'
import { aire } from '@/core/emprise'
import type { LigneTerrass } from '@/core/terrass'
import type { Project, Sondage } from '@/core/types'

const sd = (id: string, x: number, y: number): Sondage => ({ id, name: id, x, y, zt: 10, grp: 'A', strata: [{ id: id + 's', layerId: 'L1', top: 0, base: 5 }], data: {} } as unknown as Sondage)
const ligne = (s: Sondage, over: Partial<LigneTerrass> = {}): LigneTerrass => ({ sd: s, tn: 10, zFF: 9, zFini: 9.5, purge: 0, zAssise: null, zNappe: null, pl: { nom: 'RDC' }, ...over } as unknown as LigneTerrass)

const pos = (s: Sondage) => ({ x: s.x as number, y: s.y as number })

describe('modèle de terrain des terrassements', () => {
  const S = [sd('a', 0, 0), sd('b', 20, 0), sd('c', 20, 20), sd('d', 0, 20)]
  const project = { crs: 'local', sondages: S, layers: [{ id: 'L1', name: 'Limon', color: '#aaa' }], emprises: [{ id: 'e', grp: 'A', pts: [[5, 5], [15, 5], [15, 15], [5, 15]] }] } as unknown as Project

  it('déblaie l’emprise jusqu’au fond de forme, talus compris dans l’emprise', () => {
    const m = construireModele(project, S.map((s) => ligne(s)), pos)!
    expect(m.emps).toHaveLength(1)
    expect(m.emps[0].trace).toBe(true)
    const at = (x: number, y: number) => { const i = Math.round((x - m.x0) / m.step), j = Math.round((y - m.y0) / m.step); return j * (m.nx + 1) + i }
    expect(m.des[at(10, 10)]).toBeCloseTo(9, 5) // dans l'emprise : fond de forme
    expect(m.tn[at(10, 10)]).toBeCloseTo(10, 3)
    expect(m.des[at(10, 0)]).toBeCloseTo(10, 3) // hors de l'emprise : terrain naturel intact
    expect(m.des[at(5, 10)]).toBeCloseTo(10, 1) // crête du talus sur le contour
    expect(Math.abs(m.des[at(5.75, 10)] - 9.5)).toBeLessThan(0.15) // talus 3/2 à l'intérieur (nœud de grille le plus proche)
    expect(m.plein[at(10, 10)]).toBe(1)
    expect(m.plein[at(5.75, 10)]).toBe(0)
    expect(m.vol.deb).toBeGreaterThan(70) // ≈ 100 m² × 1 m moins le talus intérieur
    expect(m.vol.deb).toBeLessThan(100)
    expect(m.vol.rem).toBeLessThan(1)
  })

  it('retire le sol déblayé à partir de la phase 2', () => {
    const m = construireModele(project, S.map((s) => ligne(s)), pos)!
    const n = m.plein.findIndex((v) => v === 1)
    expect(surfaces(m, 1).sol[n]).toBeCloseTo(10, 3)
    expect(surfaces(m, 2).sol[n]).toBeCloseTo(9, 3)
  })

  it('prend l’enveloppe élargie des sondages sans emprise tracée', () => {
    const m = construireModele({ ...project, emprises: [] }, S.map((s) => ligne(s)), pos)!
    expect(m.emps[0].trace).toBe(false)
    const h = enveloppe([[0, 0], [20, 0], [20, 20], [0, 20]])
    expect(Math.min(...h.map((p) => p[0]))).toBeLessThan(0)
  })

  it('découpe le dallage exactement sur le pied du talus (sans marches)', () => {
    const m = construireModele(project, S.map((s) => ligne(s)), pos)!
    const { polys, bords } = decoupe(m, bordDe(m, 0))
    // emprise 10 × 10, déblai 1 m, talus 3/2 : fond plein = carré de 7 × 7 m
    const A = polys.reduce((s, P) => s + aire(P), 0)
    expect(A).toBeGreaterThan(47.5)
    expect(A).toBeLessThan(50.5)
    // chaque point du contour est à 1,5 m (± 5 cm) du bord de l'emprise
    for (const [a] of bords) expect(Math.min(a[0] - 5, 15 - a[0], a[1] - 5, 15 - a[1])).toBeCloseTo(1.5, 1)
  })

  it('ne modélise que les ouvrages retenus par le filtre, terrain interpolé avec tous les sondages', () => {
    const autre = sd('z', 60, 0)
    const p2 = { ...project, sondages: [...S, { ...autre, grp: 'B' }] } as unknown as Project
    const L = [...S.map((s) => ligne(s)), ligne({ ...autre, grp: 'B' } as unknown as Sondage, { tn: 12 })]
    const m = construireModele(p2, L, pos, new Set(['A']))!
    expect(m.emps.map((e) => e.grp)).toEqual(['A'])
    expect(m.sond.map((s) => s.nom)).not.toContain('z')
    expect(m.x0 + m.nx * m.step).toBeLessThan(40) // cadré sur l'ouvrage A
    const tous = construireModele(p2, L, pos)!
    expect(tous.emps.map((e) => e.grp).sort()).toEqual(['A', 'B'])
  })

  it('ne fonde que les sondages situés dans une emprise', () => {
    const L = S.map((s) => ligne(s, { zAssise: 8 }))
    const m = construireModele(project, L, pos)!
    expect(m.plots).toHaveLength(0) // les 4 sondages sont aux coins, hors de l'emprise 5–15 m
    const dedans = sd('c', 10, 10)
    const m2 = construireModele({ ...project, sondages: [...S, dedans] } as unknown as Project, [...L, ligne(dedans, { zAssise: 8 })], pos)!
    expect(m2.plots.map((q) => q.nom)).toEqual(['c'])
  })
})
