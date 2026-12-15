import { describe, expect, it } from 'vitest'
import { kindOf } from './lithologie'

describe('lithologie du rendu réaliste', () => {
  it('reconnaît les matières d’après le nom de la couche', () => {
    expect(kindOf('Remblai')).toBe('remblai')
    expect(kindOf('Sable fin')).toBe('sable')
    expect(kindOf('Argile')).toBe('fin')
    expect(kindOf('Limon')).toBe('fin')
    expect(kindOf('Grave')).toBe('grave')
    expect(kindOf('Calcaire fissuré')).toBe('roche')
    expect(kindOf('Craie')).toBe('roche')
  })
  it('prend le premier mot qui qualifie la couche et ignore les accents', () => {
    expect(kindOf('Sable argileux')).toBe('sable')
    expect(kindOf('Argile sableuse')).toBe('fin')
    expect(kindOf('Grès')).toBe('roche')
    expect(kindOf('Remblais graveleux')).toBe('remblai')
  })
  it('retombe sur un sol fin quand le nom est inconnu', () => {
    expect(kindOf('Couche 4')).toBe('fin')
    expect(kindOf('')).toBe('fin')
  })
})

import { paintTopPx, paintWallPx } from './texPaint'

describe('dessin des textures (Worker)', () => {
  const layers = [{ rgb: [180, 160, 120] as [number, number, number], kind: 'fin' as const }, { rgb: [220, 200, 120] as [number, number, number], kind: 'sable' as const }]
  const W = 64, H = 32, K = 2
  const cols = new Float32Array(W * (K + 1)); for (let x = 0; x < W; x++) { cols[x * 3] = 10; cols[x * 3 + 1] = 5; cols[x * 3 + 2] = 0 }
  it('dessine une paroi opaque et reste déterministe', () => {
    const a = paintWallPx({ W, H, K, cols, layers, hidden: [false, false], turf: false, field: null }), b = paintWallPx({ W, H, K, cols, layers, hidden: [false, false], turf: false, field: null })
    expect(a.rgba.length).toBe(W * H * 4)
    expect(a.rgba.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true)
    expect(Array.from(a.rgba.slice(0, 400))).toEqual(Array.from(b.rgba.slice(0, 400)))
  })
  it('rend transparente une couche masquée', () => {
    const o = paintWallPx({ W, H, K, cols, layers, hidden: [true, false], turf: false, field: null })
    expect(o.rgba[3]).toBe(0) // haut de la paroi = couche 0 masquée
    expect(o.rgba[(H - 1) * W * 4 + 3]).toBe(255) // bas = couche 1 visible
  })
  it('colore avec la grille du champ quand elle existe', () => {
    const nbx = W >> 2, nby = H >> 2, fg = new Float32Array(K * nbx * nby * 3).fill(NaN)
    for (let i = 0; i < fg.length; i += 3) { fg[i] = 255; fg[i + 1] = 0; fg[i + 2] = 0 }
    const o = paintWallPx({ W, H, K, cols, layers, hidden: [false, false], turf: false, field: { fg, nbx, nby } })
    expect(o.rgba[0]).toBeGreaterThan(o.rgba[1] * 2)
  })
  it('dessine le dessus et laisse transparent là où il n’y a pas de couche', () => {
    const nx = 7, ny = 7, kv = new Int8Array((nx + 1) * (ny + 1)).fill(0); kv[0] = -1
    const o = paintTopPx({ S: 48, nx, ny, kv, layers, grass: true, field: null })
    expect(o.rgba[3]).toBe(0)
    expect(o.rgba[(24 * 48 + 24) * 4 + 3]).toBe(255)
  })
})
