import { describe, expect, it } from 'vitest'
import { buildVolumes, interfacesOf, layerOrder } from './volume'
import type { Project, Sondage } from '@/core/types'

const sd = (id: string, strata: [string, number, number][]): Sondage => ({ id, name: id, strata: strata.map(([layerId, top, base], i) => ({ id: id + i, layerId, top, base })), data: {} } as unknown as Sondage)

describe('volume des couches', () => {
  const A = sd('A', [['R', 0, 1], ['L', 1, 4], ['S', 4, 10]])
  const B = sd('B', [['R', 0, 2], ['S', 2, 12]]) // limon absent : biseau
  it('ordonne les couches et met une épaisseur nulle aux couches absentes', () => {
    const o = layerOrder([A, B])
    expect(o).toEqual(['R', 'L', 'S'])
    expect(interfacesOf(B, o)).toEqual([0, 2, 2, 12])
    expect(interfacesOf(A, o)).toEqual([0, 1, 4, 10])
  })
  it('construit un volume fermé par couche', () => {
    const project = { layers: [{ id: 'R', name: 'Remblai', color: '#aa8844' }, { id: 'L', name: 'Limon', color: '#ddccaa' }, { id: 'S', name: 'Sable', color: '#eedd66' }] } as unknown as Project
    const r = buildVolumes({ project, list: [A, B, sd('C', [['R', 0, 1], ['L', 1, 3], ['S', 3, 9]])], xy: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 15, y: 25 }], ngf: false, res: 20 })!
    expect(r.vols.map((v) => v.layerId)).toEqual(['R', 'L', 'S'])
    r.vols.forEach((v) => { expect(v.pos.length % 9).toBe(0); expect(v.pos.length).toBeGreaterThan(0) })
    // les altitudes restent entre le terrain (0) et le fond le plus profond (−12)
    const ys = r.vols.flatMap((v) => Array.from(v.pos).filter((_, i) => i % 3 === 1))
    expect(Math.max(...ys)).toBeLessThanOrEqual(1e-6); expect(Math.min(...ys)).toBeGreaterThanOrEqual(-12 - 1e-6)
  })
})
