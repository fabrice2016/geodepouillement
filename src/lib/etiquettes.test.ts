import { describe, expect, it } from 'vitest'
import { placer, type Pt } from './etiquettes'

const FS = 10
const boite = (q: { x: number; y: number; t: string }) => { const w = q.t.length * FS * 0.58 + 3, h = FS + 2.5, x0 = q.x - 1.5, y0 = q.y - FS * 0.85 - 1; return [x0, y0, x0 + w, y0 + h] as const }
/** distance du point au bord de la boîte de son étiquette */
const dist = (px: number, py: number, [x0, y0, x1, y1]: readonly number[]) => Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(y0 - py, 0, py - y1))

describe('étiquettes des profils', () => {
  it('chaque étiquette reste collée à son point, même quand les points sont serrés', () => {
    const items = Array.from({ length: 12 }, (_, k) => ({ px: 100 + (k % 3) * 6, py: 40 + k * 9, t: (1.23 + k).toFixed(2).replace('.', ',') }))
    const courbe: Pt[] = items.map((i) => [i.px, i.py])
    const res = placer(items, [courbe], [0, 0, 300, 300], FS)
    expect(res).toHaveLength(items.length)
    res.forEach((q) => expect(dist(q.px, q.py, boite(q))).toBeLessThan(9))
  })
  it('sans chevauchement quand la place le permet', () => {
    const items = Array.from({ length: 8 }, (_, k) => ({ px: 150, py: 30 + k * 12, t: '12,34' }))
    const res = placer(items, [items.map((i) => [i.px, i.py] as Pt)], [0, 0, 400, 300], FS)
    const b = res.map(boite)
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const [a0, a1, a2, a3] = b[i], [c0, c1, c2, c3] = b[j]
      expect(a0 < c2 && a2 > c0 && a1 < c3 && a3 > c1).toBe(false)
    }
  })
  it('près du bord droit, l’étiquette passe de l’autre côté du point', () => {
    const [q] = placer([{ px: 295, py: 100, t: '77,08' }], [], [0, 0, 300, 300], FS)
    expect(boite(q)[2]).toBeLessThanOrEqual(300)
    expect(dist(295, 100, boite(q))).toBeLessThan(9)
  })
})
