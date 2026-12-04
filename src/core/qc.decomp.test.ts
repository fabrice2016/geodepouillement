import { describe, expect, it } from 'vitest'
import { blankProject } from './normalize'
import { runQc } from './qc'
import type { Project, Sondage } from './types'

const proj = (forage: object[]): Project => ({
  ...blankProject(),
  sondages: [{ id: 'a', name: 'SP1', strata: [], data: { pressio: [{ z: 5, Pl: 0.2, EM: 0.8 }, { z: 9, Pl: 0.2, EM: 3 }, { z: 12, Pl: 1.5, EM: 3 }], forage } } as unknown as Sondage],
})
const decomp = (p: Project) => runQc(p).filter((q) => q.msg.startsWith('zone décomprimée'))

describe('alerte zone décomprimée (pLM < 0,3 MPa et EM/pLM < 5)', () => {
  it('possible sans anomalie de forage', () => {
    const q = decomp(proj([]))
    expect(q).toHaveLength(1)
    expect(q[0].sev).toBe('warn')
    expect(q[0].msg).toContain('possible à 5')
  })
  it('confirmée quand le forage signale un vide au même endroit', () => {
    const q = decomp(proj([{ z: 5.2, vide: 1 }]))
    expect(q).toHaveLength(1)
    expect(q[0].sev).toBe('err')
    expect(q[0].msg).toContain('confirmée')
  })
})
