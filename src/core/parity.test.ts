import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { globalSummary } from './calc'
import { normalizeProject, toLegacyJson } from './normalize'
import { stress } from './geocore'

const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
const legacy = JSON.parse(readFileSync('src/core/__fixtures__/legacy-summary.json', 'utf8')) as {
  rows: { layer: string; test: string; param: string; n: number; mean: number; std: number | null; min: number; max: number; harm: number | null; geo: number | null }[]
  cross: { layer: string; label: string; v: number }[]
}

describe('parité avec l’application d’origine (projet de démonstration)', () => {
  const p = normalizeProject(demo)!
  const mine = globalSummary(p, p.sondages)
  const flat = mine.flatMap((l) => l.groups.flatMap((g) => g.params.map((q) => ({ layer: l.name, test: g.key, param: q.id, s: q.s }))))

  it('même nombre de paramètres statistiques', () => {
    expect(flat.length).toBe(legacy.rows.length)
  })
  it('mêmes statistiques (n, moyenne, σ, min, max, harmonique, géométrique)', () => {
    const idx = new Map(flat.map((f) => [`${f.layer}|${f.test}|${f.param}`, f.s]))
    let checked = 0
    for (const r of legacy.rows) {
      const s = idx.get(`${r.layer}|${r.test}|${r.param}`)
      expect(s, `${r.layer} ${r.test}.${r.param}`).toBeTruthy()
      expect(s!.n).toBe(r.n)
      for (const k of ['mean', 'std', 'min', 'max', 'harm', 'geo'] as const) {
        const a = s![k], b = r[k]
        if (b === null) expect(a).toBeNull()
        else expect(a).toBeCloseTo(b, 9)
      }
      checked++
    }
    expect(checked).toBeGreaterThan(100)
  })
  it('mêmes rapports de moyennes croisés', () => {
    const m = mine.flatMap((l) => l.cross.map((c) => ({ layer: l.name, label: c.label, v: c.v })))
    expect(m.length).toBe(legacy.cross.length)
    legacy.cross.forEach((c) => expect(m.find((x) => x.layer === c.layer && x.label === c.label)?.v).toBeCloseTo(c.v, 9))
  })
  it('contraintes in situ cohérentes (σv0 croissante, u0 nulle au-dessus de la nappe)', () => {
    const sd = p.sondages[0]
    const a = stress(p, sd, 2)!, b = stress(p, sd, 10)!
    expect(b.sv).toBeGreaterThan(a.sv)
    expect(a.u).toBe(0)
    expect(b.u).toBeCloseTo(9.81 * (10 - (sd.nappe as number)), 6)
  })
  it('aller-retour JSON sans perte', () => {
    const again = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))!
    expect(again.sondages.length).toBe(p.sondages.length)
    expect(JSON.stringify(again.sondages.map((s) => s.data))).toBe(JSON.stringify(p.sondages.map((s) => s.data)))
  })
})
