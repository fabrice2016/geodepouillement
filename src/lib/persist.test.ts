import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { loadCurrent, saveCurrent } from './persist'

describe('sauvegarde IndexedDB', () => {
  it('relit un gros projet (> 5 Mo) tel qu\'il a été écrit', async () => {
    const json = JSON.stringify({ rows: Array.from({ length: 300_000 }, (_, i) => [i, i * 0.01, 'x']) })
    expect(json.length).toBeGreaterThan(5_000_000)
    await saveCurrent(json, 123)
    const s = await loadCurrent()
    expect(s?.t).toBe(123)
    expect(s?.json).toBe(json)
  })
  it('écrase la version précédente', async () => {
    await saveCurrent('{"a":1}', 1)
    await saveCurrent('{"a":2}', 2)
    expect((await loadCurrent())?.json).toBe('{"a":2}')
  })
})
