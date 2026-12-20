import { describe, expect, it } from 'vitest'
import { fusionLignes, resumeFacies } from './modeleRows'

describe('formation : commentaires et faciès condensés', () => {
  it('lectures répétées du guide réunies en une plage', () => {
    const r = fusionLignes([
      'Guide ISO 22476, EM / p*LM ≈ 7 : inférieur à la plage normalement consolidée (8 à 15)',
      'Guide ISO 22476, EM / p*LM ≈ 19,4 : surconsolidé ou altéré (> 15)',
      'Guide ISO 22476, EM / p*LM ≈ 9,1 : normalement consolidé (8 à 15)',
      'Guide ISO 22476, EM / p*LM ≈ 9 : normalement consolidé (8 à 15)',
      'Sols non agressifs', 'Sols non agressifs',
    ])
    expect(r).toEqual([
      'Guide ISO 22476, EM / p*LM de 7 à 19,4 sur 4 faciès : normalement consolidé (8 à 15) pour 2 faciès ; inférieur à la plage normalement consolidée (8 à 15) pour 1 faciès ; surconsolidé ou altéré (> 15) pour 1 faciès',
      'Sols non agressifs',
    ])
    expect(fusionLignes(['Guide ISO 22476, qc = 2 à 4 MPa (n = 3) : sables : lâche', 'Guide ISO 22476, qc = 5 MPa (n = 2) : sables : lâche'])).toEqual(['Guide ISO 22476, qc de 2 à 5 MPa (n = 5) sur 2 faciès : sables : lâche'])
    expect(fusionLignes(['Guide ISO 22476, EM / p*LM ≈ 11,5 : normalement consolidé (8 à 15)'])).toEqual(['Guide ISO 22476, EM / p*LM ≈ 11,5 : normalement consolidé (8 à 15)'])
  })
  it('par sondage : plage et classes, singulier pour un seul', () => {
    expect(fusionLignes(['G, EM / p*LM ≈ 7 : faible', 'G, EM / p*LM ≈ 12 : NC', 'G, EM / p*LM ≈ 9 : NC'], 'sondages')).toEqual(['G, EM / p*LM de 7 à 12 sur 3 sondages : NC pour 2 sondages ; faible pour 1 sondage'])
  })
  it('faciès sans répétition, par nature', () => {
    expect(resumeFacies(['Sable fin brun', 'Sable graveleux brun', 'Sable marron', 'Sable brun', 'Remblais sableux brun', 'Sable graveleux marron-clair'])).toBe('Sable fin, graveleux (brun, marron) ; Remblais sableux (brun)')
    expect(resumeFacies(['Sable fin à silex', 'Sable à silex marron', 'Sable graveleux marron-clair à orangé', 'sable fin à silex marron-clair'])).toBe('Sable fin, à silex, graveleux (marron, orangé)')
    expect(resumeFacies(['Craie beige marron', 'Craie beige'])).toBe('Craie (beige, marron)')
  })
})
