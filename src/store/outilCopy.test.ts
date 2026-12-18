import { describe, expect, it } from 'vitest'
import { blankProject } from '@/core/normalize'
import type { Project } from '@/core/types'
import { actions, useProject } from './project'

describe('outil de forage : application à plusieurs sondages', () => {
  it('copie outil et diamètre aux seuls sondages choisis ; un outil absent efface celui des sondages choisis', () => {
    const sd = (id: string, outil?: { k: string; d: string }) => ({ id, name: id, strata: [], data: {}, ...(outil ? { outil } : {}) })
    useProject.setState({ project: { ...blankProject(), sondages: [sd('A', { k: 'tariere', d: '63' }), sd('B'), sd('C', { k: 'pelle', d: '' }), sd('D')] } as unknown as Project } as never)
    expect(actions.copyMeta('A', ['outilk'], ['B', 'D'])).toBe(2)
    const s = () => useProject.getState().project.sondages
    expect(s().map((x) => x.outil)).toEqual([{ k: 'tariere', d: '63' }, { k: 'tariere', d: '63' }, { k: 'pelle', d: '' }, { k: 'tariere', d: '63' }])
    actions.copyMeta('B', ['outilk'], ['C']); expect(s()[2].outil).toEqual({ k: 'tariere', d: '63' })
    s()[1].outil && useProject.getState().edit((d) => { delete d.sondages[1].outil })
    actions.copyMeta('B', ['outilk'], ['D']); expect(s()[3].outil).toBeUndefined()
  })
})
