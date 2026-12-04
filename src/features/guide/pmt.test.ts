import { describe, expect, it } from 'vitest'
import { GD_GRID, gdCls, gdFam } from './guide'

describe('grille pressiométrique pLM (fiche NF P 94-261)', () => {
  it('classe selon la famille', () => {
    expect(gdCls(GD_GRID.pmt.argile, 0.5)).toBe('mou')
    expect(gdCls(GD_GRID.pmt.argile, 1.5)).toBe('ferme')
    expect(gdCls(GD_GRID.pmt.argile, 3)).toBe('très ferme à dur')
    expect(gdCls(GD_GRID.pmt.sable, 0.3)).toBe('lâche')
    expect(gdCls(GD_GRID.pmt.craie, 3.2)).toBe('compacte')
    expect(gdCls(GD_GRID.pmt.marne, 2)).toBe('tendre')
    expect(gdCls(GD_GRID.pmt.roche, 5)).toBe('fragmentée ou saine')
  })
  it('distingue marnes et roches', () => {
    expect(gdFam('Marnes du Campanien')).toBe('marne')
    expect(gdFam('Roche altérée')).toBe('roche')
    expect(gdFam('Argile à silex')).toBe('argile')
  })
})
