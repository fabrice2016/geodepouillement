import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'

// navigateur simulé : sélecteur « Enregistrer sous » et fichier en mémoire
let contenu = ''
const handle = { name: 'chantier.json', queryPermission: async () => 'granted', createWritable: async () => { let buf = ''; return { write: async (s: string) => { buf += s }, close: async () => { contenu = buf } } } }
const g = globalThis as Record<string, unknown>
g.window = { showSaveFilePicker: async () => handle }
g.localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }

describe('fichier lié', () => {
  it('enregistre, réenregistre après une modification, se délie quand le projet est remplacé', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { useProject } = await import('@/store/project')
    const { blankProject } = await import('@/core/normalize')
    const F = await import('./fichierLie')
    F.demarrerFichierLie()
    expect(F.fichierSupporte).toBe(true)
    useProject.getState().load({ ...blankProject(), name: 'Essai' })
    expect(await F.enregistrerSous()).toBe(true)
    expect(F.useFichier.getState()).toMatchObject({ etat: 'actif', nom: 'chantier.json' })
    expect(JSON.parse(contenu).name).toBe('Essai')
    expect(useProject.getState().exportedRev).toBe(useProject.getState().rev)
    useProject.setState((s) => ({ project: { ...s.project, name: 'Essai 2' }, rev: s.rev + 1 }))
    await vi.advanceTimersByTimeAsync(1500)
    expect(JSON.parse(contenu).name).toBe('Essai 2')
    useProject.getState().load(blankProject()) // autre projet : le fichier ne doit plus être touché
    expect(F.useFichier.getState().etat).toBe('aucun')
    useProject.setState((s) => ({ project: { ...s.project, name: 'Autre' }, rev: s.rev + 1 }))
    await vi.advanceTimersByTimeAsync(1500)
    expect(JSON.parse(contenu).name).toBe('Essai 2')
    vi.useRealTimers()
  })
})
