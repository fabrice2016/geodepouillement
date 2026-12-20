import { create } from 'zustand'
import { produce, type Draft } from 'immer'
import { TEST } from '@/core/catalog'
import { ok, uid } from '@/core/geocore'
import { blankProject, normalizeProject } from '@/core/normalize'
import { profileLayers } from '@/core/applyProfile'
import { blankEquip } from '@/core/equip'
import { placerAutour, type Placement } from '@/core/placer'
import { convertCrs, fromLonLat, isGeoref, toLonLat } from '@/lib/geo'
import { addSnap, autoSnap } from '@/lib/history'
import { nameKey } from '@/lib/niveau'
import { loadCurrent, saveCurrent } from '@/lib/persist'
import type { Layer, Project, Row, Sondage } from '@/core/types'

const KEY = 'geodep-v2'
export const MIN_THICK = 0.05
export type SaveState = 'idle' | 'local' | 'exported' | 'error'

interface ProjectStore {
  project: Project
  past: Project[]
  future: Project[]
  save: SaveState
  lastExport: string
  rev: number
  /** change à chaque remplacement du projet (nouveau, ouverture, démo) : coupe le lien avec le fichier enregistré */
  gen: number
  /** révision au dernier export / ouverture de fichier (modifications non exportées si rev > exportedRev) */
  exportedRev: number
  /** Modifie le projet (historique annuler/rétablir inclus) */
  edit: (fn: (d: Draft<Project>) => void, opts?: { merge?: string }) => void
  /** Plusieurs modifications (edit) regroupées en un seul pas d'historique : un seul Ctrl+Z les annule toutes (ex. un import coupes + essais) */
  group: (fn: () => void) => void
  /** Remplace tout le projet (chargement, import) */
  load: (p: Project, opts?: { keepHistory?: boolean }) => void
  undo: () => void
  redo: () => void
  markExported: () => void
  setActive: (id: string | null) => void
}

let lastMergeKey = ''
let lastMergeAt = 0

const KEY_T = 'geodep-v2-t'
/** Au-delà, la copie de secours localStorage (quota ~5 Mo) est abandonnée au profit d'IndexedDB seul */
const LS_MAX = 1_500_000
const persist = (get: () => ProjectStore, set: (p: Partial<ProjectStore>) => void) => {
  const project = get().project
  const t = Date.now()
  let json = ''
  try { json = JSON.stringify(project) } catch { set({ save: 'error' }); return }
  let lsOk = false
  try {
    if (json.length <= LS_MAX) { localStorage.setItem(KEY, json); localStorage.setItem(KEY_T, String(t)); lsOk = true }
    else { localStorage.removeItem(KEY); localStorage.setItem(KEY_T, String(t)) }
  } catch { /* quota ou stockage indisponible */ }
  saveCurrent(json, t).then(
    () => { set({ save: 'local' }); autoSnap(project) },
    () => { set({ save: lsOk ? 'local' : 'error' }); if (lsOk) autoSnap(project) },
  )
}
let timer: ReturnType<typeof setTimeout> | undefined

function initial(): Project {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = normalizeProject(JSON.parse(raw))
      if (p) return p
    }
  } catch { /* stockage indisponible : projet vierge */ }
  return blankProject()
}

export const useProject = create<ProjectStore>((set, get) => ({
  project: initial(),
  past: [],
  future: [],
  save: 'idle',
  lastExport: '',
  rev: 0,
  gen: 0,
  exportedRev: 0,
  edit: (fn, opts) => {
    const cur = get().project
    const next = produce(cur, fn)
    if (next === cur) return
    const now = Date.now()
    const merge = !!opts?.merge && opts.merge === lastMergeKey && now - lastMergeAt < 1500
    lastMergeKey = opts?.merge ?? ''
    lastMergeAt = now
    const past = merge ? get().past : [...get().past, cur].slice(-60)
    set({ project: next, past, future: [], rev: get().rev + 1 })
    clearTimeout(timer)
    timer = setTimeout(() => persist(get, set), 300)
  },
  group: (fn) => {
    const before = get().project, past0 = get().past
    try { fn() } finally { if (get().project !== before) set({ past: [...past0, before].slice(-60), future: [] }) }
  },
  load: (p, opts) => {
    if (!opts?.keepHistory) void addSnap(get().project, 'Avant remplacement')
    const rev = get().rev + 1
    set({ project: p, past: opts?.keepHistory ? get().past : [], future: [], rev, exportedRev: opts?.keepHistory ? get().exportedRev : rev, gen: opts?.keepHistory ? get().gen : get().gen + 1 })
    clearTimeout(timer)
    persist(get, set)
  },
  undo: () => {
    const { past, project, future } = get()
    if (!past.length) return
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future].slice(0, 60), rev: get().rev + 1 })
    lastMergeKey = ''
    clearTimeout(timer); timer = setTimeout(() => persist(get, set), 300)
  },
  redo: () => {
    const { past, project, future } = get()
    if (!future.length) return
    set({ project: future[0], past: [...past, project], future: future.slice(1), rev: get().rev + 1 })
    lastMergeKey = ''
    clearTimeout(timer); timer = setTimeout(() => persist(get, set), 300)
  },
  markExported: () => set({ save: 'exported', exportedRev: get().rev, lastExport: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }),
  setActive: (id) => set((s) => ({ project: { ...s.project, activeId: id } })),
}))

/**
 * Au démarrage : le projet de localStorage s'affiche tout de suite ; si IndexedDB en contient une version plus récente
 * (projet volumineux), elle la remplace, sauf si l'utilisateur a déjà commencé à modifier.
 */
export async function restoreFromIndexedDB() {
  try {
    const saved = await loadCurrent()
    if (!saved) return
    const lsT = Number(localStorage.getItem(KEY_T) || 0)
    const hasLs = localStorage.getItem(KEY) !== null
    if ((hasLs && saved.t <= lsT) || useProject.getState().rev > 0) return
    const p = normalizeProject(JSON.parse(saved.json))
    if (p) useProject.setState({ project: p })
  } catch { /* IndexedDB indisponible : on garde le projet de localStorage */ }
}
if (typeof document !== 'undefined') {
  void restoreFromIndexedDB()
  // enregistrer sans attendre quand l'onglet passe en arrière-plan ou se ferme
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer !== undefined) { clearTimeout(timer); timer = undefined; persist(useProject.getState, useProject.setState) }
  })
}

/* ---------- Sélecteurs et actions métier ---------- */
export const activeSondage = (p: Project): Sondage | undefined => p.sondages.find((s) => s.id === p.activeId) ?? p.sondages[0]

export const actions = {
  /** Applique un relevé de nivellement : met à jour X, Y et la cote de tête des sondages existants, et crée ceux qui manquent (en une seule modification) */
  applyNivellement(upd: { id: string; x?: number | null; y?: number | null; zt?: number | null }[], add: { name: string; x?: number | null; y?: number | null; zt?: number | null }[]) {
    useProject.getState().edit((d) => {
      for (const u of upd) { const s = d.sondages.find((q) => q.id === u.id); if (!s) continue; if (u.x != null) s.x = u.x; if (u.y != null) s.y = u.y; if (u.zt != null) s.zt = u.zt }
      for (const a of add) {
        const layer = d.layers[0]
        d.sondages.push({ id: uid('S'), name: a.name, ...(a.x != null ? { x: a.x } : {}), ...(a.y != null ? { y: a.y } : {}), ...(a.zt != null ? { zt: a.zt } : {}), strata: layer ? [{ id: uid('T'), layerId: layer.id, top: 0, base: 1 }] : [], data: {} })
      }
    })
  },
  /** Importe des strates (sondage, toit, mur, lithologie) : remplace la coupe des sondages concernés, crée les couches (lithologies) et, au choix, les sondages absents */
  applyCoupes(rows: { sondage: string; top: number; base: number; litho: string; strat?: string; nappe?: number | null; x?: number; y?: number; zt?: number; outil?: { k: string; d: string; txt?: string }; fig?: string; rgb?: string; nappeDate?: string; sec?: boolean; autres?: { z: number; date?: string }[]; meta?: Record<string, string> }[], opt: { create: boolean; key: (s: string) => string }) {
    /** `figs` : figuré d'origine de chaque lithologie touchée (id → nom du motif), pour les coupes imprimables ; `outils` : sondages dont l'outil est repris */
    const res = { sondages: 0, strates: 0, couches: 0, crees: 0, outils: 0, nappes: 0, eaux: 0, figs: {} as Record<string, string> }
    // couleur d'origine d'une nouvelle lithologie, sauf trop sombre (noir / brun foncé : c'est la couleur du trait du motif, illisible en fond)
    const clair = (h?: string) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h ?? ''); if (!m) return undefined; const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16)); return 0.2126 * r + 0.7152 * g + 0.0722 * b >= 90 ? h!.toLowerCase() : undefined }
    useProject.getState().edit((d) => {
      const cols = ['#c9b48a', '#d8c9a3', '#9fb7a0', '#b9a58b', '#a3b5c9', '#cdbf7f', '#b8c4a3', '#c2a0a0', '#a0b8c2']
      const lk = (s: string) => s.trim().toLowerCase()
      const layerOf = (name: string, rgb?: string) => {
        let l = d.layers.find((x) => lk(x.name) === lk(name))
        if (!l) { l = { id: uid('L'), name, color: clair(rgb) ?? cols[d.layers.length % cols.length], prof: d.profiles[0].id }; d.layers.push(l); res.couches++ }
        return l.id
      }
      const groups = new Map<string, typeof rows>()
      for (const r of rows) { const k = opt.key(r.sondage); groups.set(k, [...(groups.get(k) ?? []), r]) }
      for (const [k, rs] of groups) {
        let s = d.sondages.find((q) => opt.key(q.name) === k)
        if (!s) { if (!opt.create) continue; s = { id: uid('S'), name: rs[0].sondage, strata: [], data: {} }; d.sondages.push(s); res.crees++ }
        if (rs[0].x != null) s.x = rs[0].x
        if (rs[0].y != null) s.y = rs[0].y
        if (rs[0].zt != null) s.zt = rs[0].zt
        s.strata = rs.sort((a, b) => a.top - b.top).map((r) => { const layerId = layerOf(r.litho, r.rgb); if (r.fig) res.figs[layerId] = r.fig; return { id: uid('T'), layerId, top: r.top, base: r.base, ...(r.strat?.trim() ? { strat: r.strat.trim() } : {}) } })
        const mt = rs.find((r) => r.meta)?.meta // en-tête des coupes imprimables : champs vides seulement
        if (mt) for (const [k, v] of Object.entries(mt)) if (v && !s.meta?.[k]) s.meta = { ...(s.meta ?? {}), [k]: v }
        const o = rs.find((r) => r.outil)?.outil
        if (o) { if (o.k) s.outil = { k: o.k, d: o.d }; else if (o.txt) s.meta = { ...(s.meta ?? {}), outil: o.txt, ...(o.d ? { diam: o.d } : {}) }; res.outils++ }
        const rn = rs.find((r) => r.nappe != null), n = rn?.nappe
        if (n != null) { s.nappe = n; if (rn!.nappeDate) s.nappeDate = rn!.nappeDate; res.nappes++ }
        else if (rs.some((r) => r.sec)) { delete s.nappe; delete s.nappeDate } // le fichier indique l'absence d'eau
        // autres niveaux d'eau du fichier → « Niveaux d'eau mesurés » de l'équipement (remplacent ceux déjà saisis ; tubage et remplissages conservés)
        const au = rs.find((r) => r.autres)?.autres
        if (au) {
          if (au.length) { s.equip = s.equip ?? blankEquip(); s.equip.eau = au.map((e) => ({ z: e.z, ...(e.date ? { date: e.date } : {}) })); res.eaux += au.length }
          else if (s.equip) { s.equip.eau = []; if (!s.equip.tubes.length && !s.equip.fills.length) delete s.equip }
        }
        res.sondages++; res.strates += rs.length
      }
    })
    return res
  },
  /** Réordonne les sondages : `id` prend la place de `toId` (glisser-déposer) ou se décale de `delta` rangs */
  moveSondage(id: string, to: string | number) {
    useProject.getState().edit((d) => {
      const i = d.sondages.findIndex((s) => s.id === id); if (i < 0) return
      const j = typeof to === 'number' ? Math.max(0, Math.min(d.sondages.length - 1, i + to)) : d.sondages.findIndex((s) => s.id === to)
      if (j < 0 || j === i) return
      const [s] = d.sondages.splice(i, 1); d.sondages.splice(j, 0, s)
    })
  },
  addSondage(name?: string, grp?: string) {
    const id = uid('S')
    useProject.getState().edit((d) => {
      const n = d.sondages.length + 1
      const layer = d.layers[0]
      d.sondages.push({ id, name: name || `SP${String(n).padStart(2, '0')}`, grp, strata: layer ? [{ id: uid('T'), layerId: layer.id, top: 0, base: 5 }] : [], data: {} })
      d.activeId = id
    })
    return id
  },
  duplicateSondage(id: string) {
    const nid = uid('S')
    useProject.getState().edit((d) => {
      const i = d.sondages.findIndex((s) => s.id === id)
      if (i < 0) return
      const src = d.sondages[i]
      d.sondages.splice(i + 1, 0, { ...JSON.parse(JSON.stringify({ ...src, data: {} })), id: nid, name: src.name + '-bis', strata: src.strata.map((t) => ({ ...t, id: uid('T') })), data: {} })
      d.activeId = nid
    })
    return nid
  },
  deleteSondages(ids: string[]) {
    useProject.getState().edit((d) => {
      d.sondages = d.sondages.filter((s) => !ids.includes(s.id))
      if (!d.sondages.some((s) => s.id === d.activeId)) d.activeId = d.sondages[0]?.id ?? null
    })
  },
  updateSondage(id: string, patch: Partial<Omit<Sondage, 'id' | 'strata' | 'data'>>, merge?: string) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === id)
      if (!s) return
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === null || v === '' || (typeof v === 'number' && !isFinite(v))) delete (s as any)[k]
        else (s as any)[k] = v
      }
    }, { merge })
  },
  /** Recopie des renseignements d'en-tête (machine, outil, diamètre…) d'un sondage vers d'autres ; retourne le nombre de sondages modifiés */
  copyMeta(fromId: string, keys: string[], toIds?: string[]) {
    let n = 0
    useProject.getState().edit((d) => {
      const src = d.sondages.find((x) => x.id === fromId)
      if (!src) return
      for (const s of d.sondages) {
        if (s.id === fromId || (toIds && !toIds.includes(s.id))) continue
        for (const k of keys) {
          if (k === 'outilk') { if (src.outil) s.outil = { ...src.outil }; else delete s.outil; continue }
          const m = (s.meta ??= {})
          const v = src.meta?.[k]
          if (v) m[k] = v; else delete m[k]
        }
        if (s.meta && !Object.keys(s.meta).length) delete s.meta
        n++
      }
    })
    return n
  },
  /** Latitude / longitude déduites de X, Y (repère géoréférencé du projet) */
  gpsFromXY(ids: string[]) {
    let n = 0
    useProject.getState().edit((d) => {
      for (const s of d.sondages) {
        if (!ids.includes(s.id) || !ok(s.x) || !ok(s.y)) continue
        const ll = toLonLat(d.crs, s.x, s.y)
        if (!ll) continue
        s.lon = +ll[0].toFixed(7); s.lat = +ll[1].toFixed(7); n++
      }
    })
    return n
  },
  setMeta(id: string, key: string, value: string) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === id)
      if (!s) return
      const m = (s.meta ??= {})
      if (value.trim()) m[key] = value
      else delete m[key]
      if (!Object.keys(m).length) delete s.meta
    }, { merge: `meta-${id}-${key}` })
  },
  renameGroup(from: string, to: string) {
    useProject.getState().edit((d) => {
      d.sondages.forEach((s) => { if (s.grp === from) s.grp = to.trim() || undefined })
      if (d.gprof[from]) { d.gprof[to] = d.gprof[from]; delete d.gprof[from] }
      if (d.gniv[from] !== undefined) { d.gniv[to] = d.gniv[from]; delete d.gniv[from] }
    })
  },
  /* ----- strates ----- */
  addStratum(sdId: string, layerId?: string) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      if (!s) return
      const last = s.strata.reduce((m, t) => Math.max(m, t.base), 0)
      s.strata.push({ id: uid('T'), layerId: layerId ?? d.layers[0]?.id ?? '', top: last, base: last + 2 })
    })
  },
  updateStratum(sdId: string, tId: string, patch: { layerId?: string; top?: number; base?: number; strat?: string }, linked = true) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      const t = s?.strata.find((x) => x.id === tId)
      if (!s || !t) return
      if (patch.layerId) t.layerId = patch.layerId
      if (patch.strat !== undefined) t.strat = patch.strat.trim() || undefined
      const E = 1e-6
      if (patch.top !== undefined && ok(patch.top)) {
        const old = t.top
        t.top = patch.top
        if (linked) s.strata.forEach((o) => { if (o !== t && Math.abs(o.base - old) < E) o.base = patch.top! })
      }
      if (patch.base !== undefined && ok(patch.base)) {
        const old = t.base
        t.base = patch.base
        if (linked) s.strata.forEach((o) => { if (o !== t && Math.abs(o.top - old) < E) o.top = patch.base! })
      }
    }, { merge: `strat-${tId}` })
  },
  deleteStratum(sdId: string, tId: string) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      if (s) s.strata = s.strata.filter((t) => t.id !== tId)
    })
  },
  /** Déplace la limite entre la strate i et la suivante (tri par toit) */
  moveBoundary(sdId: string, upperId: string, lowerId: string | null, z: number) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      const up = s?.strata.find((t) => t.id === upperId)
      if (!s || !up) return
      const lo = lowerId ? s.strata.find((t) => t.id === lowerId) : undefined
      const min = up.top + MIN_THICK
      const max = lo ? lo.base - MIN_THICK : Infinity
      const v = Math.max(min, Math.min(max, z))
      up.base = v
      if (lo) lo.top = v
    }, { merge: `bound-${upperId}` })
  },
  /** Déplace plusieurs limites d'un coup (liaison multi-sondages) : une seule entrée d'historique */
  moveBoundaries(items: { sdId: string; upperId: string; lowerId: string | null; z: number }[], key: string) {
    useProject.getState().edit((d) => {
      for (const it of items) {
        const s = d.sondages.find((x) => x.id === it.sdId)
        const up = s?.strata.find((t) => t.id === it.upperId)
        if (!s || !up) continue
        const lo = it.lowerId ? s.strata.find((t) => t.id === it.lowerId) : undefined
        const v = Math.max(up.top + MIN_THICK, Math.min(lo ? lo.base - MIN_THICK : Infinity, it.z))
        up.base = v
        if (lo) lo.top = v
      }
    }, { merge: key })
  },
  /** Déplace une strate : les limites (toit/base) restent à leur rang, la lithologie change de tranche */
  moveStratum(sdId: string, tId: string, to: number) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      if (!s) return
      const ls = [...s.strata].sort((a, b) => a.top - b.top)
      const from = ls.findIndex((t) => t.id === tId)
      to = Math.max(0, Math.min(ls.length - 1, to))
      if (from < 0 || from === to) return
      const slots = ls.map((t) => [t.top, t.base])
      const [t] = ls.splice(from, 1)
      ls.splice(to, 0, t)
      ls.forEach((x, i) => { x.top = slots[i][0]; x.base = slots[i][1] })
      s.strata = ls
    })
  },
  splitStratum(sdId: string, tId: string, z: number) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      const t = s?.strata.find((x) => x.id === tId)
      if (!s || !t || z <= t.top + MIN_THICK || z >= t.base - MIN_THICK) return
      const base = t.base
      t.base = z
      s.strata.push({ id: uid('T'), layerId: t.layerId, top: z, base, ...(t.strat ? { strat: t.strat } : {}) })
      s.strata.sort((a, b) => a.top - b.top)
    })
  },
  mergeWithNext(sdId: string, tId: string) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      if (!s) return
      const st = [...s.strata].sort((a, b) => a.top - b.top)
      const i = st.findIndex((t) => t.id === tId)
      if (i < 0 || i >= st.length - 1) return
      const keep = s.strata.find((t) => t.id === st[i].id)!
      keep.base = st[i + 1].base
      s.strata = s.strata.filter((t) => t.id !== st[i + 1].id)
    })
  },
  /** Recolle les strates : la toit de chaque strate rejoint la base de la précédente (supprime chevauchements et vides) */
  fixStrata(sdIds?: string[]) {
    let n = 0
    useProject.getState().edit((d) => {
      d.sondages.forEach((s) => {
        if (sdIds && !sdIds.includes(s.id)) return
        const st = [...s.strata].sort((a, b) => a.top - b.top)
        for (let i = 1; i < st.length; i++) {
          if (Math.abs(st[i].top - st[i - 1].base) > 0.01 && st[i - 1].base > st[i - 1].top) {
            const t = s.strata.find((q) => q.id === st[i].id)!
            if (st[i - 1].base < t.base) { t.top = st[i - 1].base; n++ }
          }
        }
      })
    })
    return n
  },
  copyStrataToAll(sdId: string) {
    useProject.getState().edit((d) => {
      const src = d.sondages.find((x) => x.id === sdId)
      if (!src) return
      d.sondages.forEach((s) => { if (s !== src) s.strata = src.strata.map((t) => ({ ...t, id: uid('T') })) })
    })
  },
  /* ----- couches ----- */
  /** Recopie la lithologie dans la stratigraphie (`toStrat`) ou la stratigraphie dans la lithologie (couche du profil créée au besoin) pour les strates d'un sondage (`null` : tous les sondages du projet) en une fois. Retourne le nombre de strates modifiées. */
  transferStrat(sdId: string | null, dir: 'toStrat' | 'toLitho') {
    let n = 0
    useProject.getState().edit((d) => {
      const cols = ['#c9b48a', '#d8c9a3', '#9fb7a0', '#b9a58b', '#a3b5c9', '#cdbf7f', '#b8c4a3']
      const lk = (v: string) => v.trim().toLowerCase()
      for (const t of d.sondages.filter((x) => sdId === null || x.id === sdId).flatMap((x) => x.strata)) {
        if (dir === 'toStrat') { const ly = d.layers.find((l) => l.id === t.layerId), nm = ly?.form?.trim() || ly?.name; if (nm && t.strat !== nm) { t.strat = nm; n++ } }
        else if (t.strat?.trim()) {
          let l = d.layers.find((x) => lk(x.name) === lk(t.strat!))
          if (!l) { l = { id: uid('L'), name: t.strat.trim(), color: cols[d.layers.length % cols.length], prof: d.profiles[0].id }; d.layers.push(l) }
          if (t.layerId !== l.id) { t.layerId = l.id; n++ }
        }
      }
    })
    return n
  },
  /** Couches d'un profil : recopie le nom de la formation dans la lithologie (`toLitho`), la lithologie dans le nom (`toName`, couches dont la lithologie est saisie) ou échange les deux (`swap`, idem). Retourne le nombre de couches modifiées et celles laissées telles quelles faute de lithologie. */
  transferLayers(prof: string, mode: 'toLitho' | 'toName' | 'swap') {
    let n = 0, vides = 0
    useProject.getState().edit((d) => {
      for (const l of d.layers.filter((x) => x.prof === prof)) {
        const lit = l.litho?.trim()
        if (mode === 'toLitho') { if (lit !== l.name) { l.litho = l.name; n++ } continue }
        if (!lit) { vides++; continue } // le nom de la formation ne peut pas rester vide
        if (mode === 'toName') { if (l.name !== lit) { l.name = lit; n++ } }
        else if (l.name !== lit) { const nm = l.name; l.name = lit; l.litho = nm; n++ }
      }
    })
    return { n, vides }
  },
  /** Informations d'une formation : couleur unique, description, commentaires, α imposé (vide = efface) */
  updateFormation(name: string, patch: { desc?: string; com?: string; alpha?: number; color?: string }) {
    useProject.getState().edit((d) => {
      const k = name.trim().toLowerCase(), fs = (d.formations ??= [])
      let f = fs.find((x) => x.name.trim().toLowerCase() === k)
      if (!f) { f = { name: name.trim() }; fs.push(f) }
      for (const [key, v] of Object.entries(patch)) { if (v === undefined || v === '' || (typeof v === 'number' && !isFinite(v))) delete (f as any)[key]; else (f as any)[key] = v }
    }, { merge: `form-${name}` })
  },
  addLayer(prof?: string) {
    const id = uid('L')
    useProject.getState().edit((d) => {
      const cols = ['#c9b48a', '#d8c9a3', '#9fb7a0', '#b9a58b', '#a3b5c9', '#cdbf7f', '#b8c4a3']
      d.layers.push({ id, name: `Couche ${d.layers.length + 1}`, color: cols[d.layers.length % cols.length], prof: prof ?? d.profiles[0].id })
    })
    return id
  },
  updateLayer(id: string, patch: Partial<Layer>) {
    useProject.getState().edit((d) => {
      const l = d.layers.find((x) => x.id === id)
      if (!l) return
      for (const [k, v] of Object.entries(patch)) {
        if ((v === undefined || v === null || v === '' || (typeof v === 'number' && !isFinite(v))) && (k === 'gam' || k === 'k0' || k === 'top' || k === 'base' || k === 'form' || k === 'litho')) delete (l as any)[k]
        else (l as any)[k] = v
      }
    }, { merge: `layer-${id}` })
  },
  /** Déplace une couche dans son profil : les limites (toit/base) restent à leur rang, les lithologies changent de tranche */
  moveLayer(id: string, to: number) {
    useProject.getState().edit((d) => {
      const l = d.layers.find((x) => x.id === id)
      if (!l) return
      const ls = profileLayers(d, l.prof ?? d.profiles[0].id)
      const from = ls.indexOf(l)
      to = Math.max(0, Math.min(ls.length - 1, to))
      if (from < 0 || from === to) return
      const slots = ls.map((x) => ({ top: x.top, base: x.base }))
      const arr = ls.slice()
      arr.splice(from, 1)
      arr.splice(to, 0, l)
      arr.forEach((x, i) => {
        if (slots[i].top === undefined) delete x.top; else x.top = slots[i].top
        if (slots[i].base === undefined) delete x.base; else x.base = slots[i].base
      })
      const at = d.layers.findIndex((x) => ls.includes(x))
      const rest = d.layers.filter((x) => !ls.includes(x))
      rest.splice(at, 0, ...arr)
      d.layers = rest
    })
  },
  deleteLayer(id: string) {
    useProject.getState().edit((d) => {
      d.layers = d.layers.filter((l) => l.id !== id)
      d.sondages.forEach((s) => { s.strata = s.strata.filter((t) => t.layerId !== id) })
    })
  },
  setPar(patch: Partial<Project['par']>) {
    useProject.getState().edit((d) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === null || (typeof v === 'number' && !isFinite(v))) delete (d.par as any)[k]
        else (d.par as any)[k] = v
      }
    }, { merge: 'par' })
  },
  setRefPlan(prevus: string, annules: string) { useProject.getState().edit((d) => { if (prevus.trim() || annules.trim()) d.refPlan = { prevus, annules }; else delete d.refPlan }) },
  setAdresse(a: string, geo?: Project['adresseGeo']) { useProject.getState().edit((d) => { if (a.trim()) d.adresse = a.trim(); else delete d.adresse; if (geo && a.trim()) d.adresseGeo = geo; else delete d.adresseGeo }) },
  /** Place les sondages sans coordonnées autour de l'adresse géocodée du projet (annulable) */
  placerAutourAdresse(): Placement {
    const g = useProject.getState().project.adresseGeo
    let r: Placement = { n: 0, erreur: 'Aucune adresse géocodée.' }
    if (g) useProject.getState().edit((d) => { r = placerAutour(d as Project, g.lon, g.lat) })
    return r
  },
  setDossier(v: string) { useProject.getState().edit((d) => { if (v.trim()) d.dossier = v.trim(); else delete d.dossier }, { merge: 'dossier' }) },
  setName(name: string) { useProject.getState().edit((d) => { d.name = name }, { merge: 'name' }) },
  /** Change le repère ; `convert` recalcule les coordonnées des sondages (repères géoréférencés seulement) */
  setCrs(crs: string, convert: boolean) {
    useProject.getState().edit((d) => {
      if (convert) d.sondages.forEach((s) => { if (ok(s.x) && ok(s.y)) { const c = convertCrs(d.crs, crs, s.x as number, s.y as number); if (c) { const dec = crs === 'wgs84' ? 7 : 2; s.x = +c[0].toFixed(dec); s.y = +c[1].toFixed(dec) } } })
      if (convert && d.planImg) for (const q of [d.planImg.a, d.planImg.b, ...(d.planImg.pts ?? [])]) { const c = convertCrs(d.crs, crs, q.x, q.y); if (c) { const dec = crs === 'wgs84' ? 7 : 2; q.x = +c[0].toFixed(dec); q.y = +c[1].toFixed(dec) } } // le calage du plan de masse suit le repère
      d.crs = crs
    })
  },
  /** Convertit la position GPS lue (lat/lon) en X, Y du repère ; `crs` change d'abord le repère du projet. Renvoie le nombre de sondages positionnés. */
  applyGps(crs?: string, force = false): number {
    let n = 0
    useProject.getState().edit((d) => {
      if (crs && crs !== d.crs) {
        d.sondages.forEach((s) => { if (ok(s.x) && ok(s.y)) { const c = convertCrs(d.crs, crs, s.x as number, s.y as number); if (c) { const dec = crs === 'wgs84' ? 7 : 2; s.x = +c[0].toFixed(dec); s.y = +c[1].toFixed(dec) } } })
        d.crs = crs
      }
      if (!isGeoref(d.crs)) return
      const dec = d.crs === 'wgs84' ? 7 : 2
      d.sondages.forEach((s) => {
        if (!ok(s.lat) || !ok(s.lon) || (!force && (ok(s.x) || ok(s.y)))) return
        const c = fromLonLat(d.crs, s.lon as number, s.lat as number)
        if (c) { s.x = +c[0].toFixed(dec); s.y = +c[1].toFixed(dec); n++ }
      })
    })
    return n
  },
  setPlanImg(img: Project['planImg']) { useProject.getState().edit((d) => { if (img) d.planImg = img; else delete d.planImg }) },
  setNgf(v: boolean) { useProject.getState().edit((d) => { d.ngf = v }) },
  /* ----- mesures ----- */
  addRow(sdId: string, test: string, row?: Partial<Row>) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      if (!s) return
      const rows = (s.data[test] ||= [])
      const z = row?.z ?? (rows.length ? rows[rows.length - 1].z + 1 : 1)
      const r: Row = { z } as Row
      TEST[test].cols.forEach((c) => { r[c.k] = (row?.[c.k] as number | null) ?? null })
      rows.push(r)
      rows.sort((a, b) => a.z - b.z)
    })
  },
  updateRow(sdId: string, test: string, index: number, key: string, value: number | null) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      const r = s?.data[test]?.[index]
      if (r) {
        (r as any)[key] = value
        if (test === 'pressio') { // une saisie reprend la main sur la valeur nette importée correspondante
          if (key === 'Pl' || key === 'p0') delete (r as any).Pls
          if (key === 'Pf' || key === 'p0') delete (r as any).Pfs
        }
      }
    }, { merge: `row-${sdId}-${test}-${index}-${key}` })
  },
  sortRows(sdId: string, test: string) {
    useProject.getState().edit((d) => { d.sondages.find((x) => x.id === sdId)?.data[test]?.sort((a, b) => a.z - b.z) })
  },
  deleteRows(sdId: string, test: string, indices: number[]) {
    useProject.getState().edit((d) => {
      const s = d.sondages.find((x) => x.id === sdId)
      if (!s?.data[test]) return
      const set = new Set(indices)
      s.data[test] = s.data[test].filter((_, i) => !set.has(i))
      if (!s.data[test].length) delete s.data[test]
    })
  },
  /** Ajoute (ou remplace) des mesures dans plusieurs sondages ; crée les sondages inconnus si demandé */
  importRows(items: { sondage: string; test: string; row: Record<string, number | null> }[], opts: { replace: boolean; create: boolean }) {
    let created = 0, added = 0
    useProject.getState().edit((d) => {
      const cleared = new Set<string>()
      for (const it of items) {
        let s = d.sondages.find((x) => nameKey(x.name) === nameKey(it.sondage)) // SP01, sp 1 et SP1 désignent le même sondage
        if (!s) {
          if (!opts.create) continue
          s = { id: uid('S'), name: it.sondage.trim(), strata: [], data: {} } as Sondage
          d.sondages.push(s)
          created++
        }
        const ck = s.id + '|' + it.test
        if (opts.replace && !cleared.has(ck)) { s.data[it.test] = []; cleared.add(ck) }
        const rows = (s.data[it.test] ||= [])
        rows.push(it.row as Row)
        added++
      }
      d.sondages.forEach((s) => Object.values(s.data).forEach((rows) => rows.sort((a, b) => a.z - b.z)))
      if (!d.activeId && d.sondages.length) d.activeId = d.sondages[0].id
    })
    return { created, added }
  },
}
