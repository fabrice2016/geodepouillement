import { describe, expect, it } from 'vitest'
import { blankProject } from './normalize'
import { placerAutour } from './placer'
import { fromLonLat, toLonLat } from '@/lib/geo'
import type { Project, Sondage } from './types'

const sd = (id: string, grp?: string, x?: number, y?: number): Sondage => ({ id, name: id, grp, strata: [], data: {}, ...(x !== undefined ? { x, y } : {}) })
const proj = (sds: Sondage[], crs = 'local'): Project => ({ ...blankProject(), sondages: sds, crs })
const LON = 0.40645, LAT = 49.69273

describe('placer les sondages autour d’un point', () => {
  it('recentre la grille automatique sur le point et passe en Lambert-93 depuis le repère local', () => {
    const p = proj([sd('A1', 'A'), sd('A2', 'A'), sd('B1', 'B')])
    const r = placerAutour(p, LON, LAT)
    expect(r).toEqual({ n: 3, crs: 'lambert93' })
    expect(p.crs).toBe('lambert93')
    const [cx, cy] = fromLonLat('lambert93', LON, LAT)!
    const mx = p.sondages.reduce((a, s) => a + s.x!, 0) / 3, my = p.sondages.reduce((a, s) => a + s.y!, 0) / 3
    expect(mx).toBeCloseTo(cx, 1); expect(my).toBeCloseTo(cy, 1)
    expect(p.sondages[1].x! - p.sondages[0].x!).toBeCloseTo(25, 5) // 25 m entre sondages d'un ouvrage
    expect(p.sondages[2].y! - p.sondages[0].y!).toBeCloseTo(30, 5) // 30 m entre ouvrages
    const ll = toLonLat('lambert93', mx, my)!
    expect(ll[0]).toBeCloseTo(LON, 4); expect(ll[1]).toBeCloseTo(LAT, 4)
  })
  it('ne touche pas aux sondages déjà coordonnés', () => {
    const p = proj([sd('A1', 'A', 500000, 6900000), sd('A2', 'A')], 'lambert93')
    expect(placerAutour(p, LON, LAT).n).toBe(1)
    expect(p.sondages[0]).toMatchObject({ x: 500000, y: 6900000 })
  })
  it('refuse en repère local si des sondages ont déjà des coordonnées', () => {
    const p = proj([sd('A1', 'A', 10, 20), sd('A2', 'A')])
    const r = placerAutour(p, LON, LAT)
    expect(r.erreur).toBeTruthy(); expect(p.crs).toBe('local'); expect(p.sondages[1].x).toBeUndefined()
  })
  it('en WGS84, les décalages sont convertis en degrés', () => {
    const p = proj([sd('A1', 'A'), sd('A2', 'A')], 'wgs84')
    placerAutour(p, LON, LAT)
    expect(p.sondages[1].x! - p.sondages[0].x!).toBeCloseTo(25 / (111320 * Math.cos((LAT * Math.PI) / 180)), 6)
  })
  it('ne fait rien si tous les sondages ont des coordonnées', () => {
    expect(placerAutour(proj([sd('A1', 'A', 1, 2)], 'lambert93'), LON, LAT)).toEqual({ n: 0 })
  })
})
