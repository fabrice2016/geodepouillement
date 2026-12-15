import { describe, expect, it } from 'vitest'
import { blankProject, normalizeProject, toLegacyJson } from './normalize'

describe('adresse du site', () => {
  const geo = { label: 'Route d’Epreville 76110 Mentheville', context: '76, Seine-Maritime, Normandie', lon: 0.40645, lat: 49.69273, insee: '76425', commune: 'Mentheville' }
  it('survit à l’export .json et à la réouverture, avec sa position géocodée', () => {
    const p = { ...blankProject(), adresse: 'Route d’Épreville, Mentheville', adresseGeo: geo }
    const back = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))!
    expect(back.adresse).toBe('Route d’Épreville, Mentheville')
    expect(back.adresseGeo).toEqual(geo)
  })
  it('ignore une position sans adresse ou invalide', () => {
    expect(normalizeProject({ ...toLegacyJson(blankProject()), adresseGeo: geo })!.adresseGeo).toBeUndefined()
    expect(normalizeProject({ ...toLegacyJson(blankProject()), adresse: 'x', adresseGeo: { lon: 'a', lat: 1 } })!.adresseGeo).toBeUndefined()
  })
})
