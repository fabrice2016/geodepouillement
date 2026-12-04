/**
 * Sauvegarde automatique du projet courant dans IndexedDB (plusieurs centaines de Mo possibles, contre ~5 Mo pour localStorage).
 * localStorage ne garde qu'une copie de secours quand le projet est petit ; l'horodatage départage les deux au démarrage.
 */
const DB = 'geodep-current', ST = 'current', ID = 'project'
export interface Saved { id: string; t: number; json: string }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB indisponible'))
    const rq = indexedDB.open(DB, 1)
    rq.onupgradeneeded = () => rq.result.createObjectStore(ST, { keyPath: 'id' })
    rq.onsuccess = () => res(rq.result)
    rq.onerror = () => rej(rq.error)
    rq.onblocked = () => rej(new Error('IndexedDB bloquée'))
  })
}

export async function saveCurrent(json: string, t: number): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(ST, 'readwrite')
      tx.objectStore(ST).put({ id: ID, t, json } as Saved)
      tx.oncomplete = () => res()
      tx.onerror = () => rej(tx.error)
      tx.onabort = () => rej(tx.error)
    })
  } finally { db.close() }
}

export async function loadCurrent(): Promise<Saved | null> {
  const db = await open()
  try {
    return await new Promise<Saved | null>((res, rej) => {
      const r = db.transaction(ST, 'readonly').objectStore(ST).get(ID)
      r.onsuccess = () => res((r.result as Saved) ?? null)
      r.onerror = () => rej(r.error)
    })
  } finally { db.close() }
}
