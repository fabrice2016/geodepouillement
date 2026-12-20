import { toast } from 'sonner'
import { confirm } from '@/components/confirm'
import { blankProject, normalizeProject } from '@/core/normalize'
import { exportJson, readText } from '@/lib/io'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { countRows } from '@/core/calc'
import { enregistrer, fichierSupporte, ouvrirEtLier, useFichier } from './fichierLie'

const hasWork = () => {
  const p = useProject.getState().project
  return p.sondages.length > 0 || p.layers.length > 0
}

export async function newProject() {
  if (hasWork() && !(await confirm('Créer un projet vierge ?', 'Le projet courant sera remplacé. Pensez à l’exporter avant si vous voulez le conserver.', { action: 'Remplacer', danger: true }))) return
  useProject.getState().load(blankProject())
  toast.success('Nouveau projet créé')
  useUI.getState().setPage('sondages')
}

export async function loadDemo() {
  if (hasWork() && !(await confirm('Charger le projet de démonstration ?', '20 sondages, 5 ouvrages et une grande variété d’essais. Le projet courant sera remplacé.', { action: 'Charger', danger: true }))) return
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'demo-project.json')
    const p = normalizeProject(await r.json())
    if (!p) throw new Error('format')
    useProject.getState().load(p)
    useUI.getState().set({ groupFilter: '' })
    toast.success(`Démonstration chargée : ${p.sondages.length} sondages, ${p.sondages.reduce((n, s) => n + countRows(s), 0)} mesures`)
    useUI.getState().setPage('apercu')
  } catch {
    toast.error('Impossible de charger la démonstration')
  }
}

/** Jeu d'essai : 5 forages MWD synthétiques avec vides francs, vide bridé, terrain décomprimé et bourrage (voir core/demoCavites.ts) */
export async function loadDemoCavites() {
  if (hasWork() && !(await confirm('Charger l’exemple « forages avec cavités » ?', '5 forages synthétiques pour tester la détection de vides. Le projet courant sera remplacé.', { action: 'Charger', danger: true }))) return
  try {
    const [{ buildCavitesDemo }, { syncMeasures }] = await Promise.all([import('@/core/demoCavites'), import('@/store/raw')])
    const r = await fetch(import.meta.env.BASE_URL + 'demo-project.json')
    const p = normalizeProject(buildCavitesDemo(await r.json()))
    if (!p) throw new Error('format')
    const st = useProject.getState()
    st.load(p)
    syncMeasures('demo-cavites') // mesures des sondages recalculées depuis les essais bruts retenus
    useProject.setState({ exportedRev: useProject.getState().rev, past: [] })
    useUI.getState().set({ groupFilter: '' })
    toast.success('Exemple chargé : 5 forages MWD avec cavités', { description: 'Ouvrez « Essais bruts » pour voir les vides détectés.' })
    useUI.getState().setPage('bruts')
  } catch {
    toast.error('Impossible de charger l’exemple')
  }
}

export async function openProjectFile(file: File): Promise<boolean> {
  try {
    const p = normalizeProject(JSON.parse(await readText(file)))
    if (!p) throw new Error('structure invalide : liste de sondages absente')
    if (hasWork() && !(await confirm(`Ouvrir « ${file.name} » ?`, 'Le projet courant sera remplacé.', { action: 'Ouvrir', danger: true }))) return false
    useProject.getState().load(p)
    toast.success(`Projet ouvert : ${p.sondages.length} sondage(s)`)
    useUI.getState().setPage('apercu')
    return true
  } catch (e) {
    toast.error('Fichier illisible', { description: String((e as Error).message || e) })
    return false
  }
}

/** Ctrl+S : enregistre dans le fichier lié (« Enregistrer sous… » la première fois) ; sans prise en charge du navigateur, téléchargement */
export async function saveProject() {
  if (fichierSupporte) { await enregistrer(); return }
  exportCopy()
}

/** Téléchargement d'une copie .json du projet (sans toucher au fichier lié) */
export function exportCopy() {
  exportJson(useProject.getState().project)
  if (!fichierSupporte || useFichier.getState().etat !== 'actif') useProject.getState().markExported()
  toast.success('Copie du projet téléchargée (.json)')
}

/** Ctrl+O : ouvre un projet ; par le sélecteur du navigateur quand il le permet, pour le lier au fichier ouvert */
export async function openProject() {
  const r = await ouvrirEtLier(openProjectFile)
  if (r === null) document.getElementById('open-project-input')?.click()
}

/** Import de fichiers (relevés d'appareil, exports Jean Lutz, coupes, PV et analyses de laboratoire) : voir l'import unique (`importAll`) */
export async function importRawFiles(files: File[]) {
  if (!files.length) return
  const { importAll } = await import('./importAll')
  await importAll(files)
}

