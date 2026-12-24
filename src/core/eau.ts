/**
 * Essais d'eau : dépouillement des essais de perméabilité in situ.
 * Formules reprises des fiches de dépouillement internes (MOD_CTS_TEC_079 / 080, débit constant NF EN ISO 22282-2 V23_03_2023)
 * et du mode d'emploi INS_CTS_TEC_148.
 *  - Porchet à niveau variable (forage circulaire ou fouille rectangulaire) : k = C / Δt · ln((h₁ + C) / (h₂ + C)), C = S / P
 *  - Matsuo en fouille (enregistrement continu) : même loi, ajustée par régression de ln(h + C) sur le temps,
 *    ou moyenne des k comptés depuis le début de l'essai T₀ sur l'intervalle [T₁ ; T₂] (classeur Matsuo LCH)
 *  - Porchet à charge constante (tube gradué) : k = di² / (4·D·H + D²) · Δh / Δt
 *  - Lefranc à débit constant (NF EN ISO 22282-2) : régime permanent, phase d'injection, phase de descente
 *  - Lugeon (paliers de pression) : UL = Q / L · 10 / P, lecture de Houlsby
 *  - Suivi piézométrique : profondeur / TN et cote NGF au fil des relevés
 */

export type EauType = 'porchet' | 'matsuo' | 'mariotte' | 'lefranc' | 'lugeon' | 'piezo'

export interface EssaiEau {
  id: string
  type: EauType
  /** sondage rattaché (id), null si non rattaché */
  sdId: string | null
  /** nom du sondage lu dans le fichier quand il n'existe pas dans le projet */
  sdNom?: string
  /** désignation libre (passe, n° d'essai) */
  nom?: string
  date?: string
  operateur?: string
  lith?: string
  remarque?: string
  /** paramètres numériques (géométrie, débit…) */
  g: Record<string, number | null>
  /** options (forme, unités, mode de lecture, méthode retenue…) */
  opt: Record<string, string>
  /** relevés : [temps, lecture] ; Lugeon : [pression manomètre (bar), débit (L/min)] */
  pts: [number, number][]
  /** Lefranc : relevés de la phase de descente [t (min), He (m)] */
  pts2?: [number, number][]
  /** suivi piézométrique : relevés datés */
  rel?: { date: string; v: number | null }[]
  /** intervalle de calcul retenu (dans l'unité de temps des relevés) */
  win?: [number, number] | null
  win2?: [number, number] | null
  /** report de k (ou UL) dans les Mesures du sondage */
  report?: boolean
  /** dernière valeur reportée dans les Mesures (pour la remplacer au recalcul) */
  rep?: { sd: string; key: string; z: number; v: number } | null
  /** valeur de k de la fiche d'origine (import), pour comparaison */
  kRef?: number | null
  /** décisions prises à l'import (interprétation des colonnes, choix de couche…), affichées dans l'essai */
  imp?: string[]
}

export const EAU_TYPES: { type: EauType; label: string; court: string; hint: string; key: string | null }[] = [
  { type: 'porchet', label: 'Porchet à niveau variable', court: 'Porchet', hint: 'Forage circulaire ou fouille rectangulaire, lectures manuelles du niveau d’eau (fiches MOD_CTS_TEC_079 / 080).', key: 'nasberg' },
  { type: 'matsuo', label: 'Matsuo en fouille (charge variable)', court: 'Matsuo', hint: 'Fouille rectangulaire, suivi en continu du niveau d’eau par capteur.', key: 'matsuo' },
  { type: 'mariotte', label: 'Porchet à charge constante (tube gradué)', court: 'Charge constante', hint: 'Forage circulaire, tube gradué isolé (vase de Mariotte), mode d’emploi INS_CTS_TEC_148 § 1.', key: 'nasberg' },
  { type: 'lefranc', label: 'Lefranc à débit constant (NF EN ISO 22282-2)', court: 'Lefranc', hint: 'Cavité en forage : phases d’injection et de descente, gamelles étalonnées.', key: 'lefranc' },
  { type: 'lugeon', label: 'Essai Lugeon', court: 'Lugeon', hint: 'Passe en rocher, paliers de pression croissants puis décroissants.', key: 'lugeon' },
  { type: 'piezo', label: 'Suivi piézométrique', court: 'Piézomètre', hint: 'Relevés datés du niveau d’eau dans un piézomètre (MOD_CTS_TEC_087).', key: null },
]
export const EAU_TYPE = Object.fromEntries(EAU_TYPES.map((t) => [t.type, t])) as Record<EauType, (typeof EAU_TYPES)[number]>

const fin = (v: unknown): v is number => typeof v === 'number' && isFinite(v)

/** Régression linéaire y = a·x + b */
export function linreg(xs: number[], ys: number[]) {
  const n = xs.length
  if (n < 2) return null
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n
  let sxx = 0, sxy = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy }
  if (!sxx) return null
  const a = sxy / sxx, b = my - a * mx
  return { a, b, r2: syy ? (sxy * sxy) / (sxx * syy) : 1, n }
}

/** Classe de perméabilité (indicative) */
export function kClasse(k: number | null | undefined) {
  if (!fin(k) || k <= 0) return ''
  return k < 1e-9 ? 'pratiquement imperméable' : k < 1e-7 ? 'très peu perméable' : k < 1e-5 ? 'peu perméable' : k < 1e-3 ? 'moyennement perméable' : 'très perméable'
}
/** k (m/s) → mm/h (vitesse d'infiltration usuelle en assainissement non collectif) */
export const kMmH = (k: number) => k * 3.6e6
export const fmtK = (k: number | null | undefined, d = 2) => (fin(k) ? k.toExponential(d).replace('.', ',').replace('e', '·10^').replace('^+', '^').replace('^-0', '^-').replace('^0', '^') : '—')
/** k en notation « 7,25E-06 » (tableaux, copie vers Word/Excel) */
export const fmtKe = (k: number | null | undefined, d = 2) => (fin(k) ? k.toExponential(d).replace('.', ',').toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2') : '—')

/* ───────────── Charge variable (Porchet, Matsuo) ───────────── */

export interface IntervalK { t: number; h: number; k: number | null; inWin: boolean }
export interface ChargeVarRes {
  /** coefficient C = S / P (m) */
  C: number | null
  /** hauteurs d'eau au-dessus du fond (m) et temps (s) */
  h: number[]; ts: number[]
  /** k de chaque intervalle entre deux lectures */
  inter: IntervalK[]
  kMoy: number | null
  /** début de l'essai T₀ (unité des relevés), hauteur d'eau à T₀ (m) */
  T0: number; h0: number | null
  /** k de chaque lecture compté depuis T₀ : C / (t − T₀) · ln((h₀ + C) / (h + C)) */
  kT0: (number | null)[]
  /** moyenne des k depuis T₀ dont la lecture est dans l'intervalle [T₁ ; T₂] */
  kMoyT0: number | null
  reg: { k: number; r2: number; n: number; a: number; b: number } | null
  k: number | null
  win: [number, number]
  /** lectures croissantes en mode « hauteur d'eau » : le niveau monte */
  monte: boolean
  hmax: number | null
  warn: string[]
}

/** Coefficient C = S / P (m) : circulaire D / 4, rectangulaire l·L / (2(l + L)) ; dimensions en m */
export function coefC(forme: string, D: number | null | undefined, l: number | null | undefined, L: number | null | undefined) {
  if (forme === 'rect') return fin(l) && fin(L) && l > 0 && L > 0 ? (l * L) / (2 * (l + L)) : null
  return fin(D) && D > 0 ? D / 4 : null
}

const tuF = (tu: string) => (tu === 's' ? 1 : tu === 'h' ? 3600 : 60)
const huF = (hu: string) => (hu === 'mm' ? 0.001 : hu === 'cm' ? 0.01 : 1)

/** Unités par défaut d'un type d'essai à charge variable */
export const unitsOf = (e: EssaiEau) => ({ tu: e.opt.tu || (e.type === 'matsuo' ? 's' : 'min'), hu: e.opt.hu || (e.type === 'matsuo' ? 'm' : 'cm') })

/** Fenêtre de calcul par défaut d'un enregistrement continu : du maximum de hauteur d'eau jusqu'à 10 % de ce maximum */
export function autoWin(ts: number[], h: number[]): [number, number] {
  if (!ts.length) return [0, 0]
  let im = 0
  h.forEach((v, i) => { if (v > h[im]) im = i })
  let ie = h.length - 1
  for (let i = im; i < h.length; i++) { if (h[i] < 0.1 * h[im]) { ie = Math.max(im + 1, i - 1); break } }
  return [ts[im], ts[Math.min(ie, ts.length - 1)]]
}

/** Méthode du k retenu par défaut (Porchet et Matsuo) : moyenne des k depuis T₀ sur [T₁ ; T₂] */
export const CALC_DEF = 't0'

export function chargeVariable(e: EssaiEau): ChargeVarRes {
  const warn: string[] = []
  const { tu, hu } = unitsOf(e)
  const ft = tuF(tu), fh = huF(hu)
  const forme = e.type === 'matsuo' ? 'rect' : e.opt.forme || 'circ'
  // dimensions saisies en cm (Porchet) ou en m (Matsuo), comme sur les fiches
  const fd = e.type === 'matsuo' ? 1 : 0.01
  const C = coefC(forme, fin(e.g.D) ? e.g.D * fd : null, fin(e.g.l) ? e.g.l * fd : null, fin(e.g.L) ? e.g.L * fd : null)
  const P = e.g.P
  const prof = (e.opt.lecture || 'h') === 'prof'
  if (prof && !fin(P)) warn.push('Profondeur de l’essai à renseigner : les lectures sont des profondeurs du niveau d’eau sous le TN.')
  const pts = e.pts.filter((p) => fin(p[0]) && fin(p[1])).sort((a, b) => a[0] - b[0])
  const ts = pts.map((p) => p[0] * ft)
  const h = pts.map((p) => (prof ? (fin(P) ? P - p[1] * fh : NaN) : p[1] * fh))
  const tmin = pts.length ? pts[0][0] : 0, tmax = pts.length ? pts[pts.length - 1][0] : 0
  const def = e.type === 'matsuo' ? autoWin(pts.map((p) => p[0]), h) : [tmin, tmax] as [number, number]
  const win: [number, number] = e.win && fin(e.win[0]) && fin(e.win[1]) ? [Math.min(e.win[0], e.win[1]), Math.max(e.win[0], e.win[1])] : def
  const inW = (t: number) => t >= win[0] - 1e-9 && t <= win[1] + 1e-9
  const inter: IntervalK[] = pts.map((p, i) => {
    if (!i || C === null || !isFinite(h[i]) || !isFinite(h[i - 1])) return { t: p[0], h: h[i], k: null, inWin: inW(p[0]) }
    const dt = ts[i] - ts[i - 1]
    const r = (h[i - 1] + C) / (h[i] + C)
    return { t: p[0], h: h[i], k: dt > 0 && r > 0 ? (C / dt) * Math.log(r) : null, inWin: inW(p[0]) }
  })
  // moyenne des k d'intervalle dont la lecture de fin est dans la fenêtre (comme la fiche : T min ≤ T ≤ T max)
  const ks = inter.slice(1).filter((q) => q.inWin && q.k !== null).map((q) => q.k as number)
  const kMoy = ks.length ? ks.reduce((s, v) => s + v, 0) / ks.length : null
  // méthode « depuis T₀ » (classeur Matsuo LCH) : T₀ par défaut au début de l'intervalle automatique (maximum de h)
  const T0 = fin(e.g.T0) ? e.g.T0 : def[0]
  let i0 = -1
  pts.forEach((p, i) => { if (p[0] <= T0 + 1e-9 && isFinite(h[i])) i0 = i })
  const h0 = i0 >= 0 ? h[i0] : null
  const kT0 = pts.map((p, i) => {
    if (C === null || h0 === null || !isFinite(h[i]) || p[0] <= T0 + 1e-9) return null
    const r = (h0 + C) / (h[i] + C)
    return r > 0 ? (C / (ts[i] - T0 * ft)) * Math.log(r) : null
  })
  const k0 = kT0.filter((v, i) => v !== null && inW(pts[i][0])) as number[]
  const kMoyT0 = k0.length ? k0.reduce((s, v) => s + v, 0) / k0.length : null
  let reg: ChargeVarRes['reg'] = null
  if (C !== null) {
    const xs: number[] = [], ys: number[] = []
    pts.forEach((p, i) => { if (inW(p[0]) && isFinite(h[i]) && h[i] + C > 0) { xs.push(ts[i]); ys.push(Math.log(h[i] + C)) } })
    const r = linreg(xs, ys)
    if (r) reg = { k: -r.a * C, r2: r.r2, n: r.n, a: r.a, b: r.b }
  }
  // sens d'évolution du niveau sur l'intervalle retenu (la phase de remplissage d'un enregistrement continu n'est pas prise en compte)
  const hw = h.filter((v, i) => isFinite(v) && inW(pts[i][0]))
  const monte = hw.length > 2 && hw[hw.length - 1] > hw[0] + 1e-9
  if (monte) warn.push(prof ? 'Le niveau d’eau remonte au cours de l’essai : vérifier les lectures.' : 'Les lectures croissent avec le temps : s’il s’agit de profondeurs du niveau d’eau sous le TN (sonde), choisir « profondeur du niveau d’eau / TN ».')
  if (C === null) warn.push('Dimensions de la cavité à renseigner.')
  const meth = e.opt.calc || CALC_DEF
  const k = meth === 'reg' ? reg?.k ?? null : meth === 't0' ? kMoyT0 : kMoy
  if (meth === 't0' && win[0] < T0 - 1e-9) warn.push('L’intervalle [T₁ ; T₂] commence avant T₀ : seules les lectures postérieures à T₀ sont prises en compte.')
  if (k !== null && k <= 0) warn.push('k négatif ou nul sur l’intervalle retenu : ajuster l’intervalle de calcul.')
  const hv = h.filter((v) => isFinite(v))
  return { C, h, ts, inter, kMoy, T0, h0, kT0, kMoyT0, reg, k, win, monte, hmax: hv.length ? Math.max(...hv) : null, warn }
}

/* ───────────── Charge constante, tube gradué ───────────── */

export function mariotte(e: EssaiEau) {
  const warn: string[] = []
  const di = fin(e.g.di) ? e.g.di / 1000 : null, D = fin(e.g.D) ? e.g.D / 1000 : null, H = fin(e.g.H) ? e.g.H / 100 : null
  const pts = e.pts.filter((p) => fin(p[0]) && fin(p[1])).sort((a, b) => a[0] - b[0])
  const tmin = pts.length ? pts[0][0] : 0, tmax = pts.length ? pts[pts.length - 1][0] : 0
  const win: [number, number] = e.win && fin(e.win[0]) && fin(e.win[1]) ? [Math.min(...e.win), Math.max(...e.win)] : [tmin, tmax]
  const sel = pts.filter((p) => p[0] >= win[0] - 1e-9 && p[0] <= win[1] + 1e-9)
  const r = linreg(sel.map((p) => p[0] * 60), sel.map((p) => p[1] / 100))
  const v = r ? Math.abs(r.a) : null // Δh / Δt (m/s)
  const fac = di !== null && D !== null && H !== null ? (di * di) / (4 * D * H + D * D) : null
  if (fac === null) warn.push('Diamètres du tube et de la cavité et hauteur d’eau H à renseigner.')
  const k = fac !== null && v !== null ? fac * v : null
  return { fac, v, r2: r?.r2 ?? null, k, win, warn }
}

/* ───────────── Lefranc à débit constant (NF EN ISO 22282-2) ───────────── */

/** Débits étalonnés des gamelles IDF (m³/s) : clé = n° de gamelle × 10 + n° de bouchon */
export const GAMELLES: Record<number, number> = {
  11: 1.35e-5, 12: 3.73e-5, 13: 6.06e-5, 14: 1.45e-4, 15: 5.13e-4, 16: 5.37e-4,
  21: 1.91e-5, 22: 4.72e-5, 23: 6.94e-5, 24: 1.83e-4, 25: 5.42e-4, 26: 6.31e-4,
  31: 1.63e-5, 32: 3.84e-5, 33: 6.22e-5, 34: 1.5e-4, 35: 4.65e-4, 36: 5.92e-4,
  41: 1.4e-5, 42: 3.58e-5, 43: 5.52e-5, 44: 1.47e-4, 45: 4.52e-4, 46: 5.15e-4,
  51: 1.51e-5, 52: 3.5e-5, 53: 5.61e-5, 54: 1.52e-4, 55: 4.23e-4, 56: 5.35e-4,
  61: 2.0008695652173912e-5, 62: 5.200695652173913e-5, 63: 7.45334987593052e-5, 64: 1.582169312169312e-4, 65: 5.418894830659537e-4,
  71: 1.9012048192771087e-5, 72: 4.9361111111111106e-5, 73: 6.765470852017938e-5, 74: 1.7688304093567252e-4, 75: 5.604444444444445e-4,
}

/** Facteur de forme F d'une cavité cylindrique (m), selon L / D (fiche débit constant) */
export function facteurF(L: number | null | undefined, D: number | null | undefined) {
  if (!fin(L) || !fin(D) || L <= 0 || D <= 0) return null
  const r = L / D
  if (r < 1.2) return Math.PI * D * Math.sqrt((4 * L) / D + 1)
  if (r > 10) return (2 * Math.PI * L) / Math.log((2 * L) / D)
  return (2 * Math.PI * L) / Math.log(r + Math.sqrt(r * r + 1))
}

export function lefranc(e: EssaiEau) {
  const warn: string[] = []
  const D = fin(e.g.D) ? e.g.D / 1000 : null, L = e.g.L
  const F = facteurF(L, D)
  const A = D !== null ? (Math.PI * D * D) / 4 : null
  const code = fin(e.g.gam) && fin(e.g.bou) ? Math.round(e.g.gam) * 10 + Math.round(e.g.bou) : null
  const Qg = code !== null ? GAMELLES[code] ?? null : null
  if (code !== null && Qg === null) warn.push(`Gamelle ${e.g.gam} / bouchon ${e.g.bou} inconnus de la table d’étalonnage.`)
  const Q = Qg ?? (fin(e.g.Q) ? e.g.Q / 1000 / 3600 : null)
  if (Q === null) warn.push('Débit d’injection à renseigner (gamelle et bouchon, ou débit Q en l/h).')
  if (F === null) warn.push('Longueur et diamètre de la cavité à renseigner.')
  const ref = (fin(e.g.Hc) ? e.g.Hc : 0) + (fin(e.g.Ht) ? e.g.Ht : 0)
  if (!fin(e.g.Hc)) warn.push('Profondeur de la cavité Hc à renseigner.')
  const hOf = (He: number) => Math.abs(ref - He)
  // phase d'injection
  const inj = (e.pts ?? []).filter((p) => fin(p[0]) && fin(p[1])).sort((a, b) => a[0] - b[0])
  const t = inj.map((p) => p[0] * 60), h = inj.map((p) => hOf(p[1]))
  const hp = h.map((v) => v - (h[0] ?? 0))
  const perm = h.map((v, i) => (i ? Math.abs(v - h[i - 1]) <= 0.0100000000001 : false))
  let hPerm: number | null = null
  for (let i = 3; i < h.length; i++) if (perm[i - 2] && perm[i - 1] && perm[i]) hPerm = hp[i]
  const kPerm = Q !== null && F !== null && hPerm !== null && hPerm > 0 ? Q / (F * hPerm) : null
  const tmin = inj.length ? inj[0][0] : 0, tmax = inj.length ? inj[inj.length - 1][0] : 0
  const win: [number, number] = e.win && fin(e.win[0]) && fin(e.win[1]) ? [Math.min(...e.win), Math.max(...e.win)] : [tmin, tmax]
  const dh = inj.map((p, i) => (i && t[i] > t[i - 1] ? { t: p[0], x: hp[i], y: (h[i] - h[i - 1]) / (t[i] - t[i - 1]) } : null)).filter((q): q is { t: number; x: number; y: number } => !!q)
  const dsel = dh.filter((q) => q.t >= win[0] - 1e-9 && q.t <= win[1] + 1e-9)
  const ri = linreg(dsel.map((q) => q.x), dsel.map((q) => q.y))
  const alpha = ri ? -ri.a : null
  const kInj = alpha !== null && A !== null && F !== null && alpha > 0 ? (alpha * A) / F : null
  // phase de descente : ln(h0 / h) = β·t (droite passant par l'origine)
  const des = (e.pts2 ?? []).filter((p) => fin(p[0]) && fin(p[1])).sort((a, b) => a[0] - b[0])
  const h2 = des.map((p) => hOf(p[1]))
  const ln = des.map((p, i) => ({ t: p[0], y: h2[0] > 0 && h2[i] > 0 ? Math.abs(Math.log(h2[0] / h2[i])) : NaN }))
  const d0 = des.length ? des[0][0] : 0, d1 = des.length ? des[des.length - 1][0] : 0
  const win2: [number, number] = e.win2 && fin(e.win2[0]) && fin(e.win2[1]) ? [Math.min(...e.win2), Math.max(...e.win2)] : [d0, d1]
  const lsel = ln.filter((q) => isFinite(q.y) && q.t >= win2[0] - 1e-9 && q.t <= win2[1] + 1e-9)
  const stt = lsel.reduce((s, q) => s + (q.t * 60) ** 2, 0), sty = lsel.reduce((s, q) => s + q.t * 60 * q.y, 0)
  const beta = lsel.length >= 2 && stt > 0 ? sty / stt : null
  const kDesc = beta !== null && A !== null && F !== null && beta > 0 ? (beta * A) / F : null
  const ret = e.opt.kRet || (kDesc !== null ? 'desc' : kInj !== null ? 'inj' : 'perm')
  const k = ret === 'desc' ? kDesc : ret === 'inj' ? kInj : kPerm
  if (kInj !== null && kInj < 1e-6) warn.push('Phase d’injection : méthode souvent peu représentative pour k < 10⁻⁶ m/s (domaine de validité).')
  return {
    F, A, Q, code, h, hp, t: inj.map((p) => p[0]), perm, hPerm, kPerm, dh, win, inj: ri ? { alpha: alpha as number, b: ri.b, r2: ri.r2, n: ri.n } : null, kInj,
    QsurA: Q !== null && A !== null ? Q / A : null, ln, win2, beta, kDesc, ret, k, warn,
  }
}

/* ───────────── Lugeon ───────────── */

export const BAR_PAR_M = 0.0980665

export function lugeon(e: EssaiEau) {
  const warn: string[] = []
  const z1 = e.g.z1, z2 = e.g.z2
  const L = fin(z1) && fin(z2) ? Math.abs(z2 - z1) : null
  if (L === null || !L) warn.push('Toit et base de la passe à renseigner.')
  const zm = fin(z1) && fin(z2) ? (z1 + z2) / 2 : null
  const hm = fin(e.g.hm) ? e.g.hm : 0
  const zw = e.g.zw
  // charge hydrostatique : du manomètre au milieu de la passe, ou à la nappe si elle est plus haute
  const Hh = zm !== null ? hm + (fin(zw) && zw < zm ? Math.max(0, zw) : zm) : null
  const pdc = fin(e.g.pdc) ? e.g.pdc : 0
  const pal = e.pts.filter((p) => fin(p[0]) && fin(p[1])).map((p, i) => {
    const Pe = Hh !== null ? p[0] + Hh * BAR_PAR_M - pdc : null
    return { i, Pm: p[0], Q: p[1], Pe, UL: L && Pe && Pe > 0 ? (p[1] / L) * (10 / Pe) : null }
  })
  const uls = pal.map((p) => p.UL).filter(fin)
  let regime = '', UL: number | null = null
  if (uls.length) {
    const ip = pal.reduce((b, p, i) => (p.Pm > pal[b].Pm ? i : b), 0)
    const pk = pal[ip].UL, first = pal[0].UL, last = pal[pal.length - 1].UL
    const others = pal.filter((_, i) => i !== ip).map((p) => p.UL).filter(fin)
    const mo = others.length ? others.reduce((s, v) => s + v, 0) / others.length : null
    const mx = Math.max(...uls), mn = Math.min(...uls)
    if (mx <= mn * 1.2) { regime = 'laminaire'; UL = uls.reduce((s, v) => s + v, 0) / uls.length }
    else if (pal.length >= 4 && fin(first) && fin(last) && last > first * 1.2 && last >= mx - 1e-12) { regime = 'lessivage (érosion des remplissages)'; UL = mx }
    else if (pal.length >= 4 && fin(first) && fin(last) && last < first / 1.2 && last <= mn + 1e-12) { regime = 'colmatage'; UL = mn }
    else if (fin(pk) && mo !== null && pk > mo * 1.2) { regime = 'dilatation (ouverture des fissures)'; UL = Math.min(...others) }
    else if (fin(pk) && mo !== null && pk < mo / 1.2) { regime = 'turbulent'; UL = pk }
    else { regime = 'laminaire'; UL = uls.reduce((s, v) => s + v, 0) / uls.length }
  }
  const forced = e.opt.ulRet
  if (forced === 'max' && uls.length) UL = Math.max(...uls)
  else if (forced === 'min' && uls.length) UL = Math.min(...uls)
  else if (forced === 'moy' && uls.length) UL = uls.reduce((s, v) => s + v, 0) / uls.length
  return { L, zm, Hh, pal, regime, UL, k: UL !== null ? UL * 1.3e-7 : null, warn }
}

/* ───────────── Suivi piézométrique ───────────── */

export function piezo(e: EssaiEau, zt: number | null | undefined) {
  const cap = fin(e.g.capot) ? e.g.capot : 0
  const rows = (e.rel ?? []).filter((r) => r.date && fin(r.v)).map((r) => ({ date: r.date, prof: (r.v as number) - cap, ngf: fin(zt) ? zt - ((r.v as number) - cap) : null })).sort((a, b) => a.date.localeCompare(b.date))
  const hi = rows.length ? rows.reduce((b, r) => (r.prof < b.prof ? r : b)) : null
  const lo = rows.length ? rows.reduce((b, r) => (r.prof > b.prof ? r : b)) : null
  return { rows, hi, lo, last: rows[rows.length - 1] ?? null }
}

/* ───────────── Résultat commun ───────────── */

export interface EauRes {
  k: number | null; UL?: number | null; z: number | null; warn: string[]; methode: string
  /** choix faits automatiquement par le calcul (paramètre non saisi), à signaler à l'utilisateur */
  auto: string[]
  /** intervalles effectivement retenus (unité de temps des relevés) et T₀, pour la saisie manuelle */
  win?: [number, number]; win2?: [number, number]; T0?: number
}
const f2 = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')

/** Profondeur de référence d'un essai (m / TN) */
export function zOf(e: EssaiEau): number | null {
  if (e.type === 'lefranc') return fin(e.g.Hc) ? e.g.Hc : null
  if (e.type === 'lugeon') return fin(e.g.z1) ? e.g.z1 : null
  if (e.type === 'piezo') return null
  return fin(e.g.P) ? e.g.P : null
}

export function resultat(e: EssaiEau): EauRes {
  const z = zOf(e)
  switch (e.type) {
    case 'porchet': case 'matsuo': {
      const r = chargeVariable(e)
      const meth = e.opt.calc || CALC_DEF
      const methode = meth === 'reg' ? 'régression de ln(h + C) sur le temps' : meth === 't0' ? 'moyenne des k comptés depuis T₀ sur [T₁ ; T₂]' : 'moyenne des k par intervalle'
      const { tu, hu } = unitsOf(e)
      const auto: string[] = []
      if (!e.opt.calc) auto.push(`Méthode de k non choisie : ${methode} (par défaut pour cet essai).`)
      if (!e.opt.tu || !e.opt.hu) auto.push(`Unités par défaut : temps en ${tu === 's' ? 'secondes' : tu === 'h' ? 'heures' : 'minutes'}, lectures en ${hu}.`)
      if (!e.win && e.pts.length) auto.push(e.type === 'matsuo' ? `Intervalle non saisi : ${f2(r.win[0])} à ${f2(r.win[1])} ${tu}, du maximum de h jusqu’à 10 % de ce maximum.` : `Intervalle non saisi : toutes les lectures (${f2(r.win[0])} à ${f2(r.win[1])} ${tu}).`)
      if (e.type === 'matsuo' && e.pts.length && !(fin(e.g.satDeb) && fin(e.g.satFin))) auto.push('Saturation non renseignée (sans effet sur k) : « Tracer la saturation » au-dessus du graphique, puis glissez S₁ et S₂.')
      if (!fin(e.g.T0) && (meth === 't0' || e.type === 'matsuo') && e.pts.length) auto.push(`T₀ non saisi : placé ${e.type === 'matsuo' ? 'au maximum de h' : 'à la première lecture'} (t = ${f2(r.T0)} ${tu}).`)
      return { k: r.k, z, warn: r.warn, methode, auto, win: r.win, T0: r.T0 }
    }
    case 'mariotte': { const r = mariotte(e); return { k: r.k, z, warn: r.warn, methode: 'régression de la baisse du niveau dans le tube', win: r.win, auto: !e.win && e.pts.length ? [`Intervalle non saisi : toutes les lectures (${f2(r.win[0])} à ${f2(r.win[1])} min).`] : [] } }
    case 'lefranc': {
      const r = lefranc(e)
      const methode = r.ret === 'desc' ? 'phase de descente' : r.ret === 'inj' ? 'phase d’injection' : 'régime permanent'
      const auto: string[] = []
      if (!e.opt.kRet) auto.push(`k retenu non choisi : ${methode} (descente si elle est saisie, sinon injection, sinon régime permanent).`)
      if (!e.win && e.pts.length) auto.push(`Intervalle d’injection non saisi : ${f2(r.win[0])} à ${f2(r.win[1])} min (toutes les lectures).`)
      if (!e.win2 && e.pts2?.length) auto.push(`Intervalle de descente non saisi : ${f2(r.win2[0])} à ${f2(r.win2[1])} min.`)
      if (r.hPerm !== null) auto.push('Régime permanent détecté automatiquement : 3 lectures consécutives à moins de 1 cm d’écart.')
      return { k: r.k, z, warn: r.warn, methode, auto, win: r.win, win2: r.win2 }
    }
    case 'lugeon': { const r = lugeon(e); return { k: r.k, UL: r.UL, z, warn: r.warn, methode: r.regime ? `régime ${r.regime}` : '', auto: !e.opt.ulRet && r.regime ? [`UL retenu non choisi : valeur déduite du régime « ${r.regime} » (lecture de Houlsby).`] : [] } }
    default: return { k: null, z, warn: [], methode: '', auto: [] }
  }
}

/** Valeur reportée dans les Mesures : clé d'essai du catalogue, profondeur et valeur (k en m/s ou UL) */
export function reportOf(e: EssaiEau): { key: string; z: number; col: string; v: number } | null {
  const key = EAU_TYPE[e.type]?.key
  if (!key || e.report === false || !e.sdId) return null
  const r = resultat(e)
  if (r.z === null) return null
  if (e.type === 'lugeon') return fin(r.UL) && r.UL > 0 ? { key, z: r.z, col: 'UL', v: r.UL } : null
  return fin(r.k) && r.k > 0 ? { key, z: r.z, col: 'k', v: r.k } : null
}

interface SdLike { id: string; data: Record<string, ({ z: number } & Record<string, number | null>)[]> }
/**
 * Reporte les résultats des essais d'eau dans les Mesures des sondages (à appeler dans un brouillon immer) :
 * la valeur précédemment reportée par chaque essai est retirée, puis la nouvelle est ajoutée.
 */
export function syncEauMesures(d: { sondages: SdLike[]; eau?: EssaiEau[] }) {
  const list = d.eau ?? []
  for (const e of list) {
    const p = e.rep
    if (!p) continue
    const sd = d.sondages.find((s) => s.id === p.sd)
    const rows = sd?.data[p.key]
    if (rows) {
      const col = p.key === 'lugeon' ? 'UL' : 'k'
      const i = rows.findIndex((r) => Math.abs(r.z - p.z) < 1e-9 && fin(r[col]) && Math.abs((r[col] as number) - p.v) <= Math.abs(p.v) * 1e-9)
      if (i >= 0) rows.splice(i, 1)
      if (!rows.length) delete sd!.data[p.key]
    }
    e.rep = null
  }
  for (const e of list) {
    const r = reportOf(e)
    const sd = r && d.sondages.find((s) => s.id === e.sdId)
    if (!r || !sd) continue
    const rows = (sd.data[r.key] ??= [])
    rows.push({ z: r.z, [r.col]: r.v } as { z: number } & Record<string, number | null>)
    rows.sort((a, b) => a.z - b.z)
    e.rep = { sd: sd.id, key: r.key, z: r.z, v: r.v }
  }
}

/** Essai vierge d'un type donné, avec les valeurs usuelles des fiches */
export function blankEssai(type: EauType, id: string, sdId: string | null): EssaiEau {
  const base: EssaiEau = { id, type, sdId, g: {}, opt: {}, pts: [], report: true }
  switch (type) {
    case 'porchet': return { ...base, g: { P: 1, D: 10 }, opt: { forme: 'circ', lecture: 'prof', calc: CALC_DEF } }
    case 'matsuo': return { ...base, g: { L: null, l: null, P: null }, opt: { calc: CALC_DEF } }
    case 'mariotte': return { ...base, g: { P: 1, D: 100, di: null, H: 15 } }
    case 'lefranc': return { ...base, g: { Ht: null, Hc: null, D: null, L: null, gam: null, bou: null, Q: null }, pts2: [] }
    case 'lugeon': return { ...base, g: { z1: null, z2: null, hm: 1, zw: null, pdc: 0 }, pts: [] }
    case 'piezo': return { ...base, g: { capot: 0 }, rel: [], report: false }
  }
}
