import type { Draft } from 'immer'
import { toast } from 'sonner'
import { DATA_KEYS } from '@/core/catalog'
import { CAT, depOf, newEssaiFor, newSonde, resultOf, rowsFor, useEngineFor, type Essai } from '@/core/raw/api'
import type { Project, Row } from '@/core/types'
import { useProject } from './project'

const ensureDep = (d: Draft<Project>) => {
  if (!d.depouillement) (d as any).depouillement = { app: 'DepouillementEssais', version: 2, essais: [], sondes: [] }
  const dep = d.depouillement as any
  dep.essais ||= []; dep.sondes ||= []
  return dep as { essais: Essai[]; sondes: any[] }
}

/** Recalcule les mesures des sondages à partir des essais retenus (une même clé d'essai = un seul régime : brut → mesures) */
export function syncMeasures(merge: string) {
  const st = useProject.getState()
  const p = st.project
  useEngineFor(p)
  const essais = depOf(p).essais
  const keys = new Set<string>()
  essais.forEach((e) => keys.add(e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key))
  essais.forEach((e) => { if (e.key === 'pdg') keys.add('pdg') })
  const out = new Map<string, Row[]>()
  for (const e of essais) {
    if (e.statut !== 'retenu') continue
    const dest = e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key
    const rows = rowsFor(p, e).map((r) => ({ ...r })) as Row[]
    const k = e.sd + '|' + dest
    out.set(k, [...(out.get(k) ?? []), ...rows])
  }
  const results = new Map(essais.map((e) => [e.id, e.statut === 'retenu' || true ? resultOf(p, e) : null]))
  st.edit((d) => {
    for (const sd of d.sondages) {
      for (const k of keys) {
        if (!DATA_KEYS.includes(k)) continue
        const rows = out.get(sd.id + '|' + k) ?? []
        const had = essais.some((e) => e.sd === sd.id && (e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key) === k) || (k === 'pdg' && essais.some((e) => e.sd === sd.id && e.key === 'pdg'))
        if (!had) continue
        if (rows.length) sd.data[k] = rows.sort((a, b) => a.z - b.z)
        else delete sd.data[k]
      }
    }
    const dep = ensureDep(d)
    dep.essais.forEach((e) => { const r = results.get(e.id); if (r) (e as any).resultat = r })
  }, { merge })
}

let lazyT: ReturnType<typeof setTimeout> | undefined
export const sondeActions = {
  add(nom?: string) {
    const st = useProject.getState()
    const sonde = newSonde(nom ?? `Sonde ${depOf(st.project).sondes.length + 1}`)
    st.edit((d) => { ensureDep(d).sondes.push(sonde as any) }, { merge: 'sonde-' + sonde.id })
    return sonde.id
  },
  patch(id: string, fn: (s: any) => void) {
    useProject.getState().edit((d) => { const s = ensureDep(d).sondes.find((x) => x.id === id); if (s) fn(s) }, { merge: 'sonde-' + id })
    syncMeasures('sonde-' + id)
  },
  duplicate(id: string) {
    const st = useProject.getState()
    const src = depOf(st.project).sondes.find((x) => x.id === id)
    if (!src) return null
    const c = JSON.parse(JSON.stringify(src)); c.id = 'SO' + Math.random().toString(36).slice(2, 9); c.nom = src.nom + ' (copie)'
    st.edit((d) => { ensureDep(d).sondes.push(c) }, { merge: 'sonde-' + c.id })
    return c.id as string
  },
  remove(id: string) {
    useProject.getState().edit((d) => { const dep = ensureDep(d); dep.sondes = dep.sondes.filter((x) => x.id !== id); dep.essais.forEach((e) => { if (e.sonde === id) e.sonde = null }) }, { merge: 'sonde-del-' + id })
    syncMeasures('sonde-del-' + id)
  },
}

export const rawActions = {
  add(key: string, sdId: string, z: number) {
    const st = useProject.getState()
    const e = newEssaiFor(st.project, key, sdId, z)
    st.edit((d) => { ensureDep(d).essais.push(e as any) }, { merge: 'raw-' + e.id })
    syncMeasures('raw-' + e.id)
    return e.id
  },
  /** Modifie un essai : `fn` reçoit l'essai (brouillon immer) */
  patch(id: string, fn: (e: Draft<Essai>) => void, sync: boolean | 'lazy' = true) {
    useProject.getState().edit((d) => {
      const e = ensureDep(d).essais.find((x) => x.id === id)
      if (!e) return
      fn(e as Draft<Essai>)
      e.maj = new Date().toISOString()
    }, { merge: 'raw-' + id })
    if (sync === 'lazy') { clearTimeout(lazyT); lazyT = setTimeout(() => syncMeasures('raw-' + id), 250) }
    else if (sync) syncMeasures('raw-' + id)
  },
  remove(id: string) {
    const st = useProject.getState()
    const e = depOf(st.project).essais.find((x) => x.id === id)
    st.edit((d) => { const dep = ensureDep(d); dep.essais = dep.essais.filter((x) => x.id !== id) }, { merge: 'raw-del-' + id })
    if (e) {
      // les mesures qui venaient de cet essai disparaissent avec lui
      syncMeasures('raw-del-' + id)
      const left = depOf(useProject.getState().project).essais.some((x) => x.sd === e.sd && x.key === e.key)
      if (!left) useProject.getState().edit((d) => { const s = d.sondages.find((q) => q.id === e.sd); if (s) delete s.data[e.key] }, { merge: 'raw-del-' + id })
    }
  },
  /** Retient d'un coup les essais donnés (un seul enregistrement, annulable d'un bloc) */
  retainMany(ids: string[]) {
    const set = new Set(ids)
    useProject.getState().edit((d) => { const now = new Date().toISOString(); ensureDep(d).essais.forEach((e) => { if (set.has(e.id)) { e.statut = 'retenu'; e.maj = now } }) }, { merge: 'raw-retain-many' })
    syncMeasures('raw-retain-many')
  },
  /** Rattache des essais (ex. orphelins d'un sondage supprimé) à un sondage */
  reattach(ids: string[], sdId: string) {
    const set = new Set(ids)
    useProject.getState().edit((d) => { ensureDep(d).essais.forEach((e) => { if (set.has(e.id)) e.sd = sdId }) }, { merge: 'raw-reattach' })
    syncMeasures('raw-reattach')
  },
  duplicate(id: string) {
    const st = useProject.getState()
    const e = depOf(st.project).essais.find((x) => x.id === id)
    if (!e) return null
    const nid = 'E' + Math.random().toString(36).slice(2, 9)
    const c = JSON.parse(JSON.stringify(e)); c.id = nid; c.z = e.z + 1; c.statut = 'revoir'
    st.edit((d) => { ensureDep(d).essais.push(c) }, { merge: 'raw-' + nid })
    syncMeasures('raw-' + nid)
    return nid
  },
}
export const CATKEYS = Object.keys(CAT)
export const notify = toast
