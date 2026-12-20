import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { normalizeProject } from './normalize'
import { controlesFormations } from './qcFormation'
import type { Project } from './types'

const L = [
  { id: 'a', name: 'Limon brun', form: 'Alluvions', color: '#ccc' },
  { id: 'b', name: 'Sable gris', form: 'Alluvions', color: '#ccc' },
  { id: 'c', name: 'Craie blanche', form: 'Craie', color: '#eee' },
  { id: 'd', name: 'Remblai', color: '#999' },
]
const sd = (id: string, strata: [string, number, number][], pressio: { z: number; EM: number; Pl: number }[] = []) =>
  ({ id, name: id, strata: strata.map(([layerId, top, base]) => ({ layerId, top, base })), data: { pressio } })
const proj = (sondages: unknown[], layers = L) => ({ layers, sondages, formations: [] } as unknown as Project)
const msgs = (p: Project) => controlesFormations(p).map((q) => `${q.sdName} — ${q.msg}`)

describe('contrôles de cohérence des formations', () => {
  it('faciès sans formation, signalé seulement si d\'autres en ont une', () => {
    const p = proj([sd('SP1', [['d', 0, 1], ['a', 1, 3], ['c', 3, 8]])])
    expect(msgs(p)).toEqual([expect.stringMatching(/^Faciès « Remblai » — sans formation.*SP1/)])
    expect(controlesFormations(p)[0].go).toBe('referentiel')
    const sans = proj([sd('SP1', [['d', 0, 1]])], [{ id: 'd', name: 'Remblai', color: '#999' }] as never)
    expect(msgs(sans)).toEqual([])
  })
  it('ordre des formations inversé face à une majorité nette', () => {
    const ok = (id: string) => sd(id, [['a', 0, 3], ['c', 3, 8]])
    const p = proj([ok('SP1'), ok('SP2'), ok('SP3'), sd('SP4', [['c', 0, 2], ['b', 2, 6]])])
    const m = msgs(p)
    expect(m).toHaveLength(1)
    expect(m[0]).toMatch(/^SP4 — « Craie » au-dessus de « Alluvions », alors que « Alluvions » est au-dessus dans 3 sondages \(SP1, SP2, SP3\)/)
    // un contre un : pas de majorité, rien n'est signalé
    expect(msgs(proj([ok('SP1'), sd('SP4', [['c', 0, 2], ['b', 2, 6]])]))).toEqual([])
  })
  it('valeur pressiométrique atypique dans une formation homogène', () => {
    const pts = (z0: number, n: number) => Array.from({ length: n }, (_, i) => ({ z: z0 + i, EM: 10 + (i % 3), Pl: 1 + (i % 3) * 0.1 }))
    const p = proj([
      sd('SP1', [['a', 0, 12]], [...pts(1, 5), { z: 7, EM: 60, Pl: 1.1 }]),
      sd('SP2', [['b', 0, 12]], pts(1, 6)),
    ])
    const m = msgs(p)
    expect(m).toHaveLength(1)
    expect(m[0]).toMatch(/^SP1 — valeur atypique dans « Alluvions » à 7 m : EM = 60 MPa \(élevé ; médiane 11\), EM\/pLM = 54,55 \(élevé ; médiane 10\) sur 12 essais/)
    // trop peu d'essais : pas de statistique
    expect(msgs(proj([sd('SP1', [['a', 0, 12]], [...pts(1, 4), { z: 7, EM: 60, Pl: 1.1 }])]))).toEqual([])
  })
  it('démonstration : contrôles exécutés sans erreur', () => {
    const demo = normalizeProject(JSON.parse(readFileSync('public/demo-project.json', 'utf8')))!
    demo.layers.forEach((l, i) => { if (i < demo.layers.length - 1) l.form = i < 3 ? 'Couverture' : 'Substratum' })
    const r = controlesFormations(demo)
    if (process.env.QC_VOIR) console.log(r.map((q) => `[${q.sev}] ${q.sdName} — ${q.msg}`).join('\n'))
    expect(r.filter((q) => q.msg.startsWith('sans formation'))).toHaveLength(1)
  })
})
