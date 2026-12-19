import { describe, expect, it } from 'vitest'
import { libFeuille, noticeUrl, parseFeuille } from './feuille'

describe('feuille géologique', () => {
  it('lit la réponse du BRGM', () => {
    const f = parseFeuille("GetFeatureInfo results:\n\nLayer 'SCAN_F_GEOL50_CATALOG'\n  Feature 91: \n    numero = '100'\n    nom = 'ROUEN-EST'\n")
    expect(f).toEqual({ numero: '100', nom: 'ROUEN-EST', notice: 'http://ficheinfoterre.brgm.fr/Notices/0100N.pdf' })
    expect(libFeuille(f!)).toBe('feuille n° 100 – ROUEN-EST')
  })
  it('hors couverture', () => { expect(parseFeuille('GetFeatureInfo results:\n\n  Search returned no results.')).toBeNull() })
  it('numéro sur 4 chiffres', () => { expect(noticeUrl('99')).toMatch(/0099N\.pdf$/) })
})
