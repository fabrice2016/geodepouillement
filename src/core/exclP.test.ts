import { describe, expect, it } from 'vitest'
import { paramsOf, pv } from './catalog'

describe('paramètre écarté pour un essai seulement', () => {
  it('pv() renvoie null quand la ligne porte la marque x_<param>', () => {
    const em = paramsOf('pressio').find((p) => p.id === 'EM')!
    const row = { z: 2, EM: 12.5 } as any
    expect(pv('pressio', em, row, {} as any)).toBe(12.5)
    expect(pv('pressio', em, { ...row, x_EM: 1 }, {} as any)).toBeNull()
  })
})
