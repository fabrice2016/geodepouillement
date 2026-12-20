import { CATALOG_DATA, SMART_RAW } from './catalog.data'
import { xaOfRow } from './agress'
import { n60, ok, p0Auto, par, qt, stress } from './geocore'
import type { Ctx, Param, Row, TestSpec } from './types'

type Fn = (r: Row, c: Ctx) => number | null

const sigAt = (r: Row, c: Ctx, k: 'sv' | 'u' | 'eff') => {
  if (!ok(r.z)) return null
  const t = stress(c.proj, c.sd, r.z)
  return t ? t[k] : null
}

/** p0 (MPa) : saisi, sinon calculé K0·σ'v0 + u0 si l'option est active, sinon 0 (valeur déjà nette) */
const p0Of = (r: Row, c: Ctx) => {
  if (ok(r.p0) && r.p0 > 0) return r.p0
  if (c.proj.par.p0auto && ok(r.z)) {
    const v = p0Auto(c.proj, c.sd, r.z)
    if (ok(v)) return v
  }
  return 0
}
const parA = (r: Row, c: Ctx) => (ok(r.a) && r.a >= 0 && r.a <= 1 ? r.a : par(c.proj, 'a'))
const qtOf = (r: Row, c: Ctx) => (ok(r.qc) ? (ok(r.u2) ? r.qc + (r.u2 / 1000) * (1 - parA(r, c)) : r.qc) : null)
/** Pl* et Pf* : valeur importée telle quelle (bilan du pressiomètre déjà dépouillé : clés Pls / Pfs de la ligne), sinon Pl − p0 / Pf − p0 */
const plStar = (r: Row, c: Ctx) => {
  if (ok(r.Pls) && r.Pls > 0) return r.Pls
  const v = ok(r.Pl) ? r.Pl - p0Of(r, c) : null
  return v !== null && v > 0 ? v : null
}
const pfStar = (r: Row, c: Ctx) => {
  if (ok(r.Pfs) && r.Pfs > 0) return r.Pfs
  const v = ok(r.Pf) ? r.Pf - p0Of(r, c) : null
  return v !== null && v > 0 ? v : null
}
const ipOf = (r: Row) => (ok(r.IP) ? r.IP : ok(r.wL) && ok(r.wP) ? r.wL - r.wP : null)
const sptN60 = (r: Row, c: Ctx) =>
  n60(r.N, ok(r.ER) && r.ER > 0 ? r.ER : par(c.proj, 'er'), ok(r.fc) && r.fc > 0 ? r.fc : 1)

const wNear = (c: Ctx, z: number) => {
  let b: number | null = null
  let bd = 0.5 + 1e-9
  ;(c.sd.data.w || []).forEach((x) => {
    if (ok(x.w) && ok(x.z) && Math.abs(x.z - z) < bd) {
      bd = Math.abs(x.z - z)
      b = x.w
    }
  })
  return b
}

/** 1 = pic de VIA avec chute de CR par rapport aux mesures voisines (±0,5 m).
 *  Calculé une fois par tableau de mesures (fenêtre glissante sur les profondeurs triées), puis mis en cache.
 *  La médiane des voisins (sans la mesure elle-même) se lit dans deux listes triées tenues à jour à chaque glissement de fenêtre :
 *  O(n log w) au lieu d'un tri complet par mesure (1,4 s → quelques dizaines de ms pour 90 000 mesures). */
const anomCache = new WeakMap<Row[], Map<Row, number | null>>()
const lowerBound = (a: number[], v: number) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] < v) l = m + 1; else h = m } return l }
const sortedInsert = (a: number[], v: number) => { a.splice(lowerBound(a, v), 0, v) }
const sortedRemove = (a: number[], v: number) => { a.splice(lowerBound(a, v), 1) }
/** Médiane de la liste triée `a` privée d'un exemplaire de `v` (présent dans `a`) */
const medianWithout = (a: number[], v: number) => {
  const p = lowerBound(a, v), n = a.length - 1, g = (k: number) => (k < p ? a[k] : a[k + 1]), m = n >> 1
  return n % 2 ? g(m) : (g(m - 1) + g(m)) / 2
}
const anomOf = (rows: Row[]) => {
  let m = anomCache.get(rows)
  if (m) return m
  m = new Map()
  const L = rows.filter((x) => ok(x.z) && ok(x.VIA) && ok(x.CR)).sort((a, b) => a.z - b.z)
  const sv: number[] = [], sc: number[] = []
  let lo = 0, hi = 0
  if (L.length) { sortedInsert(sv, L[0].VIA as number); sortedInsert(sc, L[0].CR as number) }
  for (let i = 0; i < L.length; i++) {
    const r = L[i]
    while (hi + 1 < L.length && L[hi + 1].z <= r.z + 0.5 + 1e-9) { hi++; sortedInsert(sv, L[hi].VIA as number); sortedInsert(sc, L[hi].CR as number) }
    while (L[lo].z < r.z - 0.5 - 1e-9) { sortedRemove(sv, L[lo].VIA as number); sortedRemove(sc, L[lo].CR as number); lo++ }
    if (hi - lo < 4) { m.set(r, null); continue }
    m.set(r, (r.VIA as number) >= 1.5 * medianWithout(sv, r.VIA as number) && (r.CR as number) <= 0.7 * medianWithout(sc, r.CR as number) ? 1 : 0)
  }
  anomCache.set(rows, m)
  return m
}
const forageAnom: Fn = (r, c) => {
  if (r.vide === 1) return 1
  if (r.tige === 1) return 0 // ajout de tige à ±5 cm : arrêt puis reprise d'avance, le pic de VIA n'est pas une anomalie du terrain
  if (!ok(r.VIA) || !ok(r.CR) || !ok(r.z)) return null
  const rows = c.sd.data.forage || []
  const v = anomOf(rows).get(r)
  return v === undefined ? null : v
}

/** Fonctions des paramètres calculés, par « essai.paramètre » */
const DERIVED_FN: Record<string, Fn> = {
  'pressio.p0u': (r, c) => (ok(r.Pl) || ok(r.Pf) ? p0Of(r, c) : null),
  'pressio.Pls': plStar,
  'pressio.Pfs': pfStar,
  'pressio.EMPl': (r, c) => {
    const v = plStar(r, c)
    return v !== null && ok(r.EM) ? r.EM / v : null
  },
  'pressio.PlPf': (r, c) => {
    const a = plStar(r, c), f = pfStar(r, c)
    return a !== null && f !== null ? a / f : null
  },
  'pressio.cuP': (r, c) => {
    const v = plStar(r, c)
    return v !== null ? (v * 1000) / 5.5 : null
  },
  'cpt.Rf': (r) => (ok(r.qc) && r.qc > 0 && ok(r.fs) ? (r.fs / r.qc) * 100 : null),
  'cpt.qt': (r, c) => (ok(r.qc) && ok(r.u2) ? qt(r.qc, r.u2, parA(r, c)) : null),
  'cpt.qnet': (r, c) => {
    const q = qtOf(r, c), sv = sigAt(r, c, 'sv')
    return q !== null && ok(sv) ? q - sv / 1000 : null
  },
  'cpt.cuC': (r, c) => {
    const q = qtOf(r, c), sv = sigAt(r, c, 'sv')
    return q !== null && ok(sv) && q - sv / 1000 > 0 ? ((q - sv / 1000) * 1000) / par(c.proj, 'nkt') : null
  },
  'pdg.qdu': (r, c) =>
    ok(r.qd)
      ? r.qd
      : ok(r.nd) && r.nd > 0
        ? ((par(c.proj, 'M') * 9.81 * par(c.proj, 'H')) / (par(c.proj, 'A') * 1e-4 * (0.1 / r.nd))) *
          (par(c.proj, 'M') / (par(c.proj, 'M') + par(c.proj, 'Mp'))) / 1e6
        : null,
  'spt.N60': sptN60,
  'spt.N160': (r, c) => {
    const sv = sigAt(r, c, 'eff'), n = sptN60(r, c)
    return ok(n) && ok(sv) && sv > 0 ? n * Math.sqrt(100 / sv) : null
  },
  'forage.Id': (r) => (ok(r.PO) && ok(r.CR) && ok(r.VIA) && r.VIA > 0 ? (r.PO * r.CR) / r.VIA : null),
  'forage.anom': forageAnom,
  'plaque.K': (r) => (ok(r.EV1) && r.EV1 > 0 && ok(r.EV2) ? r.EV2 / r.EV1 : null),
  'atterberg.IPc': (r) => ipOf(r),
  'atterberg.IC': (r, c) => {
    const ip = ipOf(r)
    const w = ok(r.z) ? wNear(c, r.z) : null
    return ok(r.wL) && ip !== null && ip > 0 && w !== null ? (r.wL - w) / ip : null
  },
  'agsol.XA': (r) => xaOfRow('sol')(r),
  'ageau.XA': (r) => xaOfRow('eau')(r),
  'oedo.OCR': (r, c) => {
    const sv = sigAt(r, c, 'eff')
    return ok(r.sigp) && ok(sv) && sv > 0 ? r.sigp / sv : null
  },
}

export const CATALOG: TestSpec[] = CATALOG_DATA
export const TEST: Record<string, TestSpec> = Object.fromEntries(CATALOG.map((t) => [t.key, t]))
export const DATA_KEYS = CATALOG.map((t) => t.key)

/** Paramètres d'un essai : colonnes (hors nostat) puis paramètres calculés */
const PARAMS: Record<string, Param[]> = {}
CATALOG.forEach((t) => {
  PARAMS[t.key] = [
    ...t.cols.filter((c) => !c.nostat).map((c) => ({ ...c, id: c.k }) as Param),
    ...t.derived.map((d) => ({ ...d, derived: true }) as Param),
  ]
})
export const paramsOf = (key: string) => PARAMS[key]

/** Valeur d'un paramètre (colonne ou calculé) pour une ligne */
export const pv = (testKey: string, p: Param, r: Row, c: Ctx): number | null => {
  if (r['x_' + p.id] === 1) return null // paramètre écarté pour cet essai seulement
  if (p.derived) {
    const f = DERIVED_FN[`${testKey}.${p.id}`]
    const v = f ? f(r, c) : null
    return ok(v) ? v : null
  }
  const v = p.k !== undefined ? r[p.k] : null
  return ok(v) ? v : null
}

export const fmtP = (v: number | null | undefined, p: { d: number | 'sci' }) =>
  !ok(v) ? '–' : p.d === 'sci' ? v.toExponential(2).replace('.', ',') : v.toLocaleString('fr-FR', { minimumFractionDigits: p.d, maximumFractionDigits: p.d })

/* Pistes de la coupe : une par catégorie d'essais */
export interface Track { key: string; title: string; menu: string; fam: string; col: string }
export const TRACKS: Track[] = [
  { key: 'expan', title: 'Expansion / cisaillement', menu: 'Expansion et cisaillement', fam: 'In situ', col: '#3b82f6' },
  { key: 'penetro', title: 'Pénétration', menu: 'Pénétration', fam: 'In situ', col: '#ef4444' },
  { key: 'forage', title: 'Forage', menu: 'Forage', fam: 'In situ', col: '#14b8a6' },
  { key: 'portance', title: 'Portance / compactage', menu: 'Portance et compactage', fam: 'In situ', col: '#a855f7' },
  { key: 'hydro', title: 'Hydraulique', menu: 'Hydraulique', fam: 'In situ', col: '#06b6d4' },
  { key: 'instr', title: 'Instrumentation', menu: 'Instrumentation', fam: 'In situ', col: '#84cc16' },
  { key: 'ident', title: 'Identification', menu: 'Identification et état', fam: 'Laboratoire', col: '#f59e0b' },
  { key: 'meca', title: 'Mécanique', menu: 'Essais mécaniques', fam: 'Laboratoire', col: '#ec4899' },
  { key: 'compact', title: 'Compactage', menu: 'Compactage, granulats', fam: 'Laboratoire', col: '#94a3b8' },
]

/* Courbes tracées : une par paramètre `plot` du catalogue */
const PAL = ['#0369a1', '#b45309', '#15803d', '#7e22ce', '#be123c', '#0f766e', '#a16207', '#4338ca']
export interface Curve { id: string; test: TestSpec; p: Param; track: string; label: string; unit: string; style: 'line' | 'linepts' | 'mark'; log: boolean; sg: string; color: string }
export const CURVES: Curve[] = (() => {
  const out: Curve[] = []
  const cnt: Record<string, number> = {}
  for (const t of CATALOG)
    for (const p of paramsOfAll(t)) {
      if (!p.plot) continue
      const i = (cnt[t.track] = (cnt[t.track] || 0) + 1) - 1
      const id = `${t.key}.${p.id}`
      out.push({ id, test: t, p, track: t.track, label: p.pl || p.l, unit: p.u, style: p.plot, log: !!p.log, sg: p.sg || id, color: p.color || PAL[i % PAL.length] })
    }
  return out
})()
function paramsOfAll(t: TestSpec): Param[] {
  return [...t.cols.map((c) => ({ ...c, id: c.k }) as Param), ...t.derived.map((d) => ({ ...d, derived: true }) as Param)]
}

/* ---------- Import intelligent : noms d'en-tête normalisés → essai.paramètre ---------- */
export const SMART: Record<string, string[]> = { ...SMART_RAW }
export const SMART_SD = new Set(['sondage', 'sond', 'ouvrage', 'sp', 'point', 'reference', 'ref', 'nom', 'nsondage', 'numerosondage', 'numerodesondage'])
export const normHeader = (h: string) =>
  String(h || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^a-z0-9]/g, '')
