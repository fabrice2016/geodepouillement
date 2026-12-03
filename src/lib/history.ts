import type { Project } from '@/core/types'

/**
 * Historique des versions : copies du projet conservées dans IndexedDB (plus de place que localStorage).
 * Une copie automatique au plus toutes les 5 minutes pendant le travail, une copie avant tout remplacement du projet
 * (ouverture, démonstration, nouveau projet, restauration) ; les 20 plus récentes sont conservées.
 */
export interface Snap { id: number; t: number; label: string; name: string; sondages: number; size: number; json: string }
const DB = 'geodep-history', ST = 'snaps', KEEP = 20, EVERY = 5 * 60 * 1000
let lastAuto = 0

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB indisponible'))
    const rq = indexedDB.open(DB, 1)
    rq.onupgradeneeded = () => rq.result.createObjectStore(ST, { keyPath: 'id', autoIncrement: true })
    rq.onsuccess = () => res(rq.result)
    rq.onerror = () => rej(rq.error)
  })
}
const tx = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  open().then((db) => new Promise<T>((res, rej) => { const r = fn(db.transaction(ST, mode).objectStore(ST)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) }))

export async function listSnaps(): Promise<Snap[]> {
  const all = await tx<Snap[]>('readonly', (s) => s.getAll() as IDBRequest<Snap[]>)
  return all.sort((a, b) => b.t - a.t)
}
export async function addSnap(p: Project, label: string): Promise<void> {
  try {
    if (!p.sondages.length && !p.layers.length) return
    const json = JSON.stringify(p)
    const last = (await listSnaps())[0]
    if (last && last.json === json) return
    await tx('readwrite', (s) => s.add({ t: Date.now(), label, name: p.name, sondages: p.sondages.length, size: json.length, json } as Snap))
    const all = await listSnaps()
    await Promise.all(all.slice(KEEP).map((o) => tx('readwrite', (s) => s.delete(o.id))))
  } catch { /* historique facultatif */ }
}
/** Copie automatique espacée de 5 minutes */
export function autoSnap(p: Project) {
  const now = Date.now()
  if (now - lastAuto < EVERY) return
  lastAuto = now
  void addSnap(p, 'Automatique')
}
export const delSnap = (id: number) => tx('readwrite', (s) => s.delete(id))
