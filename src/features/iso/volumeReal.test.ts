import { describe, expect, it } from 'vitest'
import { kindOf } from './lithologie'

describe('lithologie du rendu réaliste', () => {
  it('reconnaît les matières d’après le nom de la couche', () => {
    expect(kindOf('Remblai')).toBe('remblai')
    expect(kindOf('Sable fin')).toBe('sable')
    expect(kindOf('Argile')).toBe('fin')
    expect(kindOf('Limon')).toBe('fin')
    expect(kindOf('Grave')).toBe('grave')
    expect(kindOf('Calcaire fissuré')).toBe('roche')
    expect(kindOf('Craie')).toBe('roche')
  })
  it('prend le premier mot qui qualifie la couche et ignore les accents', () => {
    expect(kindOf('Sable argileux')).toBe('sable')
    expect(kindOf('Argile sableuse')).toBe('fin')
    expect(kindOf('Grès')).toBe('roche')
    expect(kindOf('Remblais graveleux')).toBe('remblai')
  })
  it('retombe sur un sol fin quand le nom est inconnu', () => {
    expect(kindOf('Couche 4')).toBe('fin')
    expect(kindOf('')).toBe('fin')
  })
})
