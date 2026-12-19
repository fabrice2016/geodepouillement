import { describe, expect, it } from 'vitest'
import { PH_ELEV, etatElev, phasesDe } from './phases'
import type { Plateforme } from '@/core/types'

const pl = (o: Partial<Plateforme>): Plateforme => ({ id: 'p', nom: 'RDC', grp: 'A', zFini: 20, ep: 0.5, ...o })

describe('phasage : une phase par niveau du bâtiment', () => {
  it('sans élévation saisie : une seule phase « Élévation »', () => {
    const P = phasesDe([pl({})])
    expect(P.length).toBe(PH_ELEV)
    expect(P.at(-1)!.n).toBe('Élévation')
  })
  it('sous-sols, RDC, étages puis toiture, alignés sur le RDC', () => {
    const P = phasesDe([pl({ etages: 2 }), pl({ id: 'q', grp: 'B', ss: 1, etages: 1 })])
    expect(P.slice(PH_ELEV - 1).map((p) => p.n)).toEqual(['Élévation · R-1', 'Élévation · RDC', 'Élévation · R+1', 'Élévation · R+2', 'Toiture'])
    expect(etatElev(PH_ELEV, P)).toEqual({ nivMax: -1, toit: false })
    expect(etatElev(PH_ELEV + 2, P)).toEqual({ nivMax: 1, toit: false })
    expect(etatElev(P.length, P).toit).toBe(true)
    expect(etatElev(0, P)).toEqual({ nivMax: Infinity, toit: true })
    expect(etatElev(7, P).nivMax).toBe(-Infinity)
  })
})
