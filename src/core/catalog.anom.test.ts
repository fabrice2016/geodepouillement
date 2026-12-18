import { describe, expect, it } from 'vitest'
import { median, ok } from './geocore'
import { paramsOf, pv } from './catalog'
import type { Row } from './types'

/** Référence : l'ancienne version, un tri complet des voisins pour chaque mesure */
function anomRef(rows: Row[]) {
  const m = new Map<Row, number | null>()
  const L = rows.filter((x) => ok(x.z) && ok(x.VIA) && ok(x.CR)).sort((a, b) => a.z - b.z)
  let lo = 0, hi = 0
  for (let i = 0; i < L.length; i++) {
    const r = L[i]
    while (L[lo].z < r.z - 0.5 - 1e-9) lo++
    while (hi + 1 < L.length && L[hi + 1].z <= r.z + 0.5 + 1e-9) hi++
    if (hi - lo < 4) { m.set(r, null); continue }
    const via: number[] = [], cr: number[] = []
    for (let k = lo; k <= hi; k++) if (k !== i) { via.push(L[k].VIA as number); cr.push(L[k].CR as number) }
    m.set(r, (r.VIA as number) >= 1.5 * median(via) && (r.CR as number) <= 0.7 * median(cr) ? 1 : 0)
  }
  return m
}

describe('forage.anom (fenêtre glissante)', () => {
  it('donne exactement les mêmes résultats que le calcul par tri complet', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const rows: Row[] = Array.from({ length: 3000 }, (_, i) => {
      const spike = rnd() < 0.03
      return { z: Math.round(i * 0.01 * 100) / 100, VIA: Math.round((spike ? 90 + rnd() * 60 : 40 + rnd() * 20) * 10) / 10, CR: Math.round((spike ? 2 + rnd() * 4 : 8 + rnd() * 6) * 10) / 10 } as Row
    })
    // quelques mesures hors critères et des doublons de profondeur
    rows.push({ z: 5, VIA: 50, CR: 10 } as Row, { z: 5, VIA: 50, CR: 10 } as Row, { z: 7 } as Row)
    const P = paramsOf('forage').find((p) => p.id === 'anom')!
    const ctx = { proj: {} as never, sd: { data: { forage: rows } } as never }
    const ref = anomRef(rows)
    let diff = 0, ones = 0
    for (const r of rows) {
      if (!(ok(r.VIA) && ok(r.CR) && ok(r.z))) continue
      const a = pv('forage', P, r, ctx), b = ref.get(r) ?? null
      if (a !== b) diff++
      if (a === 1) ones++
    }
    expect(diff).toBe(0)
    expect(ones).toBeGreaterThan(10)
  })
  it('ajout de tige : le pic de reprise d’avance ne déclenche pas l’alerte', () => {
    const rows: Row[] = Array.from({ length: 300 }, (_, i) => { const z = Math.round((i + 1)) / 100, pic = Math.abs(z - 1.6) <= 0.0101; return { z, VIA: pic ? 120 : 50, CR: pic ? 3 : 10 } as Row })
    const P = paramsOf('forage').find((p) => p.id === 'anom')!
    const ctx = () => ({ proj: {} as never, sd: { data: { forage: rows } } as never })
    const pic = rows.filter((r) => Math.abs((r.z as number) - 1.6) <= 0.0101)
    expect(pic.map((r) => pv('forage', P, r, ctx()))).toEqual([1, 1, 1]) // sans information de tige : alerte
    pic.forEach((r) => { (r as Record<string, unknown>).tige = 1 })
    expect(pic.map((r) => pv('forage', P, r, ctx()))).toEqual([0, 0, 0])
  })
})
