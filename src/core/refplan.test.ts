import { describe, expect, it } from 'vitest'
import { blankProject, normalizeProject, toLegacyJson } from './normalize'
import { checkRefPlan, normName, parseRefNames } from './refplan'
import type { Project, Sondage } from './types'

const sd = (name: string, rows = 0): Sondage => ({ id: name, name, strata: [], data: rows ? { forage: Array.from({ length: rows }, (_, i) => ({ z: i }) as never) } : {} }) as Sondage
const proj = (names: [string, number][], prevus: string, annules = ''): Project => ({ ...blankProject(), sondages: names.map(([n, r]) => sd(n, r)), refPlan: { prevus, annules } })

describe('plan de référence', () => {
  it('normalise les noms (zéros, espaces, bis)', () => {
    expect(['SD04', 'sd4', 'SD 4'].map(normName)).toEqual(['SD4', 'SD4', 'SD4'])
    expect(normName('SD4 bis')).toBe('SD4B')
    expect(normName('SD4B')).toBe('SD4B')
  })
  it('développe les plages et ignore les doublons', () => {
    const k = (t: string) => parseRefNames(t).map((x) => x.key)
    expect(k('SD1-SD3, SD5')).toEqual(['SD1', 'SD2', 'SD3', 'SD5'])
    expect(k('SD1–3\nSP1 à SP2')).toEqual(['SD1', 'SD2', 'SD3', 'SP1', 'SP2'])
    expect(k('SD4 bis, SD4B, SD4')).toEqual(['SD4B', 'SD4'])
  })
  it('signale manquants, annulés présents, hors plan et sondages vides', () => {
    const p = proj([['SD1', 10], ['SD2', 0], ['SD26', 30], ['SD99', 5], ['SD4B', 8]], 'SD1-SD2, SD4 bis, SD27, SC1', 'SD26, SD9')
    const issues = checkRefPlan(p), msgs = issues.map((q) => `${q.sev}|${q.name}|${q.msg.split(' ')[0]}`), names = issues.map((q) => q.name)
    expect(msgs).toContain('err|SD27|prévu')              // manquant
    expect(msgs.some((m) => m.startsWith('warn|SD2|'))).toBe(true) // sans mesure
    expect(msgs).toContain('warn|SD26|annulé')            // annulé mais présent
    expect(msgs).toContain('warn|SD99|absent')            // hors plan
    expect(names).not.toContain('SC1') // carotté : rien attendu
    expect(names).not.toContain('SD9') // annulé et absent : normal
    expect(names).not.toContain('SD4B') // SD4 bis = SD4B
  })
  it('ne contrôle rien sans plan de référence', () => {
    expect(checkRefPlan({ ...blankProject(), sondages: [sd('X1')] })).toEqual([])
  })
  it('survit à l\'export .json et à la réouverture', () => {
    const p = proj([['SD1', 3]], 'SD1-SD3', 'SD2')
    const back = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))!
    expect(back.refPlan).toEqual({ prevus: 'SD1-SD3', annules: 'SD2' })
  })
})
