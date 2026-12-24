/**
 * Lecture des fiches Excel d'essais d'eau :
 *  - Matsuo (enregistreur) : feuilles « … - Fiche essai » et « … - Données » (Temps (s), Hauteur d'eau par rapport au fond de fouille (m))
 *  - PV Porchet à niveau variable (forage circulaire MOD_CTS_TEC_080 / fouille rectangulaire MOD_CTS_TEC_079)
 *  - Débit constant NF EN ISO 22282-2 (feuille « Rentrée des données »)
 *  - Classeur Matsuo multi-essais (LCH, .xlsb) : feuille « Données » (tableau des essais avec T0 / T1 / T2 et base des
 *    relevés de l'enregistreur « Essai n° / Temps (min) / H eau »), un essai par ligne du tableau
 * Le classeur est lu par la bibliothèque xlsx ; ce module ne dépend que de sa structure (cellules { v }).
 */
import { CALC_DEF, type EssaiEau } from './eau'

type Cell = { v?: unknown } | undefined
export type Sheet = Record<string, Cell | unknown>
export interface Book { SheetNames: string[]; Sheets: Record<string, Sheet> }
export type EssaiLu = Omit<EssaiEau, 'id' | 'sdId'>

const COLS = (c: number) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26) } return s }
const addr = (r: number, c: number) => COLS(c) + (r + 1)
const val = (ws: Sheet, r: number, c: number) => (ws[addr(r, c)] as Cell)?.v
const num = (v: unknown): number | null => {
  if (typeof v === 'number' && isFinite(v)) return v
  if (typeof v === 'string') { const t = v.trim().replace(/\s/g, '').replace(',', '.'); if (/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) return +t }
  return null
}
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim())
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function range(ws: Sheet) {
  const ref = str((ws as { '!ref'?: string })['!ref'])
  const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(ref)
  const col = (s: string) => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
  if (!m) return { r0: 0, c0: 0, r1: 60, c1: 30 }
  return { r0: +m[2] - 1, c0: col(m[1]), r1: +(m[4] ?? m[2]) - 1, c1: col(m[3] ?? m[1]) }
}
/** Première cellule dont le texte correspond au motif */
function find(ws: Sheet, re: RegExp, maxR = 80, minC = 0) {
  const g = range(ws)
  for (let r = g.r0; r <= Math.min(g.r1, maxR); r++) for (let c = Math.max(g.c0, minC); c <= g.c1; c++) { const v = val(ws, r, c); if (typeof v === 'string' && re.test(norm(v))) return { r, c } }
  return null
}
/** Première valeur non vide à droite d'une étiquette (même ligne) */
function right(ws: Sheet, re: RegExp, asNum = true): number | string | null {
  const p = find(ws, re)
  if (!p) return null
  const g = range(ws)
  for (let c = p.c + 1; c <= g.c1; c++) { const v = val(ws, p.r, c); if (v === undefined || v === null || v === '') continue; if (typeof v === 'string' && /^[-–]$/.test(v.trim())) continue; return asNum ? num(v) : str(v) }
  return null
}
/** Valeur sous une étiquette (même colonne, ligne suivante non vide) */
function below(ws: Sheet, re: RegExp, asNum = true): number | string | null {
  const p = find(ws, re)
  if (!p) return null
  for (let r = p.r + 1; r <= p.r + 3; r++) { const v = val(ws, r, p.c); if (v === undefined || v === null || v === '') continue; return asNum ? num(v) : str(v) }
  return null
}
export const excelDate = (v: unknown): string | undefined => {
  const n = num(v)
  if (n !== null && n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10)
  if (typeof v === 'string') { const m = /(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/.exec(v); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` }
  return undefined
}

/** Matsuo : fiche + données de l'enregistreur */
function readMatsuo(b: Book): EssaiLu | null {
  const dn = b.SheetNames.find((n) => { const ws = b.Sheets[n]; return !!find(ws, /^temps \(s\)/, 5) && !!find(ws, /hauteur d.eau/, 5) })
  if (!dn) return null
  const ws = b.Sheets[dn]
  const pt = find(ws, /^temps \(s\)/, 5)!, ph = find(ws, /hauteur d.eau/, 5)!
  const g = range(ws), pts: [number, number][] = []
  for (let r = pt.r + 1; r <= g.r1; r++) { const t = num(val(ws, r, pt.c)), h = num(val(ws, r, ph.c)); if (t === null || h === null) { if (t === null && pts.length) break; continue } pts.push([t, h]) }
  if (pts.length < 3) return null
  const fn = b.SheetNames.find((n) => n !== dn && /fiche/i.test(n)) ?? b.SheetNames.find((n) => n !== dn)
  const f = fn ? b.Sheets[fn] : null
  const e: EssaiLu = { type: 'matsuo', g: { L: null, l: null, P: null }, opt: { calc: CALC_DEF, tu: 's', hu: 'm' }, pts, report: true, imp: [`Relevés de la feuille « ${dn} » : temps en s, hauteur d’eau au-dessus du fond en m (${pts.length} lectures).`] }
  if (f) {
    e.g.L = right(f, /^l = longueur/) as number | null
    e.g.l = right(f, /^l = largeur/) as number | null
    e.g.P = right(f, /^p = profondeur/) as number | null
    const sd = right(f, /^sondage/, false); if (sd) e.sdNom = String(sd)
    const dt = right(f, /^date/, false); const iso = excelDate(typeof dt === 'string' && /^\d+(\.\d+)?$/.test(dt) ? +dt : dt); if (iso) e.date = iso
    // coupe de sol : couche au fond de fouille
    const pc = find(f, /^coupe de sol/)
    if (pc) {
      const lith: string[] = []
      for (let r = pc.r + 1; r <= pc.r + 12; r++) { const t = val(f, r, pc.c); if (typeof t === 'string' && t.trim()) lith.push(t.trim()); else if (lith.length) break }
      if (lith.length) { e.lith = lith[lith.length - 1]; e.imp!.push(`Lithologie : dernière couche de la « Coupe de sol » de la fiche (« ${e.lith} »).`) }
    }
    const rq = right(f, /^remarque/, false); if (rq) e.remarque = String(rq)
  }
  return e
}

/** PV Porchet à niveau variable (forage ou fouille rectangulaire) */
function readPorchet(b: Book): EssaiLu | null {
  const n = b.SheetNames.find((s) => !!find(b.Sheets[s], /essai porchet/, 6))
  if (!n) return null
  const ws = b.Sheets[n]
  const rect = !!find(ws, /^largeur \(cm\)/, 20)
  const e: EssaiLu = { type: 'porchet', g: {}, opt: { forme: rect ? 'rect' : 'circ', calc: CALC_DEF, tu: 'min', hu: 'cm' }, pts: [], report: true }
  if (rect) { e.g.l = below(ws, /^largeur \(cm\)/) as number | null; e.g.L = below(ws, /^longueur \(cm\)/) as number | null }
  else e.g.D = below(ws, /^diametre \(cm\)/) as number | null
  e.g.P = right(ws, /^profondeur de l.essai/) as number | null
  const sd = right(ws, /^sondage/, false); if (sd) e.sdNom = String(sd)
  const op = right(ws, /^operateur/, false); if (op && !/^date/i.test(String(op))) e.operateur = String(op)
  const dt = find(ws, /^date d.essai/)
  if (dt) { for (let c = dt.c + 1; c <= dt.c + 6; c++) { const iso = excelDate(val(ws, dt.r, c)); if (iso) { e.date = iso; break } } }
  const sat = below(ws, /^temps? de saturation/); if (typeof sat === 'number') e.g.sat = sat
  const pt = find(ws, /^t \(min\)/)
  if (pt) {
    for (let r = pt.r + 1; r <= pt.r + 60; r++) {
      const t = num(val(ws, r, pt.c)), h = num(val(ws, r, pt.c + 1))
      if (t === null || h === null) { if (t === null && e.pts.length) break; continue }
      e.pts.push([t, h])
    }
  }
  // lectures croissantes : ce sont des profondeurs du niveau d'eau sous le TN (sonde), cf. mode d'emploi INS_CTS_TEC_148 § 2.3
  const p = e.pts
  e.opt.lecture = p.length > 2 && p[p.length - 1][1] > p[0][1] ? 'prof' : 'h'
  e.imp = [e.opt.lecture === 'prof'
    ? 'Lectures croissantes : lues comme des profondeurs du niveau d’eau sous le TN (h = profondeur − lecture, mode d’emploi INS_CTS_TEC_148 § 2.3). La fiche, elle, les emploie telles quelles : choisissez « hauteur d’eau » pour la reproduire.'
    : 'Lectures décroissantes : lues comme des hauteurs d’eau au-dessus du fond.']
  const pw = find(ws, /^choix intervalle/)
  if (pw) {
    const a = num(val(ws, pw.r + 2, pw.c)), z = num(val(ws, pw.r + 2, pw.c + 1))
    if (a !== null && z !== null) { e.win = [a, z]; e.imp.push(`Intervalle de calcul repris de la fiche (« Choix intervalle ») : ${a} à ${z} min.`) }
  }
  const pk = find(ws, /^k \(m\/s\)/, 80, 5) // « K (m/s) » du cadre de résultat (colonne H), pas l'en-tête de la colonne des k
  if (pk) { const k = num(val(ws, pk.r + 1, pk.c)); if (k !== null && k > 0 && k < 1) e.kRef = k }
  const pl = find(ws, /^lithologie/)
  if (pl) { const a = str(val(ws, pl.r + 1, pl.c)), z = str(val(ws, pl.r + 1, pl.c + 1)); const t = [a, z].filter(Boolean).join(' : '); if (t) e.lith = t }
  const cm = find(ws, /^commentaires?/)
  if (cm) { const t = str(val(ws, cm.r, cm.c)).replace(/^commentaires?\s*:\s*\/?\s*/i, ''); if (t) e.remarque = t }
  return e
}

/** Débit constant NF EN ISO 22282-2 : feuille « Rentrée des données » */
function readDebitConstant(b: Book): EssaiLu | null {
  const n = b.SheetNames.find((s) => /rentr/i.test(s) && !!find(b.Sheets[s], /hauteur du tube/, 20))
  if (!n) return null
  const ws = b.Sheets[n]
  const e: EssaiLu = { type: 'lefranc', g: {}, opt: {}, pts: [], pts2: [], report: true }
  e.g.Ht = right(ws, /^hauteur du tube/) as number | null
  e.g.Hc = right(ws, /^profondeur de la cavite/) as number | null
  e.g.gam = right(ws, /^gamelle/) as number | null
  e.g.bou = right(ws, /^bouchon/) as number | null
  e.g.D = right(ws, /^diametre de la cavite/) as number | null
  e.g.L = right(ws, /^longueur de la cavite/) as number | null
  e.g.Q = right(ws, /^ou debit q/) as number | null
  const sd = right(ws, /^sondage/, false); if (sd) e.sdNom = String(sd)
  const pa = right(ws, /^passe d.essai/, false); if (pa) e.nom = String(pa)
  const op = right(ws, /^operateur/, false); if (op) e.operateur = String(op)
  const ns = right(ws, /^nature du sol/, false); if (ns) e.lith = String(ns)
  const dt = find(ws, /^date d.essai/)
  if (dt) { for (let r = dt.r; r <= dt.r + 2; r++) for (let c = dt.c; c <= dt.c + 6; c++) { const iso = excelDate(val(ws, r, c)); if (iso && !e.date) e.date = iso } }
  const hdr = find(ws, /^injection/)
  if (hdr) {
    // colonnes t (min) / He (m) de l'injection puis de la descente, sur la ligne d'en-tête suivante
    const hr = hdr.r + 1, g = range(ws)
    const cols: number[] = []
    for (let c = 0; c <= g.c1; c++) { const v = val(ws, hr, c); if (typeof v === 'string' && /^t \(min\)/.test(norm(v))) cols.push(c) }
    const heOf = (c0: number) => { for (let c = c0 + 1; c <= c0 + 4; c++) { const v = val(ws, hr, c); if (typeof v === 'string' && /^he/.test(norm(v))) return c } return c0 + 2 }
    const read = (c: number) => { const ch = heOf(c), out: [number, number][] = []; for (let r = hr + 1; r <= hr + 80; r++) { const t = num(val(ws, r, c)), h = num(val(ws, r, ch)); if (t === null) { if (out.length) break; continue } if (h !== null) out.push([t, h]) } return out }
    if (cols[0] !== undefined) e.pts = read(cols[0])
    if (cols[1] !== undefined) e.pts2 = read(cols[1])
  }
  return e
}

/** Classeur Matsuo multi-essais (LCH) : tableau des essais + base des relevés de l'enregistreur */
function readMatsuoMulti(b: Book, ignores: string[] = []): EssaiLu[] {
  const n = b.SheetNames.find((s) => !!find(b.Sheets[s], /^larg\. \(m\)/, 40) && !!find(b.Sheets[s], /^t0 \(min\)/, 40))
  if (!n) return []
  const ws = b.Sheets[n], g = range(ws)
  const hr = find(ws, /^larg\. \(m\)/, 40)!.r
  const col = (re: RegExp) => { for (let c = g.c0; c <= g.c1; c++) { const v = val(ws, hr, c); if (typeof v === 'string' && re.test(norm(v.trim()))) return c } return -1 }
  const cNom = col(/^essai n/), cN = col(/^n skh$/) >= 0 ? col(/^n skh$/) : col(/^n$/)
  const c = { date: col(/^date essai/), op: col(/^operateur/), l: col(/^larg\./), L: col(/^long\./), P: col(/^prof\./), rq: col(/^remarque/), sat: col(/^duree/), sd0: col(/^debut/), sd1: col(/^fin/), T0: col(/^t0 /), T1: col(/^t1 /), T2: col(/^t2 /) }
  if (cNom < 0) return []
  // base des relevés : triplet « Essai n° | Temps (min) | H eau » le mieux rempli
  let base: { r: number; c: number; n: number } | null = null
  for (let r = g.r0; r <= Math.min(g.r1, 60); r++) for (let cc = g.c0 + 1; cc < g.c1; cc++) {
    const v = val(ws, r, cc)
    if (typeof v !== 'string' || !/^temps \(min\)/.test(norm(v)) || !/^h eau/.test(norm(str(val(ws, r, cc + 1))))) continue
    let k = 0
    for (let rr = r + 1; rr <= g.r1 && k < 50; rr++) if (num(val(ws, rr, cc)) !== null && num(val(ws, rr, cc + 1)) !== null) k++
    if (!base || k > base.n) base = { r, c: cc, n: k }
  }
  if (!base || !base.n) return []
  const rel = new Map<number, [number, number][]>()
  for (let r = base.r + 1; r <= g.r1; r++) {
    const id = num(val(ws, r, base.c - 1)), t = num(val(ws, r, base.c)), h = num(val(ws, r, base.c + 1))
    if (id === null || t === null || h === null) continue
    if (!rel.has(id)) rel.set(id, [])
    rel.get(id)!.push([t, h])
  }
  // lithologie : base « Essai n° | Descr | De (m) | A (m) » (coupe propre à chaque essai) ; à défaut, tableau « Descr | De | A » de l'essai affiché
  let pd: { r: number; c: number } | null = null, parEssai = false
  for (let r = g.r0; r <= Math.min(g.r1, 60) && !parEssai; r++) for (let cc = g.c0 + 1; cc <= g.c1; cc++) {
    const v = val(ws, r, cc)
    if (typeof v !== 'string' || !/^descr/.test(norm(v))) continue
    const ess = /^essai n/.test(norm(str(val(ws, r, cc - 1))))
    if (ess || !pd) { pd = { r, c: cc }; parEssai = ess }
    if (ess) break
  }
  const lith: { id: number | null; d: string; a: number; z: number }[] = []
  if (pd) for (let r = pd.r + 1; r <= Math.min(g.r1, pd.r + (parEssai ? 2000 : 30)); r++) {
    const d = str(val(ws, r, pd.c)), a = num(val(ws, r, pd.c + 1)), z = num(val(ws, r, pd.c + 2)), id = parEssai ? num(val(ws, r, pd.c - 1)) : null
    if (!d) { if (!parEssai && lith.length) break; if (parEssai && id === null && lith.length) break; continue }
    if (a !== null && z !== null) lith.push({ id, d, a, z })
  }
  const out: EssaiLu[] = []
  for (let r = hr + 1; r <= Math.min(g.r1, hr + 60); r++) {
    const nom = str(val(ws, r, cNom))
    if (!nom) break
    const id = num(val(ws, r, cN))
    const pts = (id !== null && rel.get(id)) || []
    if (pts.length < 3) { ignores.push(`essai ${nom} ignoré : ${pts.length ? `${pts.length} relevé(s) seulement` : 'aucun relevé dans la base de l’enregistreur'}`); continue }
    const nv = (cc: number) => (cc >= 0 ? num(val(ws, r, cc)) : null)
    // relevés en minutes ; hauteur d'eau au-dessus du fond en m (l'en-tête « H eau (cm) » du classeur est erroné : le PV l'affiche en m)
    const imp: string[] = [`Classeur Matsuo multi-essais, feuille « ${n} » : essai ${nom}, ${pts.length} relevés (n° ${id} de la base de l’enregistreur).`]
    if (/\(cm\)/.test(norm(str(val(ws, base.r, base.c + 1))))) imp.push('Colonne « H eau (cm) » lue en mètres : les valeurs (≤ 1) et le PV du classeur sont en m. Changez « Unité des lectures » si besoin.')
    imp.push('Méthode retenue : moyenne des k depuis T₀ sur [T₁ ; T₂], comme le classeur, mais avec S/P en mètres (le classeur l’emploie en cm, ce qui surestime k).')
    const e: EssaiLu = { type: 'matsuo', sdNom: nom, g: { L: nv(c.L), l: nv(c.l), P: nv(c.P) }, opt: { calc: CALC_DEF, tu: 'min', hu: 'm' }, pts, report: true, imp }
    const T0 = nv(c.T0), T1 = nv(c.T1), T2 = nv(c.T2), sat = nv(c.sat)
    if (T0 !== null) e.g.T0 = T0; else imp.push('T₀ absent du classeur : placé au maximum de h.')
    if (T1 === null || T2 === null) imp.push('T₁ / T₂ absents du classeur : intervalle automatique.')
    if (sat !== null) e.g.sat = sat
    const s0 = nv(c.sd0), s1 = nv(c.sd1)
    if (s0 !== null && s1 !== null) { e.g.satDeb = s0; e.g.satFin = s1 }
    if (T1 !== null && T2 !== null) e.win = [T1, T2]
    const iso = c.date >= 0 ? excelDate(val(ws, r, c.date)) : undefined; if (iso) e.date = iso
    if (c.op >= 0) { const o = str(val(ws, r, c.op)); if (o) e.operateur = o }
    if (c.rq >= 0) { const q = str(val(ws, r, c.rq)); if (q) e.remarque = q }
    const P = e.g.P
    const li = parEssai ? lith.filter((x) => x.id === id) : lith
    if (P != null) {
      const l = li.find((x) => P > x.a + 1e-6 && P <= x.z + 1e-6) ?? li.find((x) => P >= x.a && P <= x.z)
      if (l) { e.lith = l.d; imp.push(`Lithologie : couche au fond de fouille (P = ${String(P).replace('.', ',')} m) dans la coupe ${parEssai ? 'propre à l’essai' : 'du classeur'}, ${String(l.a).replace('.', ',')} – ${String(l.z).replace('.', ',')} m${li.length > 1 ? ` (${li.length} couches décrites)` : ''}.`) }
      else imp.push(li.length ? `Lithologie non reprise : aucune couche de la coupe ne contient le fond de fouille (P = ${String(P).replace('.', ',')} m).` : 'Lithologie non reprise : pas de coupe pour cet essai.')
    }
    out.push(e)
  }
  return out
}

/** Reconnaît le classeur et en extrait les essais (plusieurs pour un classeur Matsuo LCH), avec les lignes écartées et leur motif */
export function readEauBooksEx(b: Book): { essais: EssaiLu[]; ignores: string[] } {
  const ignores: string[] = []
  const multi = readMatsuoMulti(b, ignores)
  if (multi.length || ignores.length) return { essais: multi, ignores }
  const e = readDebitConstant(b) ?? readMatsuo(b) ?? readPorchet(b)
  return { essais: e ? [e] : [], ignores }
}
/** Reconnaît le classeur et en extrait les essais ; [] si rien n'est reconnu */
export function readEauBooks(b: Book): EssaiLu[] {
  return readEauBooksEx(b).essais
}
/** Reconnaît la fiche et en extrait le (premier) essai ; null si le classeur n'est pas une fiche d'essai d'eau connue */
export function readEauBook(b: Book): EssaiLu | null {
  return readEauBooks(b)[0] ?? null
}
