import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { buildCavitesDemo, CAV_SONDAGES } from './demoCavites'
import { normalizeProject } from './normalize'
import { rowsFor } from './raw/api'

const base = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))

describe('démonstration « forages avec cavités »', () => {
  const p = normalizeProject(buildCavitesDemo(base))!
  const dep = p.depouillement as { essais: any[] }
  const segments = (rows: { z: number; vide?: number }[]) => {
    const out: [number, number][] = []; let a: number | null = null, last = 0
    rows.forEach((r, i) => { const v = r.vide === 1; if (v && a === null) a = r.z; if (v) last = r.z; if ((!v || i === rows.length - 1) && a !== null) { out.push([a, last]); a = null } })
    return out
  }
  it('crée un sondage et un essai de forage retenu par scénario', () => {
    expect(p.sondages.length).toBe(CAV_SONDAGES.length)
    expect(dep.essais.length).toBe(CAV_SONDAGES.length)
    expect(dep.essais.every((e) => e.brut.length === 601)).toBe(true)
  })
  it('est déterministe', () => {
    expect(JSON.stringify(buildCavitesDemo(base))).toBe(JSON.stringify(buildCavitesDemo(base)))
  })
  CAV_SONDAGES.forEach((s, k) => {
    it(`${s.name} : les vides détectés sont exactement ceux du scénario`, () => {
      const rows = rowsFor(p, dep.essais[k]) as { z: number; vide?: number }[]
      const found = segments(rows), expected = s.cav.filter((c) => c.kind === 'vide' || c.kind === 'bride').map((c) => [c.z0, c.z1])
      expect(found.length).toBe(expected.length)
      found.forEach(([a, b], i) => { expect(a).toBeGreaterThanOrEqual(expected[i][0] - 0.1); expect(b).toBeLessThanOrEqual(expected[i][1] + 0.1); expect(b - a).toBeGreaterThan(0.6 * (expected[i][1] - expected[i][0])) })
    })
  })
})
