/**
 * Import des fichiers d'appareils et des PV de laboratoire (PDF) : lecture, aperçu validé par l'utilisateur (ImportHost), puis enregistrement
 * d'un seul bloc dans le projet (annulable d'un coup). Remplace l'ancien moteur HTML hébergé dans un cadre.
 */
import { create } from 'zustand'
import { toast } from 'sonner'
import { readDeviceBytes, type DeviceItem, type RawFile } from '@/core/raw/devices'
import { applyDevPlan, ctxOf, prepareDeviceImport, type DevForm, type DevModel } from '@/core/raw/devImport'
import { applyLabPlan, parseLabPV, prepareLabImport, type LabForm, type LabModel, type PvDoc } from '@/core/raw/labPv'
import { syncMeasures, ensureDep, rawActions, foreuseActions } from '@/store/raw'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import type { Essai } from '@/core/raw/api'
import type { Sondage } from '@/core/types'
import type { CoupeRow } from './coupes'
import { applyChem, chemModel, isChem, type ChemModel, type ChemRow } from './chemImport'

/** Choix validés dans l'aperçu « Terrain » (coupes et/ou essais) et dans l'aperçu « Laboratoire » (PV et/ou analyses chimiques) */
export interface TerrainChoice { coupes: { rows: CoupeRow[]; create: boolean } | null; dev: DevForm | null }
export interface LaboChoice { lab: LabForm | null; chem: ChemRow[] | null }
/** Aperçu en attente de validation : une promesse résolue par le dialogue (choix validés, ou null si annulé) */
export type PendingImport =
  | { kind: 'terrain'; coupes: File[] | null; dev: DevModel | null; resolve: (f: TerrainChoice | null) => void }
  | { kind: 'labo'; lab: LabModel | null; chem: ChemModel | null; resolve: (f: LaboChoice | null) => void }
export const useImportPreview = create<{ pending: PendingImport | null }>(() => ({ pending: null }))
const ask = <K extends PendingImport['kind']>(p: Omit<Extract<PendingImport, { kind: K }>, 'resolve'>) =>
  new Promise<any>((resolve) => useImportPreview.setState({ pending: { ...p, resolve: (f: unknown) => { useImportPreview.setState({ pending: null }); resolve(f) } } as unknown as PendingImport }))

/** Enregistre le résultat d'un import (sondages créés ou complétés, essais, sondes) en un seul pas d'historique, puis recalcule les mesures */
function commit(sondages: Sondage[], essais: Essai[], sondes: any[], merge: string) {
  useProject.getState().edit((d) => {
    const byId = new Map(d.sondages.map((s) => [s.id, s]))
    for (const s of sondages) {
      const cur = byId.get(s.id)
      if (!cur) { d.sondages.push(s as any); continue }
      for (const k of ['lat', 'lon', 'x', 'y', 'zt'] as const) if (s[k] !== undefined && cur[k] !== s[k]) (cur as any)[k] = s[k]
      if (s.outil && JSON.stringify(s.outil) !== JSON.stringify(cur.outil)) cur.outil = { ...s.outil }
      if (s.meta && JSON.stringify(s.meta) !== JSON.stringify(cur.meta)) cur.meta = { ...s.meta }
    }
    const dep = ensureDep(d)
    dep.essais = essais as any
    dep.sondes = sondes
  }, { merge })
  syncMeasures(merge)
}

function showFirst(first: Essai | null, calSondeId: string | null) {
  const ui = useUI.getState()
  if (first) { ui.set({ rawSel: first.id }); useProject.getState().setActive(first.sd); ui.setPage('bruts') }
  else if (calSondeId) ui.setPage('sondes')
}

/** Aperçu « Terrain » : coupes (fichiers déjà triés, lus par l'aperçu) et relevés d'appareil, validés et enregistrés d'un bloc */
export async function importTerrain(coupes: File[], devFiles: RawFile[], opts: { stay?: boolean } = {}) {
  let model: DevModel | null = null
  if (devFiles.length) {
    const items: DeviceItem[] = [], bad: string[] = []
    for (const f of devFiles) { try { const it = await readDeviceBytes(f.bytes, f.name); if (it) items.push(it); else bad.push(f.name) } catch (x) { bad.push(f.name + ' (' + (x as Error).message + ')') } }
    const prep = prepareDeviceImport(items, bad, ctxOf(useProject.getState().project))
    if ('error' in prep) toast.error(prep.error); else model = prep.model
  }
  if (!coupes.length && !model) return
  const ch: TerrainChoice | null = await ask<'terrain'>({ kind: 'terrain', coupes: coupes.length ? coupes : null, dev: model })
  if (!ch || (!ch.coupes && !ch.dev)) return
  const msg: string[] = []
  let res: ReturnType<typeof applyDevPlan> | null = null, nb = 0
  // coupes d'abord (les sondages créés sont ensuite retrouvés par les essais), le tout en un seul pas d'historique
  const { applyCoupesRows } = ch.coupes ? await import('@/features/pages/CoupesImport') : { applyCoupesRows: null }
  useProject.getState().group(() => {
    if (ch.coupes && applyCoupesRows) msg.push('Coupes : ' + applyCoupesRows(ch.coupes.rows, ch.coupes.create))
    if (ch.dev && model) {
      res = applyDevPlan(useProject.getState().project, model, ch.dev)
      commit(res.sondages, res.essais, res.sondes, 'import-appareils')
      // bilan pressiométrique d'un export Jean Lutz : essais retenus dans Essais bruts (valeurs conservées)
      for (const b of res.bilans) { const r = rawActions.importBilan(b.rows.map((row) => ({ sondage: b.sondage, row: { ...row } })), { replace: false, create: true }, b.fname); nb += r.created + r.updated }
      msg.push('Essais : ' + res.message + (nb ? ` · bilan pressiométrique : ${nb} essai(s) retenu(s)` : ''))
      const fm = foreuseActions.fromMachines()
      if (fm.rattaches) msg.push(`Foreuses : ${fm.rattaches} forage(s) rattaché(s)${fm.creees ? `, ${fm.creees} foreuse(s) créée(s) d’après la machine` : ''}`)
    }
  })
  const r = res as ReturnType<typeof applyDevPlan> | null
  if (r && !opts.stay) showFirst(r.first, r.calSondeId)
  toast.success(msg.join('\n'), { description: 'Ctrl+Z annule tout l’import.' })
}

/** Aperçu « Laboratoire » : PV de laboratoire et rapports d'analyses chimiques (PDF), validés et enregistrés d'un bloc */
export async function importLabo(files: RawFile[]) {
  const { pdfPages, pdfLines } = await import('./pdfText')
  toast.info('Lecture du PDF…')
  const pvs: PvDoc[] = [], bad: string[] = [], chemF: { name: string; lines: Awaited<ReturnType<typeof pdfLines>> }[] = []
  for (const f of files) {
    try {
      const lines = await pdfLines(f.bytes.slice().buffer)
      if (isChem(lines)) { chemF.push({ name: f.name, lines }); continue }
      const r = parseLabPV(await pdfPages(f.bytes), f.name)
      if (r.samples.length) pvs.push(r); else bad.push(f.name + ' (aucun essai reconnu)')
    } catch (x) { bad.push(f.name + ' (' + ((x as Error)?.message || x) + ')') }
  }
  const project = useProject.getState().project
  const lab = pvs.length ? prepareLabImport(pvs, bad, project) : null
  const chem = chemF.length ? chemModel(chemF, project) : null
  if (!lab && !chem) { toast.error('PDF non reconnu : ' + (bad.join(', ') || 'aucun fichier') + '.'); return }
  if (!lab && bad.length) toast.error('Non reconnu : ' + bad.join(', '))
  const ch: LaboChoice | null = await ask<'labo'>({ kind: 'labo', lab, chem })
  if (!ch || (!ch.lab && !ch.chem)) return
  const msg: string[] = []
  let first: Essai | null = null
  useProject.getState().group(() => {
    if (ch.lab && lab) {
      const res = applyLabPlan(useProject.getState().project, lab, ch.lab)
      commit(res.sondages, res.essais, res.sondes, 'import-pv')
      first = res.first; msg.push('PV : ' + res.message)
    }
    if (ch.chem) { let n = 0; useProject.getState().edit((d) => { n = applyChem(d, ch.chem!) }); msg.push(`Analyses chimiques : ${n} échantillon(s) importé(s) (même sondage et même profondeur : remplacé)`) }
  })
  if (ch.chem && !ch.lab) useUI.getState().setPage('agress'); else showFirst(first, null)
  toast.success(msg.join('\n'), { description: 'Ctrl+Z annule tout l’import.' })
}
