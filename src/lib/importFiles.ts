/**
 * Import des fichiers d'appareils et des PV de laboratoire (PDF) : lecture, aperçu validé par l'utilisateur (ImportHost), puis enregistrement
 * d'un seul bloc dans le projet (annulable d'un coup). Remplace l'ancien moteur HTML hébergé dans un cadre.
 */
import { create } from 'zustand'
import { toast } from 'sonner'
import { expandArchives, readDeviceBytes, type DeviceItem, type RawFile } from '@/core/raw/devices'
import { applyDevPlan, ctxOf, prepareDeviceImport, calJoursSet, type DevForm, type DevModel } from '@/core/raw/devImport'
import { applyLabPlan, parseLabPV, prepareLabImport, type LabForm, type LabModel, type PvDoc } from '@/core/raw/labPv'
import { syncMeasures, ensureDep, rawActions } from '@/store/raw'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import type { Essai } from '@/core/raw/api'
import type { Sondage } from '@/core/types'

/** Aperçu en attente de validation : une promesse résolue par le dialogue (formulaire validé, ou null si annulé) */
export type PendingImport =
  | { kind: 'dev'; model: DevModel; resolve: (f: DevForm | null) => void }
  | { kind: 'lab'; model: LabModel; resolve: (f: LabForm | null) => void }
export const useImportPreview = create<{ pending: PendingImport | null }>(() => ({ pending: null }))
const ask = <K extends PendingImport['kind']>(p: Omit<Extract<PendingImport, { kind: K }>, 'resolve'>) =>
  new Promise<any>((resolve) => useImportPreview.setState({ pending: { ...p, resolve: (f: unknown) => { useImportPreview.setState({ pending: null }); resolve(f) } } as PendingImport }))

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

async function importDevices(items: DeviceItem[], bad: string[]) {
  const project = useProject.getState().project
  const prep = prepareDeviceImport(items, bad, ctxOf(project))
  if ('error' in prep) { toast.error(prep.error); return }
  const F: DevForm | null = await ask<'dev'>({ kind: 'dev', model: prep.model })
  if (!F) return
  if (+F.cj > 0) calJoursSet(+F.cj)
  const res = applyDevPlan(useProject.getState().project, prep.model, F)
  commit(res.sondages, res.essais, res.sondes, 'import-appareils')
  // bilan pressiométrique d'un export Jean Lutz : essais retenus dans Essais bruts (valeurs conservées)
  let nb = 0
  for (const b of res.bilans) { const r = rawActions.importBilan(b.rows.map((row) => ({ sondage: b.sondage, row: { ...row } })), { replace: false, create: true }, b.fname); nb += r.created + r.updated }
  showFirst(res.first, res.calSondeId)
  toast.success(res.message + (nb ? ` · bilan pressiométrique : ${nb} essai(s) retenu(s)` : ''))
}

async function importLab(files: RawFile[]) {
  const { pdfPages } = await import('./pdfText')
  toast.info('Lecture du PDF…')
  const pvs: PvDoc[] = [], bad: string[] = []
  for (const f of files) {
    try { const r = parseLabPV(await pdfPages(f.bytes), f.name); if (r.samples.length) pvs.push(r); else bad.push(f.name + ' (aucun essai reconnu)') } catch (x) { bad.push(f.name + ' (' + ((x as Error)?.message || x) + ')') }
  }
  if (!pvs.length) { toast.error('PV non reconnu : ' + (bad.join(', ') || 'aucun fichier') + '.'); return }
  const model = prepareLabImport(pvs, bad, useProject.getState().project)
  const F: LabForm | null = await ask<'lab'>({ kind: 'lab', model })
  if (!F) return
  const res = applyLabPlan(useProject.getState().project, model, F)
  commit(res.sondages, res.essais, res.sondes, 'import-pv')
  showFirst(res.first, null)
  toast.success(res.message)
}

/** Point d'entrée commun : les PDF sont des PV de laboratoire, le reste des fichiers d'appareil (archives .zip dépliées d'abord) */
export async function importFiles(files: File[]) {
  const raw: RawFile[] = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))
  const { files: fl, nz, lsv, dup } = await expandArchives(raw)
  if (nz) toast.info(`${nz} archive(s) décompressée(s) : ${fl.length} fichier(s) à importer${lsv ? ', ' + lsv + ' enregistrement(s) brut(s) .lsv ignoré(s)' : ''}${dup ? ', ' + dup + ' doublon(s) écarté(s)' : ''}.`)
  const pdf = fl.filter((f) => /\.pdf$/i.test(f.name) || String.fromCharCode(...f.bytes.slice(0, 4)) === '%PDF'), rest = fl.filter((f) => !pdf.includes(f))
  if (pdf.length) await importLab(pdf)
  if (rest.length) {
    const items: DeviceItem[] = [], bad: string[] = []
    for (const f of rest) { try { const it = await readDeviceBytes(f.bytes, f.name); if (it) items.push(it); else bad.push(f.name) } catch (x) { bad.push(f.name + ' (' + (x as Error).message + ')') } }
    await importDevices(items, bad)
  }
}
