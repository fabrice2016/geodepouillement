import { CATALOG, DATA_KEYS, paramsOf, pv } from './catalog'
import { ok } from './geocore'
import type { Ctx, Param, Project, Row, Sondage, Stats, Stratum } from './types'

const E = 1e-9

/** Lignes d'un essai situées dans la strate [top ; base[ ; la dernière strate reçoit aussi les mesures situées sous sa base (échantillon à 1,0 m sous une strate qui s'arrête à 0,9 m) */
export function stratumRows(rows: Row[], st: Stratum, all: Stratum[]): Row[] {
  const incl = !all.some((o) => o !== st && o.top >= st.base - E)
  return rows.filter((r) => ok(r.z) && r.z >= st.top - E && (incl ? true : r.z < st.base - E))
}

export function stats(a: number[]): Stats | null {
  const n = a.length
  if (!n) return null
  let s = 0, mn = Infinity, mx = -Infinity
  for (const v of a) { s += v; if (v < mn) mn = v; if (v > mx) mx = v }
  const mean = s / n
  let ss = 0
  for (const v of a) ss += (v - mean) * (v - mean)
  const pos = a.every((v) => v > 0)
  return {
    n, mean, min: mn, max: mx,
    std: n > 1 ? Math.sqrt(ss / (n - 1)) : null,
    harm: pos ? n / a.reduce((p, v) => p + 1 / v, 0) : null,
    geo: pos ? Math.exp(a.reduce((p, v) => p + Math.log(v), 0) / n) : null,
  }
}

export interface ParamStat { id: string; P: Param; s: Stats }
export interface TestGroup { key: string; label: string; nRows: number; params: ParamStat[] }

export function groupsFromRows(rowsByTest: Record<string, Row[]>, ctxFor: (r: Row) => Ctx): TestGroup[] {
  const groups: TestGroup[] = []
  for (const t of CATALOG) {
    const rows = rowsByTest[t.key]
    if (!rows || !rows.length) continue
    const params: ParamStat[] = []
    for (const P of paramsOf(t.key)) {
      const s = stats(rows.map((r) => pv(t.key, P, r, ctxFor(r))).filter(ok) as number[])
      if (s) params.push({ id: P.id, P, s })
    }
    if (params.length) groups.push({ key: t.key, label: t.label, nRows: rows.length, params })
  }
  return groups
}

/** Corrélations croisées globales : [essai A, param A, essai B, param B, libellé] */
export const CROSS: [string, string, string, string, string][] = [
  ['pressio', 'EM', 'cpt', 'qc', 'EM / qc'], ['pressio', 'EM', 'pdg', 'qdu', 'EM / qd'], ['cpt', 'qc', 'pdg', 'qdu', 'qc / qd'],
  ['cpt', 'qc', 'pressio', 'Pls', 'qc / Pl*'], ['pressio', 'EM', 'spt', 'N', 'EM / N_SPT'], ['cpt', 'qc', 'spt', 'N', 'qc / N_SPT'],
]
export interface CrossRes { label: string; v: number; n1: number; n2: number }
export function crossOf(groups: TestGroup[]): CrossRes[] {
  const means: Record<string, Stats> = {}
  groups.forEach((g) => g.params.forEach((p) => (means[`${g.key}.${p.id}`] = p.s)))
  const out: CrossRes[] = []
  CROSS.forEach(([ta, pa, tb, pb, label]) => {
    const a = means[`${ta}.${pa}`], b = means[`${tb}.${pb}`]
    if (a && b && b.mean) out.push({ label, v: a.mean / b.mean, n1: a.n, n2: b.n })
  })
  return out
}

export interface StratumSummary { top: number; base: number; thick: number; groups: TestGroup[]; cross: CrossRes[] }
export function summarizeStratum(proj: Project, sd: Sondage, st: Stratum): StratumSummary {
  const by: Record<string, Row[]> = {}
  for (const k of DATA_KEYS) by[k] = stratumRows(sd.data[k] || [], st, sd.strata)
  const groups = groupsFromRows(by, () => ({ proj, sd }))
  return { top: st.top, base: st.base, thick: st.base - st.top, groups, cross: crossOf(groups) }
}

/** Nombre de mesures du sondage situées hors de toute strate, par essai */
export function outside(sd: Sondage): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k of DATA_KEYS) {
    const n = (sd.data[k] || []).filter((r) => !sd.strata.some((st) => r.z >= st.top - E && (r.z <= st.base + E || stratumRows([r], st, sd.strata).length > 0))).length
    if (n) out[k] = n
  }
  return out
}

/** clsPv : classe GTR la plus fréquente inscrite sur les PV de laboratoire des granulométries de la couche (« G1 », « VC2G1 ins »…), sinon null */
export interface LayerSummary { name: string; /** couches regroupées (synthèse par formation : les lithologies de la formation) */ couches: string[]; color: string; sondages: string[]; thick: number; groups: TestGroup[]; cross: CrossRes[]; clsPv: string | null; clsPvs: string[]; vbsPv: number | null }
/** Synthèse globale : toutes les strates de même nom de couche (ou, `by: 'formation'`, de même formation, à défaut le nom de la couche), sur la liste de sondages donnée */
/** classes distinctes lues sur les PV : les sensibles à l'eau d'abord (hypothèse défavorable), puis les plus fréquentes */
const distinct = (a: string[]) => { const c = new Map<string, number>(); a.forEach((x) => c.set(x, (c.get(x) ?? 0) + 1)); return [...c.entries()].sort((x, y) => Number(/\sins$/.test(x[0])) - Number(/\sins$/.test(y[0])) || y[1] - x[1]).map((x) => x[0]) }
export function globalSummary(proj: Project, list: Sondage[], opt?: { by?: 'couche' | 'formation' }): LayerSummary[] {
  const map = new Map<string, { name: string; couches: string[]; color: string; sondages: Set<string>; thick: number; rows: Record<string, Row[]>; owner: Map<Row, Sondage>; pv: string[]; vbs: number[] }>()
  const essais = ((proj as { depouillement?: { essais?: { sd?: string; z: number; key: string; par?: Record<string, unknown> }[] } }).depouillement?.essais) ?? []
  for (const sd of list)
    for (const st of sd.strata) {
      const lay = proj.layers.find((l) => l.id === st.layerId)
      if (!lay) continue
      const nm = opt?.by === 'formation' ? (lay.form?.trim() || lay.name) : lay.name
      const key = nm.trim().toLowerCase()
      let g = map.get(key)
      if (!g) {
        g = { name: nm, couches: [], color: lay.color, sondages: new Set(), thick: 0, rows: {}, owner: new Map(), pv: [], vbs: [] }
        DATA_KEYS.forEach((k) => (g!.rows[k] = []))
        map.set(key, g)
      }
      g.sondages.add(sd.name)
      if (!g.couches.includes(lay.name)) g.couches.push(lay.name)
      for (const e of stratumRows(essais.filter((x) => x.key === 'granulo' && x.sd === sd.id) as unknown as Row[], st, sd.strata) as unknown as typeof essais) { const c = e.par?.clsPv, v = e.par?.vbs; if (typeof c === 'string' && c.trim()) g.pv.push(c.trim()); if (typeof v === 'number' && Number.isFinite(v)) g.vbs.push(v) } // même rattachement que les autres essais (base de la dernière strate incluse)
      g.thick += Math.max(0, st.base - st.top)
      for (const k of DATA_KEYS)
        for (const r of stratumRows(sd.data[k] || [], st, sd.strata)) { g.rows[k].push(r); g.owner.set(r, sd) }
    }
  const res: LayerSummary[] = []
  for (const g of map.values()) {
    const groups = groupsFromRows(g.rows, (r) => ({ proj, sd: g.owner.get(r)! }))
    res.push({ name: g.name, couches: g.couches, color: g.color, sondages: [...g.sondages], thick: g.thick, groups, cross: crossOf(groups), clsPv: distinct(g.pv)[0] ?? null, clsPvs: distinct(g.pv), vbsPv: g.vbs.length ? g.vbs.reduce((s, v) => s + v, 0) / g.vbs.length : null })
  }
  return res
}

/** Projet vu par formation, pour les graphiques : chaque couche prend le nom de sa formation (à défaut le sien) et la couleur
 * de la première couche de cette formation ; poids volumiques et autres paramètres restent ceux de chaque couche */
export function formationView(p: Project): Project {
  const col = new Map<string, string>()
  const layers = p.layers.map((l) => { const nm = l.form?.trim() || l.name, k = nm.toLowerCase(); if (!col.has(k)) col.set(k, l.color); return { ...l, name: nm, color: col.get(k)! } })
  return { ...p, layers }
}

/** Groupes (ouvrages / zones) */
export const groupsOf = (p: Project) =>
  [...new Set([...p.sondages.map((s) => s.grp), ...(p.emprises ?? []).map((e) => e.grp)].filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
export const GROUP_COLORS = ['#2563eb', '#d97706', '#059669', '#9333ea', '#dc2626', '#0891b2', '#65a30d', '#db2777']
export const groupColor = (p: Project, g?: string) => {
  const i = g ? groupsOf(p).indexOf(g) : -1
  return i < 0 ? '#64748b' : GROUP_COLORS[i % 8]
}

/** Profondeur maximale d'un sondage (strates et mesures) */
export function depthMax(sd: Sondage): number {
  let m = 0
  sd.strata.forEach((s) => { if (ok(s.base)) m = Math.max(m, s.base) })
  for (const k of DATA_KEYS) (sd.data[k] || []).forEach((r) => { if (ok(r.z)) m = Math.max(m, r.z) })
  return m
}

export const countRows = (sd: Sondage) => DATA_KEYS.reduce((n, k) => n + (sd.data[k]?.length || 0), 0)
