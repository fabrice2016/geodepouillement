/**
 * Fichier lié : après un « Enregistrer sous… » (ou une ouverture par le sélecteur), le projet est réenregistré tout seul
 * dans ce fichier .json à chaque modification (Chrome, Edge : File System Access API). Le lien est gardé d'une session
 * à l'autre (IndexedDB) ; le navigateur redemande alors l'autorisation d'écrire au premier clic. Il est coupé dès que le
 * projet est remplacé (nouveau, autre fichier, démonstration) pour ne jamais écraser le mauvais fichier.
 */
import { create } from 'zustand'
import { toast } from 'sonner'
import { toLegacyJson } from '@/core/normalize'
import { useProject } from '@/store/project'

type Handle = FileSystemFileHandle & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
}
type Win = Window & {
  showSaveFilePicker?: (o: unknown) => Promise<Handle>
  showOpenFilePicker?: (o: unknown) => Promise<Handle[]>
}
const W = (typeof window !== 'undefined' ? window : undefined) as Win | undefined
export const fichierSupporte = !!W?.showSaveFilePicker

export type EtatFichier = 'aucun' | 'actif' | 'autorisation' | 'erreur'
export const useFichier = create<{ etat: EtatFichier; nom: string | null; heure: string | null }>(() => ({ etat: 'aucun', nom: null, heure: null }))

let handle: Handle | null = null
let enCours: Promise<void> | null = null, encore = false
const TYPES = [{ description: 'Projet GéoDépouillement', accept: { 'application/json': ['.json'] } }]

/* ---- conservation du lien (IndexedDB : un handle de fichier se range tel quel) */
const DB = 'geodep-fichier', ST = 'lien'
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
}
let file: Promise<void> = Promise.resolve()
function garder(h: Handle | null) { file = file.then(() => garder1(h)); return file } // écritures dans l'ordre
async function garder1(h: Handle | null) {
  try { const d = await db(); await new Promise<void>((res, rej) => { const tx = d.transaction(ST, 'readwrite'); if (h) tx.objectStore(ST).put(h, 'h'); else tx.objectStore(ST).delete('h'); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error) }); d.close() } catch { /* lien non conservé : il faudra relier */ }
}
async function relire(): Promise<Handle | null> {
  try { const d = await db(); const h = await new Promise<Handle | null>((res) => { const r = d.transaction(ST, 'readonly').objectStore(ST).get('h'); r.onsuccess = () => res((r.result as Handle) ?? null); r.onerror = () => res(null) }); d.close(); return h } catch { return null }
}

const heure = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const nomProjet = () => (useProject.getState().project.name || 'projet').replace(/[^\w\-àâäéèêëîïôöùûüç ]+/gi, '_').trim() || 'projet'

async function autorise(h: Handle, demander: boolean): Promise<boolean> {
  if (!h.queryPermission) return true
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true
  return demander && !!h.requestPermission && (await h.requestPermission({ mode: 'readwrite' })) === 'granted'
}

/** Écrit le projet dans le fichier lié (une écriture à la fois ; une modification pendant l'écriture en relance une) */
async function ecrire(): Promise<void> {
  if (!handle) return
  if (enCours) { encore = true; return enCours }
  const h = handle, rev = useProject.getState().rev
  enCours = (async () => {
    try {
      if (!(await autorise(h, false))) { useFichier.setState({ etat: 'autorisation' }); return }
      const w = await h.createWritable()
      await w.write(JSON.stringify(toLegacyJson(useProject.getState().project)))
      await w.close()
      if (handle === h) { useProject.setState({ exportedRev: rev, save: 'exported', lastExport: heure() }); useFichier.setState({ etat: 'actif', heure: heure() }) }
    } catch (e) {
      useFichier.setState({ etat: 'erreur' })
      toast.error('Enregistrement dans le fichier impossible', { description: (e as Error)?.message ?? String(e), id: 'fichier-lie' })
    } finally { enCours = null }
  })()
  await enCours
  if (encore) { encore = false; await ecrire() }
}

function activer(h: Handle) {
  handle = h; void garder(h)
  useFichier.setState({ etat: 'actif', nom: h.name, heure: null })
}

/** Ctrl+S : enregistre dans le fichier lié ; sans lien, « Enregistrer sous… » (ou téléchargement si le navigateur ne sait pas) */
export async function enregistrer(): Promise<boolean> {
  if (handle) {
    if (useFichier.getState().etat !== 'actif' && !(await autorise(handle, true))) return false
    useFichier.setState({ etat: 'actif' }); await ecrire()
    if (useFichier.getState().etat === 'actif') toast.success(`Enregistré dans ${handle.name}`, { id: 'fichier-lie' })
    return true
  }
  return enregistrerSous()
}

/** Choisit le fichier .json où le projet sera désormais enregistré automatiquement */
export async function enregistrerSous(): Promise<boolean> {
  if (!W?.showSaveFilePicker) return false
  try {
    const h = await W.showSaveFilePicker({ suggestedName: `${nomProjet()}.json`, types: TYPES })
    activer(h); await ecrire()
    if (useFichier.getState().etat === 'actif') toast.success(`Projet lié à ${h.name}`, { description: 'Chaque modification y est désormais enregistrée automatiquement.', id: 'fichier-lie' })
    return true
  } catch (e) { if ((e as Error)?.name !== 'AbortError') toast.error('Enregistrement impossible', { description: (e as Error)?.message }); return false }
}

/** Ouvre un projet par le sélecteur du navigateur et le lie au fichier ouvert ; null si non disponible ou annulé */
export async function ouvrirEtLier(ouvrir: (f: File) => Promise<boolean>): Promise<boolean | null> {
  if (!W?.showOpenFilePicker) return null
  let h: Handle
  try { [h] = await W.showOpenFilePicker({ types: TYPES, multiple: false }) } catch { return false }
  const ok = await ouvrir(await h.getFile())
  if (ok) { activer(h); useFichier.setState({ heure: heure() }); toast.message(`Lié à ${h.name}`, { description: 'Les modifications y seront enregistrées automatiquement.' }) }
  return ok
}

/** Coupe le lien (le fichier n'est plus modifié) */
export function delier() { handle = null; void garder(null); useFichier.setState({ etat: 'aucun', nom: null, heure: null }) }

/** Au démarrage : stockage protégé, lien repris, enregistrement automatique après chaque modification */
export function demarrerFichierLie() {
  void navigator.storage?.persist?.().catch(() => undefined) // le navigateur n'efface plus le projet pour faire de la place
  if (!fichierSupporte) return
  void relire().then(async (h) => {
    if (!h || handle) return
    handle = h
    useFichier.setState({ etat: (await autorise(h, false)) ? 'actif' : 'autorisation', nom: h.name })
  })
  let gen = useProject.getState().gen, rev = useProject.getState().rev, t: ReturnType<typeof setTimeout> | undefined
  useProject.subscribe((s) => {
    if (s.gen !== gen) { gen = s.gen; rev = s.rev; if (handle) delier(); return }
    if (s.rev === rev) return
    rev = s.rev
    if (handle && useFichier.getState().etat === 'actif') { clearTimeout(t); t = setTimeout(() => void ecrire(), 1200) }
  })
}
