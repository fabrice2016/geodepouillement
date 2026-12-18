import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { parseAls } from './alsParse'
import { classify } from './agress'
import { applyChem, chemModel } from '@/lib/chemImport'
import { blankProject } from './normalize'
import type { Project, Row } from './types'

/** Rapport d'essai ALS réel (ULY25-043225-1, agressivité des sols vis-à-vis du béton), texte positionné extrait par pdf.js puis anonymisé */
const lines = () => (JSON.parse(readFileSync(join(__dirname, '__fixtures__/als-ULY25-043225.json'), 'utf8')) as any[][])
  .flatMap((pg, p) => pg.map((l) => ({ y: l.y, page: p + 1, items: l.items.map((i: any) => ({ s: i.s, x: i.x, w: 0 })) })))

describe('rapport ALS réel : agressivité des sols', () => {
  const r = parseAls(lines())
  it('en-tête et six échantillons, deux pages de tableau', () => {
    expect(r.ref).toBe('ULY25-043225-1')
    expect(r.projet).toBe('TEA250285 ST ETIENNE DU ROUVRAY')
    expect(r.samples.map((s) => s.id)).toEqual(['25-167193-01', '25-167193-02', '25-167193-03', '25-167193-04', '25-167193-05', '25-167193-06'])
    expect(r.samples.map((s) => [s.sd, s.z0, s.z1])).toEqual([['SP1', 0.4, 6.5], ['SP2', 2.2, 5], ['SP3', 5, 8], ['SP4', 0.2, 2.2], ['SP5', 6.5, 8], ['EM4', 0.4, 1]])
    expect(r.samples.every((s) => s.type === 'sol' && s.date === '18.11.2025')).toBe(true)
  })
  it('valeurs lues, limites de quantification comprises', () => {
    const v = Object.fromEntries(r.samples.map((s) => [s.sd, s.vals]))
    expect(v.SP1).toEqual({ MS: { v: 96.5, lt: false }, BG: { v: 14, lt: false }, SO4: { v: 450, lt: true } })
    expect(v.SP3).toMatchObject({ BG: { v: 5, lt: true }, SO4: { v: 470, lt: false } })
    expect(v.SP5).toMatchObject({ MS: { v: 86.7, lt: false }, SO4: { v: 490, lt: false } })
    expect(v.EM4).toMatchObject({ BG: { v: 42, lt: false } })
  })
  it('classe du laboratoire (« Hors classe ») lue et retenue à l\'import', () => {
    expect(r.samples.every((s) => s.xaLab === 0 && s.xaLabTxt === 'Hors classe')).toBe(true)
    const p: Project = { ...blankProject(), sondages: ['SP1', 'SP2', 'SP3', 'SP4', 'SP5', 'EM4'].map((n) => ({ id: 'id' + n, name: n, strata: [], data: {} })) } as any
    const m = chemModel([{ name: 'als.pdf', lines: lines() }], p)
    expect(m.rows.every((q) => q.on && q.sdId)).toBe(true)
    const d = JSON.parse(JSON.stringify(p))
    expect(applyChem(d, m.rows)).toBe(6)
    const em4 = d.sondages.find((s: any) => s.name === 'EM4').data.agsol[0]
    expect(em4).toMatchObject({ z: 0.4, zb: 1, MS: 96.8, BG: 42, SO4: 450, lt_SO4: 1, xaLab: 0 })
    expect(classify('sol', em4)).toMatchObject({ cls: 0, lab: true })
  })
})

describe('classe d\'agressivité : celle du laboratoire prime sur le calcul', () => {
  it('le calcul ne sert que faute de classe dans le rapport', () => {
    const r = { z: 1, SO4: 2500 } as Row // XA1 d'après les sulfates
    expect(classify('sol', r)).toMatchObject({ cls: 1, calc: 1, lab: false })
    expect(classify('sol', { ...r, xaLab: 0 } as Row)).toMatchObject({ cls: 0, calc: 1, lab: true })
    expect(classify('sol', { z: 1, xaLab: 2 } as Row)).toMatchObject({ cls: 2, lab: true, n: 1 })
  })
})
