import type { Draft } from 'immer'
import { DATA_KEYS, paramsOf, pv } from '@/core/catalog'
import { FOREUSE_CAL, FOREUSE_CST, depOf, newEssaiFor, newSonde, resultOf, rowsFor, useEngineFor, type Essai, type Foreuse } from '@/core/raw/api'
import type { Project, Row } from '@/core/types'
import { uid } from '@/core/geocore'
import { nameKey } from '@/lib/niveau'
import { useProject } from './project'

export const ensureDep = (d: Draft<Project>) => {
  if (!d.depouillement) (d as any).depouillement = { app: 'DepouillementEssais', version: 2, essais: [], sondes: [] }
  const dep = d.depouillement as any
  dep.essais ||= []; dep.sondes ||= []; dep.foreuses ||= []
  return dep as { essais: Essai[]; sondes: any[]; foreuses: Foreuse[] }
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
    // paramètres écartés de cet essai seulement (l'essai reste retenu) : valeur retirée et marque x_<param> lue par pv()
    const ex: string[] = Array.isArray(e.exclP) ? e.exclP : []
    if (ex.length) { const cols = new Set((paramsOf(dest) ?? []).filter((q) => !q.derived).map((q) => q.id)); rows.forEach((r) => ex.forEach((id) => { if (cols.has(id)) r[id] = null; r['x_' + id] = 1 })) }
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

const CAL_K = FOREUSE_CAL.flatMap((c) => [c.d, c.f]) as string[]
const vide = (v: unknown) => typeof v !== 'number' || !isFinite(v)
/** Recopie les constantes de la foreuse dans un essai MWD ; l'étalonnage par défaut ne remplit que les valeurs vides (sauf force) */
function applyForeuse(e: Draft<Essai>, f: Foreuse, cal: 'vides' | 'tout' | 'non' = 'vides') {
  e.par ||= {}
  FOREUSE_CST.forEach((c) => { if (!vide(f[c.k])) e.par[c.k] = f[c.k] })
  if (cal !== 'non') CAL_K.forEach((k) => { if (!vide(f.cal?.[k]) && (cal === 'tout' || vide(e.par[k]))) e.par[k] = f.cal[k] })
}

/** Bibliothèque des foreuses (paramètres de forage MWD) */
export const foreuseActions = {
  add(nom?: string) {
    const st = useProject.getState()
    const f: Foreuse = { id: uid('FO'), nom: nom ?? `Foreuse ${depOf(st.project).foreuses.length + 1}`, cal: {}, com: '' }
    st.edit((d) => { ensureDep(d).foreuses.push(f) }, { merge: 'foreuse-' + f.id })
    return f.id
  },
  /** Modifie la foreuse ; ses constantes sont recopiées dans les forages rattachés */
  patch(id: string, fn: (f: Foreuse) => void) {
    useProject.getState().edit((d) => {
      const dep = ensureDep(d), f = dep.foreuses.find((x) => x.id === id); if (!f) return
      fn(f as Foreuse)
      dep.essais.forEach((e) => { if (e.foreuse === id) applyForeuse(e as Draft<Essai>, f as Foreuse, 'non') })
    }, { merge: 'foreuse-' + id })
    syncMeasures('foreuse-' + id)
  },
  duplicate(id: string) {
    const st = useProject.getState(), src = depOf(st.project).foreuses.find((x) => x.id === id)
    if (!src) return null
    const c = JSON.parse(JSON.stringify(src)) as Foreuse; c.id = uid('FO'); c.nom = src.nom + ' (copie)'
    st.edit((d) => { ensureDep(d).foreuses.push(c) }, { merge: 'foreuse-' + c.id })
    return c.id
  },
  remove(id: string) {
    useProject.getState().edit((d) => { const dep = ensureDep(d); dep.foreuses = dep.foreuses.filter((x) => x.id !== id); dep.essais.forEach((e) => { if (e.foreuse === id) e.foreuse = null }) }, { merge: 'foreuse-del-' + id })
  },
  /** Rattache des forages MWD à une foreuse (null : détache) */
  attach(essaiIds: string[], id: string | null) {
    useProject.getState().edit((d) => {
      const dep = ensureDep(d), f = id ? dep.foreuses.find((x) => x.id === id) : null
      dep.essais.forEach((e) => { if (essaiIds.includes(e.id) && e.key === 'forage') { e.foreuse = f ? f.id : null; if (f) applyForeuse(e as Draft<Essai>, f as Foreuse) } })
    }, { merge: 'foreuse-att-' + essaiIds.join(',') })
    syncMeasures('foreuse-att')
  },
  /** Crée une foreuse par machine lue dans l'en-tête des relevés (sondage › machine) et y rattache les forages MWD qui n'en ont pas */
  fromMachines(): { creees: number; rattaches: number } {
    let creees = 0, rattaches = 0
    const p = useProject.getState().project, sds = new Map(p.sondages.map((s) => [s.id, s]))
    const todo = depOf(p).essais.filter((e) => e.key === 'forage' && !e.foreuse && sds.get(e.sd)?.meta?.machine?.trim())
    if (!todo.length) return { creees, rattaches }
    useProject.getState().edit((d) => {
      const dep = ensureDep(d)
      for (const e of dep.essais) {
        if (e.key !== 'forage' || e.foreuse) continue
        const m = sds.get(e.sd)?.meta?.machine?.trim(); if (!m) continue
        let f = dep.foreuses.find((x) => x.machine === m || x.nom === m)
        if (!f) { f = { id: uid('FO'), nom: m, machine: m, modele: m, cal: {}, com: 'Créée d’après la machine lue dans les relevés' }; dep.foreuses.push(f); creees++ }
        e.foreuse = f.id; applyForeuse(e as Draft<Essai>, f as Foreuse); rattaches++
      }
    }, { merge: 'foreuse-machines' })
    syncMeasures('foreuse-machines')
    return { creees, rattaches }
  },
  /** Recopie l'étalonnage par défaut de la foreuse dans ses forages : valeurs vides seulement, ou toutes */
  applyCal(id: string, mode: 'vides' | 'tout') {
    useProject.getState().edit((d) => {
      const dep = ensureDep(d), f = dep.foreuses.find((x) => x.id === id); if (!f) return
      dep.essais.forEach((e) => { if (e.foreuse === id) applyForeuse(e as Draft<Essai>, f as Foreuse, mode) })
    }, { merge: 'foreuse-cal-' + id })
    syncMeasures('foreuse-cal-' + id)
  },
}

/** p0 qui relie Pl, Pf à Pl*, Pf* du fichier (Pl − Pl*, sinon Pf − Pf*) ; 0 si le fichier ne les distingue pas */
const p0OfNet = (r: Record<string, number | null>) => {
  const d = (g: number | null | undefined, n: number | null | undefined) => (typeof g === 'number' && typeof n === 'number' ? Math.round((g - n) * 1000) / 1000 : null)
  const a = d(r.Pl, r.Pls), b = d(r.Pf, r.Pfs)
  return a !== null && a > 0 ? a : b !== null && b > 0 ? b : 0
}

/** type de mesures alimenté par un essai brut (PANDA : 'panda') */
export const destOf = (e: Essai) => (e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key)
/** essais bruts qui alimentent les mesures `testKey` d'un sondage : s'il y en a, ces mesures sont recalculées depuis eux */
export const essaisSous = (p: Project, sdId: string, testKey: string) => depOf(p).essais.filter((e) => e.sd === sdId && (destOf(e) === testKey || (testKey === 'pdg' && e.key === 'pdg')))
/** types de mesures que l'on sait convertir en essais bruts (valeurs gardées telles quelles) */
export const CONVERTIBLES = new Set(['pressio'])

export const rawActions = {
  /**
   * Mesures saisies directement dans le sondage (sans essai brut) converties en essais retenus, valeurs inchangées :
   * elles peuvent ensuite être écartées (avec motif) et ne risquent plus d'être écrasées. Renvoie le nombre d'essais créés.
   */
  convertirMesures(sdId: string, testKey: string): number {
    const p = useProject.getState().project, sd = p.sondages.find((q) => q.id === sdId)
    if (!sd || !CONVERTIBLES.has(testKey) || essaisSous(p, sdId, testKey).length) return 0
    const rows = sd.data[testKey] ?? []
    if (!rows.length) return 0
    const P = paramsOf('pressio') ?? [], pls = P.find((q) => q.id === 'Pls'), pfs = P.find((q) => q.id === 'Pfs')
    const items = rows.map((r) => ({ sondage: sd.name, row: { z: r.z, EM: r.EM ?? null, Pl: r.Pl ?? null, Pf: r.Pf ?? null, Pls: pls ? pv('pressio', pls, r, { proj: p, sd }) : null, Pfs: pfs ? pv('pressio', pfs, r, { proj: p, sd }) : null } }))
    return rawActions.importBilan(items, { replace: false, create: false }, `(mesures de ${sd.name})`).created
  },
  /**
   * Bilan du pressiomètre déjà dépouillé ailleurs : un essai retenu par ligne, valeurs conservées telles quelles
   * (EM, Pl, Pf imposées ; Pl* et Pf* du fichier ; p0 saisi), modifiables ensuite dans Essais bruts. Un essai de même sondage et même profondeur est mis à jour.
   */
  importBilan(items: { sondage: string; row: Record<string, number | null> }[], opts: { replace: boolean; create: boolean }, src: string) {
    const st = useProject.getState()
    if (opts.create) {
      const names = [...new Set(items.map((i) => i.sondage.trim()))].filter((n) => n && !st.project.sondages.some((s) => nameKey(s.name) === nameKey(n)))
      if (names.length) st.edit((d) => { names.forEach((n) => d.sondages.push({ id: uid('S'), name: n, strata: [], data: {} } as never)) }, { merge: 'raw-bilan-sd' })
    }
    const p = useProject.getState().project, dep0 = depOf(p).essais
    const drop = new Set<string>()
    if (opts.replace) for (const n of new Set(items.map((i) => nameKey(i.sondage)))) { const sd = p.sondages.find((s) => nameKey(s.name) === n); if (sd) dep0.filter((e) => e.sd === sd.id && e.key === 'pressio').forEach((e) => drop.add(e.id)) }
    const plan: { id: string | null; essai: Essai | null; row: Record<string, number | null> }[] = []
    const z0 = new Set<string>()
    let skipped = 0
    for (const it of items) {
      const sd = p.sondages.find((s) => nameKey(s.name) === nameKey(it.sondage)), z = it.row.z
      if (!sd || typeof z !== 'number') { skipped++; continue }
      const dup = dep0.find((e) => e.sd === sd.id && e.key === 'pressio' && !drop.has(e.id) && Math.abs(e.z - z) < 1e-6)
      plan.push(dup ? { id: dup.id, essai: null, row: it.row } : { id: null, essai: newEssaiFor(p, 'pressio', sd.id, z), row: it.row })
      z0.add(sd.id)
    }
    const set = (e: Draft<Essai> | Essai, row: Record<string, number | null>) => {
      const ovr: Record<string, number> = {}
      for (const k of ['EM', 'Pl', 'Pf', 'Pls', 'Pfs'] as const) { const v = row[k]; if (typeof v === 'number' && Number.isFinite(v)) ovr[k] = v }
      e.statut = 'retenu'; e.p0 = { mode: 'saisi', val: p0OfNet(row) }; e.ovr = ovr; e.maj = new Date().toISOString()
      if (!e.com) e.com = `Import bilan pressiomètre ${src}`
    }
    st.edit((d) => {
      const dep = ensureDep(d)
      if (drop.size) dep.essais = dep.essais.filter((e) => !drop.has(e.id))
      for (const q of plan) {
        if (q.essai) { set(q.essai, q.row); dep.essais.push(q.essai as never) }
        else { const e = dep.essais.find((x) => x.id === q.id); if (e) set(e as Draft<Essai>, q.row) }
      }
    }, { merge: 'raw-bilan' })
    syncMeasures('raw-bilan')
    return { created: plan.filter((q) => q.essai).length, updated: plan.filter((q) => !q.essai).length, removed: drop.size, skipped, sondages: z0.size }
  },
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
