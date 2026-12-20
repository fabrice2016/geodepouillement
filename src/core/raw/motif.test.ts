import { describe, expect, it } from 'vitest'
import { motifDe, motifsPour, type Essai } from './api'

const essai = (p: Partial<Essai>) => ({ id: 'E1', sd: 'S1', key: 'pressio', z: 2, statut: 'retenu', com: '', par: {}, calib: {}, brut: [], bornes: {}, p0: { mode: 'calc', val: null }, sonde: null, ...p }) as Essai

describe('motif d’écart', () => {
  it('propose les motifs du type d’essai avant les motifs communs', () => {
    const m = motifsPour('pressio')
    expect(m[0]).toBe('Sonde éclatée')
    expect(m).toContain('Valeur aberrante')
    expect(motifsPour('inconnu')[0]).toBe('Valeur aberrante')
  })
  it('lit le motif de l’essai écarté, et l’ignore une fois l’essai retenu', () => {
    expect(motifDe(essai({ statut: 'ecarte', motif: 'Sonde éclatée' }))).toBe('Sonde éclatée')
    expect(motifDe(essai({ statut: 'retenu', motif: 'Sonde éclatée' }))).toBe('')
  })
  it('lit le motif d’un paramètre écarté seul', () => {
    const e = essai({ exclP: ['EM'], motifP: { EM: 'Fluage anormal' } })
    expect(motifDe(e, 'EM')).toBe('Fluage anormal')
    expect(motifDe(e, 'Pl')).toBe('')
  })
})
