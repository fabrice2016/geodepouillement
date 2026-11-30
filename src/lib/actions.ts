import { toast } from 'sonner'
import { confirm } from '@/components/confirm'
import { blankProject, normalizeProject } from '@/core/normalize'
import { exportJson, readText } from '@/lib/io'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { countRows } from '@/core/calc'
import { queueFiles, queueView } from '@/features/pages/Bruts'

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

export async function openProjectFile(file: File) {
  try {
    const p = normalizeProject(JSON.parse(await readText(file)))
    if (!p) throw new Error('structure invalide : liste de sondages absente')
    if (hasWork() && !(await confirm(`Ouvrir « ${file.name} » ?`, 'Le projet courant sera remplacé.', { action: 'Ouvrir', danger: true }))) return
    useProject.getState().load(p)
    toast.success(`Projet ouvert : ${p.sondages.length} sondage(s)`)
    useUI.getState().setPage('apercu')
  } catch (e) {
    toast.error('Fichier illisible', { description: String((e as Error).message || e) })
  }
}

export function saveProject() {
  exportJson(useProject.getState().project)
  useProject.getState().markExported()
  toast.success('Projet exporté (.json)')
}

/** Importe des relevés d'appareil (.txt, .lim, .bor, .csv) ou des PV de laboratoire PDF : l'analyse et l'aperçu sont assurés par le moteur complet */
export function importRawFiles(files: File[]) {
  if (!files.length) return
  useUI.getState().set({ rawMode: 'advanced' })
  useUI.getState().setPage('bruts')
  queueFiles(files)
  toast.info(`${files.length} fichier(s) transmis au moteur d’analyse`, { description: 'Vérifiez l’aperçu proposé, puis validez la création des essais.' })
}

/** Ouvre les coupes de sondage imprimables (PDF / SVG) du moteur complet */
export function openPrintableCoupes() {
  useUI.getState().set({ rawMode: 'advanced' })
  useUI.getState().setPage('bruts')
  queueView('coupe')
}
