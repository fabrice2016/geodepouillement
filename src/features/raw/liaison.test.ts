import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeProject } from '@/core/normalize'
import { depOf } from '@/core/raw/api'
import { liensDe, rhosVoisin, voisin } from './liaison'

const P = normalizeProject(JSON.parse(readFileSync('public/demo-project.json', 'utf8')))!
const sd = P.sondages[0]
const w = depOf(P).essais.filter((e) => e.sd === sd.id && e.key === 'w').sort((a, b) => a.z - b.z)

describe('liaison des essais d’un même sondage', () => {
  it('trouve ρs dans la même couche au-delà de ±1,5 m', () => {
    const r = voisin(P, w[0], 'w', ['rhos'])
    expect(r?.e.id).toBe(w[1].id)
    expect(r?.couche).toBe(true)
    expect(r?.dz).toBeCloseTo(2, 5)
    expect(rhosVoisin(P, w[0])).toBeNull() // déjà renseigné sur l'essai lui-même
  })
  it('ne cherche pas dans un autre sondage ni à plus de 1,5 m hors couche', () => {
    const v = voisin(P, w[0], 'w', ['w'])
    expect(v?.e.sd).toBe(sd.id)
    if (v && v.dz > 1.5) expect(v.couche).toBe(true)
  })
  it('liste les valeurs des autres types d’essais (pas du même type)', () => {
    const L = liensDe(P, w[0])
    expect(L.every((l) => l.from.e.key !== 'w')).toBe(true)
  })
})
