/**
 * Import de relevés d'appareils : regroupement des fichiers lus (devices.ts), plan d'import (nouveau / remplacé / ignoré, contrôles)
 * et application du plan. Porté à l'identique de `importDeviceFiles` de l'ancien moteur ; l'interface est dans features/raw/ImportHost.
 */
import { ok, uid } from '../geocore'
import type { Project, Sondage } from '../types'
import { CAT, engine, newSonde, withWorkingDep, type Essai } from './api'
import { outilOf, type GteBilan } from './gte'
import { fx, lonLatToCrs, parseReleves, type DeviceItem, type ForageFile, type LimFile, type PressioFile } from './devices'

/* ---------- utilitaires de dates et de comparaison ---------- */
export const MS_J = 864e5
export const CAL_JOURS_DEF = 90 // écart calibrage → essai au-delà duquel on alerte (réglable dans le dialogue, non normatif)
export const dateMs = (d: unknown): number | null => {
  const s = String(d == null ? '' : d).trim()
  let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s)
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3])
  m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(s)
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null
}
export const dateIso = (ms: number | null) => (ok(ms) ? new Date(ms).toISOString().slice(0, 10) : null)
export const dateFr = (ms: number | null) => (ok(ms) ? new Date(ms).toISOString().slice(0, 10).split('-').reverse().join('/') : '–')
export const calJoursGet = () => { try { const v = +(localStorage.getItem('gd_cal_max_jours') ?? 0); return v > 0 ? v : CAL_JOURS_DEF } catch { return CAL_JOURS_DEF } }
export const calJoursSet = (v: number) => { try { localStorage.setItem('gd_cal_max_jours', String(v)) } catch { /* stockage indisponible */ } }
const bornesMan = (b: any) => !!b && (b.auto === false || ok(b.pf)) // bornes (i1/i2, p1/p2 libres) ou pfM posées à la main
const BRUT_K = ['p', 'v1', 'v15', 'v30', 'v60', 'pr1', 'pr15', 'pr30']
export const sameBrut = (a: any, b: any) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r: any, i: number) => BRUT_K.every((k) => { const x = r[k], y = b[i][k]; return ok(x) && ok(y) ? Math.abs(x - y) < 1e-9 : !ok(x) && !ok(y) }))
export const sameCal = (a: any, b: any) => Array.isArray(a) && Array.isArray(b) && a.length > 0 && a.length === b.length && a.every((r: any, i: number) => Math.abs(r.p - b[i].p) < 1e-6 && Math.abs(r.v60 - b[i].v60) < 1e-9)
export const calI0 = (R: { p: number; v60: number }[]) => {
  let i0 = 0
  for (let i = 0; i < R.length - 1; i++) { if ((R[i + 1].v60 - R[i].v60) / Math.max(1e-6, R[i + 1].p - R[i].p) < 10) { i0 = i; break } i0 = i + 1 }
  return Math.min(i0, Math.max(0, R.length - 3))
}

/** Données sur lesquelles le plan s'appuie : sondages, essais et sondes du projet (lecture) ou copies de travail (application) */
export interface ImportCtx { sondages: Sondage[]; essais: Essai[]; sondes: any[]; crs: string }
export const ctxOf = (p: Project): ImportCtx => {
  const d = (p.depouillement as any) ?? {}
  return { sondages: p.sondages, essais: d.essais ?? [], sondes: d.sondes ?? [], crs: p.crs || 'local' }
}
export const findSd = (c: ImportCtx, nm: unknown) => { const n = String(nm || '').trim().toLowerCase(); return n ? c.sondages.find((s) => s.name.trim().toLowerCase() === n) || null : null }
export const findEssai = (c: ImportCtx, sd: Sondage | null, key: string, z: number | null | undefined) => (sd ? c.essais.find((x) => x.sd === sd.id && x.key === key && Math.abs((x.z || 0) - (z || 0)) < 1e-6) || null : null)
const sondeOf = (c: ImportCtx, id: string | null | undefined) => (id && c.sondes.find((s) => s.id === id)) || null

/** Situation d'un essai importé par rapport au projet : nouveau, remplacé (relevés identiques ou non, bornes manuelles ou non) ou ignoré */
export function classifyEssai(c: ImportCtx, nm: unknown, key: string, z: number, rows: any[], unitP: string, cr: boolean) {
  const name = String(nm || '').trim(), sd = findSd(c, name)
  const r: any = { nm: name, sd, exist: null, status: 'new', note: '', same: false, man: false }
  if (!name) { r.status = 'ign'; r.note = 'sondage sans nom'; return r }
  if (!sd && !cr) { r.status = 'ign'; r.note = 'sondage inconnu (création décochée)'; return r }
  r.exist = findEssai(c, sd, key, z)
  if (r.exist) { r.status = 'rep'; r.same = sameBrut(r.exist.brut, rows) && (r.exist.par || {}).unitP === unitP; r.man = bornesMan(r.exist.bornes); r.note = r.same ? 'relevés identiques' : 'relevés mis à jour' }
  return r
}
/** relevé du pénétromètre dynamique d'un export Jean Lutz → lignes brutes de l'essai « pdg » */
const pdgBrut = (q: ForageFile) => (q.pdg ?? []).map((r) => ({ z: r.z, nd: r.nd }))
const impCom = (old: unknown, line: string) => { const base = String(old || '').replace(/(?:^|\s*\|\s*)Import [^|]*? · essai \d+ du [^|]*$/, '').trim(); return base ? base + ' | ' + line : line } // garde la note de l'utilisateur
/** pression du palier : celle lue à 60 s (pr60), comme EXPRS et la norme (volumes à 60 s) ; à défaut, la consigne en début de palier */
const pPalier = (r: any) => (ok(r.pr60) ? r.pr60 : r.pr)
const calRowsOf = (c: any) => (c && c.tube ? c.tube.rows.map((r: any) => ({ p: pPalier(r), v60: r.v60 })) : [])
const limRowsOf = (l: LimFile, unitP: string) => { const U = (CAT.pressio as any).unitesP[unitP] || 1; return l.rows.filter((q) => ok(q.p) && ok(q.v60)).map((q) => ({ p: +((q.p as number) * 0.1 / U).toFixed(5), v60: q.v60 })) }
function sondeFromCal(serial: string, cal: any, t0: any) { // t0 : un essai du même appareil (géométrie)
  const s: any = newSonde('Sonde ' + serial), src = cal || {}
  s.unitP = 'bar'
  const m = /TF\s*(\d+)/i.exec((t0 || src).tubeCode || '')
  s.lc = (t0 || src).lc ?? null; s.di = (t0 || src).di ?? null; s.dci = (t0 || src).dci ?? null; s.dc = m ? +m[1] : null
  if (src.tube) {
    s.cal.rows = src.tube.rows.map((r: any) => ({ p: pPalier(r), v60: r.v60 }))
    s.cal.i0 = calI0(s.cal.rows); s.calDate = dateIso(dateMs(src.tube.date))
  }
  if (src.air) s.eta.rows = src.air.rows.map((r: any) => ({ p: pPalier(r), v60: r.v60 }))
  return s
}

/* ---------- lecture groupée : doublons, reprises de forage fusionnées ---------- */
export interface DevOpt { g: string; v: string; l: string }
export interface DevGroup { t: 'p0' | 'p' | 'l' | 'f' | 'c'; [k: string]: any }
export interface DevModel {
  items: DeviceItem[]; pres: PressioFile[]; forg: ForageFile[]; lims: LimFile[]; gl: LimFile[]; csvG: { fname: string; name: string; z: number; rows: any[] }[]
  calS: Map<string, any>; opts: DevOpt[]; warn: string[]; G: DevGroup[]; joined: string[]; dups: string[]; vides: string[]; bad: string[]
  vlOf: (l: LimFile) => number; bs: (x: string) => string; xt: (n: string) => string
  /** Option de sonde par défaut (la sonde du projet qui porte déjà ce calibrage est préférée à une copie neuve) */
  exFor: (v: string) => any
}
export type DevPrepared = { error: string } | { model: DevModel }

export function prepareDeviceImport(itemsIn: DeviceItem[], badIn: string[], ctx: ImportCtx): DevPrepared {
  let items = itemsIn.slice()
  const bad = badIn.slice(), dups: string[] = []
  { const seen = new Set<string>(); items = items.filter((i) => { if (i.kind !== 'lim' || !i.uid) return true; const k = i.sect + '|' + i.uid + '|' + i.serial; if (seen.has(k)) { dups.push(i.fname); return false } seen.add(k); return true }) } // même enregistrement fourni deux fois
  const vides: string[] = []
  /* même sondage enregistré en plusieurs fichiers : par ordre chronologique, un enregistrement qui repart à une profondeur donnée (reprise après tubage, outil changé…) prolonge ou remplace la suite du précédent ;
     un enregistrement plus court, entièrement contenu dans le précédent, est un doublon */
  const joined: string[] = []
  {
    const by = new Map<string, ForageFile[]>()
    items.forEach((i) => { if (i.kind === 'forage' && i.csv && i.main && i.rows.length) { if (!by.has(i.sd)) by.set(i.sd, []); by.get(i.sd)!.push(i) } })
    const drop = new Set<ForageFile>(), zmx = (r: { z: number }[]) => Math.max(...r.map((x) => x.z)), zmn = (r: { z: number }[]) => Math.min(...r.map((x) => x.z))
    by.forEach((L) => {
      if (L.length < 2) return
      L.sort((a, b) => a.ts - b.ts)
      const base = L[0]
      let top = zmx(base.rows)
      L.slice(1).forEach((q) => {
        drop.add(q)
        const z0 = zmn(q.rows), zm = zmx(q.rows)
        if (zm <= top + 1e-9) { dups.push(q.fname); return }
        const cut = base.rows.filter((r) => r.z < z0 - 1e-9).length
        base.rows = base.rows.filter((r) => r.z < z0 - 1e-9).concat(q.rows); top = zm; (base.parts = base.parts || [base.fname]).push(q.fname)
        joined.push(`${q.sd} : ${cut ? 'reprise à ' + fx(z0, 2) + ' m (' + ((q.fname.match(/T(\d\d_\d\d)/) || ['', ''])[1]).replace('_', 'h') + ')' : 'enregistrement remplacé'}`)
      })
    })
    items = items.filter((i) => { if (i.kind !== 'forage' || !i.csv) return true; if (!i.rows.length) { vides.push(i.fname); return false } return !drop.has(i) })
  }
  if (!items.length && vides.length) return { error: 'Enregistrement(s) vide(s) : ' + vides.join(', ') + '.' }
  const xt = (n: string) => '.' + ((/\.(\w+)$/.exec(n || '') || [])[1] || 'lim').toLowerCase()
  const pres = items.filter((i): i is PressioFile => i.kind === 'pressio'), forg = items.filter((i): i is ForageFile => i.kind === 'forage')
  const limAll = items.filter((i): i is LimFile => i.kind === 'lim'), lims = limAll.filter((i) => i.sect !== 'ground'), csvs = items.filter((i) => i.kind === 'csv')
  if (!items.length) return { error: 'Format non reconnu : ' + (bad.join(', ') || 'aucun fichier') + '.' }
  const gl = limAll.filter((i) => i.sect === 'ground'), glg = new Map<string, LimFile[]>()
  gl.forEach((l) => { const k = l.ref || 'Sondage'; if (!glg.has(k)) glg.set(k, []); glg.get(k)!.push(l) })
  glg.forEach((arr, k) => {
    arr.sort((a, b) => (a.zt as number) - (b.zt as number))
    pres.push({ kind: 'pressio', fname: arr.length + ' fichier(s) ' + xt(arr[0].fname), sd: k, proj: '', cals: [], lim: true, tests: arr.map((l, n) => ({ n: n + 1, z: l.zt, hc: l.hcu, date: l.date, time: '', serial: l.serial, tubeCode: '', fendu: null, label: '', type: 'E', dci: null, lc: null, vcNom: null, di: null, rows: l.rows.map((q) => ({ pr: q.p, pg: null, v15: q.v15 as number, v30: q.v30 as number, v60: q.v60 as number, pr60: null, pg60: null })) })) })
  })
  const bs = (x: string) => (/(\d{8,}P)/.exec(x || '') || [])[1] || '\0'
  const vlOf = (l: LimFile) => {
    const pl = lims.find((q) => q.sect === 'pressure_loss' && bs(q.fname) === bs(l.plRef)), r = pl ? pl.vlRef : l.vlRef
    let j = lims.findIndex((q) => q.sect === 'volume_loss' && bs(q.fname) === bs(r))
    if (j < 0) { const c = lims.map((q, i) => [q, i] as const).filter(([q]) => q.sect === 'volume_loss' && q.serial === l.serial).sort((a, b) => ((b[0].date > a[0].date) as any) - ((b[0].date < a[0].date) as any)); j = c.length ? c[0][1] : -1 }
    return j
  }
  const calS = new Map<string, any>() // série → étalonnages trouvés (tube de calibrage « T », air libre « A »)
  pres.forEach((p) => p.cals.forEach((c) => { const s = calS.get(c.serial) || { serial: c.serial, tube: null, air: null, lc: c.lc, di: c.di, dci: c.dci, tubeCode: c.tubeCode }; if (c.type === 'T') s.tube = c; else if (c.type === 'A') s.air = c; calS.set(c.serial, s) }))
  const csvG: DevModel['csvG'] = []
  csvs.forEach((c) => parseReleves((c as any).text).groups.forEach((g) => csvG.push({ fname: c.fname, name: g.name, z: g.z, rows: g.rows })))

  /* ---- sondes proposées : regroupées par origine pour ne pas confondre « existante », « du fichier » et « sans calibrage » ---- */
  const ex = ctx.sondes || [], opts: DevOpt[] = []
  const nCal = (s: any) => s.modeCal === 'direct' ? (ok(s.a) && ok(s.Vp) ? 'a et Vp saisis' : 'aucun calibrage') : ((s.cal && s.cal.rows) || []).length + ' palier(s) de calibrage'
  ex.forEach((s) => opts.push({ g: 'Sondes déjà dans le projet', v: s.id, l: `${s.nom} · ${nCal(s)}${s.calDate ? ' · calibrée le ' + dateFr(dateMs(s.calDate)) : ''}` }))
  calS.forEach((c) => opts.push({ g: 'Nouvelle sonde · étalonnage lu dans les fichiers', v: 'cal:' + c.serial, l: `Série ${c.serial} · ${c.tube ? 'tube ' + c.tube.rows.length + ' pts le ' + c.tube.date : 'sans tube'}${c.air ? ' · air ' + c.air.rows.length + ' pts' : ''}` }))
  lims.forEach((l, i) => l.sect === 'volume_loss' && opts.push({ g: 'Nouvelle sonde · calibrage PRESSIOLIM (perte de volume)', v: 'lim:' + i, l: `Série ${l.serial || '?'} · du ${dateFr(dateMs(l.date))} ${l.time || ''} · ${l.rows.length} paliers · cylindre ${fx(l.fiche.di, 0)} mm` }))
  pres.forEach((p) => p.tests.forEach((t) => { if (!opts.some((o) => o.v === 'ser:' + t.serial) && !calS.has(t.serial)) opts.push({ g: 'Nouvelle sonde · sans calibrage', v: 'ser:' + t.serial, l: `Série ${t.serial} · aucun palier de calibrage` }) }))
  const pick = (v: string) => (opts.some((o) => o.v === v) ? v : opts[0] ? opts[0].v : '')
  /* réimport : une sonde du projet qui porte déjà ce calibrage est préférée à une copie neuve (le travail fait sur elle est conservé) */
  const exFor = (v: string) => {
    if (v.startsWith('cal:')) { const rr = calRowsOf(calS.get(v.slice(4))); return rr.length ? ex.find((s) => s.unitP === 'bar' && sameCal((s.cal || {}).rows, rr)) || null : null }
    if (v.startsWith('lim:')) { const l = lims[+v.slice(4)]; return l && l.sect === 'volume_loss' ? ex.find((s) => sameCal((s.cal || {}).rows, limRowsOf(l, s.unitP))) || null : null }
    return null
  }
  const dflt = (v: string) => { const s = exFor(v); return s ? s.id : v }

  /* ---- groupes affichés (un par fichier) ---- */
  const warn: string[] = []
  if (joined.length) warn.push('Reprise(s) de forage fusionnée(s) : ' + joined.join(' · '))
  if (dups.length) warn.push('Doublon(s) ignoré(s) : ' + dups.join(', '))
  if (vides.length) warn.push('Enregistrement(s) vide(s) ignoré(s) : ' + vides.join(', '))
  if (bad.length) warn.push('Format non reconnu : ' + bad.join(', '))
  const G: DevGroup[] = []
  pres.forEach((p, j) => {
    if (!p.tests.length) { G.push({ t: 'p0', p, n: 0 }); return }
    const ser = p.tests[0].serial, li = gl.length && gl[0].serial === ser ? vlOf(gl[0]) : lims.findIndex((l) => l.sect === 'volume_loss' && l.serial === ser)
    const def0 = calS.has(ser) ? 'cal:' + ser : li >= 0 ? 'lim:' + li : (ex.find((s) => s.nom.includes(ser)) || {}).id || (calS.size ? 'cal:' + [...calS.keys()][0] : 'ser:' + ser)
    if (def0.startsWith('cal:') && def0 !== 'cal:' + ser) warn.push(`Les essais de ${p.sd} sont de la série ${ser}, mais l'étalonnage proposé est celui de la série ${def0.slice(4)} : à vérifier.`)
    G.push({ t: 'p', j, p, ser, def: pick(dflt(def0)) })
  })
  lims.forEach((l, i) => G.push({ t: 'l', i, l, def: pick(dflt(l.sect === 'pressure_loss' ? 'lim:' + vlOf(l) : 'lim:' + i)) }))
  const shortF = forg.filter((q) => q.rows.length && q.rows[q.rows.length - 1].z <= 3)
  /* le plus récent des enregistrements courts d'un même sondage est l'étalonnage de fin (jamais comparé à ceux d'un autre sondage) */
  const tsLast = (q: ForageFile) => Math.max(...shortF.filter((x) => x.sd === q.sd).map((x) => x.ts)), nShort = (q: ForageFile) => shortF.filter((x) => x.sd === q.sd).length
  forg.forEach((q, k) => {
    const tc = q.cal || (/\bTC\s*AT\b/i.test(q.sd + ' ' + q.fname) ? 'd' : /\bTC\s*ST\b/i.test(q.sd + ' ' + q.fname) ? 'f' : ''), isCal = !!tc || (!q.main && shortF.includes(q))
    G.push({ t: 'f', k, q, role: tc || (isCal ? (nShort(q) > 1 && q.ts === tsLast(q) ? 'f' : 'd') : 'ess'), name: isCal ? q.sd.replace(/\s+TC\s*\w+$/i, '') : q.sd })
  })
  if (csvG.length) G.push({ t: 'c' })
  return { model: { items, pres, forg, lims, gl, csvG, calS, opts, warn, G, joined, dups, vides, bad, vlOf, bs, xt, exFor } }
}

/** Valeurs du formulaire : champs `sd_p{j}`, `so_p{j}`, `so_l{i}`, `ro_f{k}`, `sd_f{k}`, `cr` (créer les sondages inconnus), `cj` (jours calibrage → essai) */
export type DevForm = Record<string, any>
export const defaultDevForm = (M: DevModel): DevForm => {
  const F: DevForm = { cr: true, cj: calJoursGet() }
  M.G.forEach((g) => {
    if (g.t === 'p') { F['sd_p' + g.j] = g.p.sd; F['so_p' + g.j] = g.def } else if (g.t === 'l') F['so_l' + g.i] = g.def
    else if (g.t === 'f') { F['ro_f' + g.k] = g.role; F['sd_f' + g.k] = g.name }
  })
  return F
}

/* ---------- plan d'import : recalculé à chaque modification du formulaire, et rejoué tel quel à l'import ---------- */
export function buildDevPlan(M: DevModel, F: DevForm, ctx: ImportCtx): any[] {
  const { G, lims, calS, csvG } = M
  const cr = !!F.cr, maxJ = +F.cj > 0 ? +F.cj : CAL_JOURS_DEF, out: any[] = []
  const devRows = (t: any) => t.rows.map((q: any) => ({ p: pPalier(q), v15: q.v15, v30: q.v30, v60: q.v60 }))
  const calInfo = (v: string) => { // nombre de paliers de calibrage et date de calibrage de la sonde choisie, après application des fichiers
    let n = 0, ms: number | null = null
    const s = v && sondeOf(ctx, v)
    if (s) { n = s.modeCal === 'direct' ? (ok(s.a) && ok(s.Vp) ? 99 : 0) : ((s.cal && s.cal.rows) || []).filter((r: any) => ok(r.p) && ok(r.v60)).length; ms = dateMs(s.calDate) }
    else if (v && v.startsWith('cal:')) { const c = calS.get(v.slice(4)); if (c && c.tube) { n = c.tube.rows.length; ms = dateMs(c.tube.date) } }
    lims.forEach((l, i) => { if (l.sect === 'volume_loss' && F['so_l' + i] === v) { const k = limRowsOf(l, 'bar').length; if (k) { n = k; ms = dateMs(l.date) } } })
    return { n, ms }
  }
  const paliers = (en: any, np: number) => { if (np < 4) en.cks.push({ l: 'warn', t: `${np} palier(s) d'essai : 4 au minimum pour dépouiller.` }) }
  G.forEach((g, gi) => {
    if (g.t === 'p') g.p.tests.forEach((t: any, n: number) => {
      const en: any = { id: 'p' + g.j + '.' + n, kind: 'e', g: gi, z: t.z, np: t.rows.length, date: t.date, v: F['so_p' + g.j], nm: String(F['sd_p' + g.j] || '').trim(), cks: [], rows: devRows(t), src: { p: g.p, t } }
      if (!ok(t.z) || t.z <= 0) { Object.assign(en, { status: 'ign', note: 'profondeur absente' }); en.cks.push({ l: 'err', t: 'Profondeur absente : l\'essai ne peut pas être placé dans le sondage.' }); out.push(en); return }
      Object.assign(en, classifyEssai(ctx, en.nm, 'pressio', t.z, en.rows, 'bar', cr))
      if (en.status !== 'ign') {
        const ci = calInfo(en.v)
        if (ci.n === 0) en.cks.push({ l: 'warn', t: 'Aucun palier de calibrage pour cette sonde : Vc inconnu, EM et pLM impossibles.' })
        else if (ci.n < 3) en.cks.push({ l: 'warn', t: `Calibrage incomplet : ${ci.n} palier(s), 3 au minimum.` })
        const em = dateMs(t.date)
        if (ok(em) && ok(ci.ms)) { const dj = Math.round((em - ci.ms) / MS_J); if (dj > maxJ) en.cks.push({ l: 'warn', t: `Calibrage du ${dateFr(ci.ms)}, ${dj} j avant l'essai (limite ${maxJ} j).` }); else if (dj < 0) en.cks.push({ l: 'info', t: `Calibrage du ${dateFr(ci.ms)}, postérieur de ${-dj} j à l'essai.` }) }
        paliers(en, en.np)
        if (en.status === 'rep' && !en.same && en.man) en.cks.push({ l: 'warn', t: 'Relevés modifiés : vos bornes manuelles seront remises en automatique.' })
      }
      out.push(en)
    })
    else if (g.t === 'l') {
      const v = F['so_l' + g.i], s = sondeOf(ctx, v), rows = g.l.rows.filter((q: any) => ok(q.p) && ok(q.v60)), vol = g.l.sect === 'volume_loss'
      const en: any = { id: 'l' + g.i + '.0', kind: 'c', g: gi, np: rows.length, date: g.l.date, v, lim: g.l, cks: [], status: 'new', note: vol ? 'calibrage (perte de volume)' : 'perte de pression (air libre)' }
      if (!rows.length) { en.status = 'ign'; en.note = 'aucun point valide' }
      else if (s) { en.status = 'rep'; const cur = vol ? (s.cal || {}).rows : (s.eta || {}).rows; en.same = sameCal(cur, limRowsOf(g.l, s.unitP)); en.note = (vol ? 'calibrage ' : 'perte de pression ') + (en.same ? 'identique : réglages conservés' : 'remplacé sur la sonde existante') }
      if (en.status !== 'ign' && vol && rows.length < 3) en.cks.push({ l: 'warn', t: `Calibrage incomplet : ${rows.length} palier(s), 3 au minimum.` })
      out.push(en)
    }
    else if (g.t === 'f') {
      const ro = F['ro_f' + g.k], nm = String(F['sd_f' + g.k] || '').trim(), sd = findSd(ctx, nm)
      const en: any = { id: 'f' + g.k + '.0', kind: 'f', g: gi, ro, nm, np: g.q.rows.length, date: g.q.date, cks: [], status: 'new', note: '', sd }
      if (!nm) { en.status = 'ign'; en.note = 'sondage sans nom' }
      else if (!sd && !cr) { en.status = 'ign'; en.note = 'sondage inconnu (création décochée)' }
      else {
        const dp = ro === 'ess' && !g.q.rows.length && !!g.q.pdg?.length // pénétromètre dynamique (export Jean Lutz)
        const e: any = findEssai(ctx, sd, dp ? 'pdg' : 'forage', 0)
        if (ro === 'ess') { if (e) { en.status = 'rep'; en.same = JSON.stringify(e.brut) === JSON.stringify(dp ? pdgBrut(g.q) : g.q.rows); en.note = en.same ? 'mesures identiques' : 'mesures mises à jour' } } else if (e && e.etal && e.etal[ro]) { en.status = 'rep'; en.note = 'étalonnage remplacé' }
      }
      if (ro === 'ess') { // export Jean Lutz : ce qui sera repris en plus des mesures
        if (g.q.bilan?.length) en.cks.push({ l: 'info', t: `Bilan pressiométrique : ${g.q.bilan.length} essai(s) de ${fx(g.q.bilan[0].z, 2)} à ${fx(g.q.bilan[g.q.bilan.length - 1].z, 2)} m, repris dans Essais bruts comme essais retenus (valeurs conservées).` })
        if (g.q.tiges?.length) en.cks.push({ l: 'info', t: `${g.q.tiges.length} ajout(s) de tiges (${g.q.tiges.map((z: number) => fx(z, 2)).join(' · ')} m) : pas de vide ni de décompression signalé à ±5 cm.` })
        if (g.q.outil) en.cks.push({ l: 'info', t: `Outil : ${g.q.outil}.` })
        const P = g.q.pdg ?? []
        if (P.length) { en.np = P.length; en.cks.push({ l: 'info', t: `Pénétromètre dynamique : ${P.length} mesure(s) de Nd10 (coups / 10 cm) de ${fx(P[0].z, 2)} à ${fx(P[P.length - 1].z, 2)} m${g.q.info?.machine ? ', machine ' + g.q.info.machine : ''}. Appareil DPSH-B pris par défaut : à vérifier dans l'essai (masse, hauteur de chute, pointe).` }) }
        else if (!g.q.rows.length) en.cks.push({ l: 'info', t: 'Pas de paramètres de forage dans le fichier.' })
      }
      en.label = ro === 'ess' ? (!g.q.rows.length && g.q.pdg?.length ? 'Pénétromètre dynamique' : 'Forage · paramètres') : ro === 'd' ? 'Étalonnage de début de forage' : 'Étalonnage de fin de forage'
      out.push(en)
    }
    else if (g.t === 'c') csvG.forEach((c, n) => {
      const en: any = { id: 'c0.' + n, kind: 'e', csv: true, g: gi, z: c.z, np: c.rows.length, date: '', v: null, nm: String(c.name || '').trim(), cks: [], rows: c.rows, fname: c.fname }
      Object.assign(en, classifyEssai(ctx, en.nm, 'pressio', c.z, c.rows, 'MPa', cr))
      if (en.status !== 'ign') paliers(en, en.np)
      out.push(en)
    })
  })
  const last = new Map<string, any>() // deux essais du lot à la même profondeur : le dernier l'emporte
  out.forEach((en) => { if (en.kind !== 'e' || en.status === 'ign') return; const k = en.nm.toLowerCase() + '|' + en.z.toFixed(4); if (last.has(k)) { const o = last.get(k); Object.assign(o, { status: 'ign', note: 'écrasé par un essai de même profondeur plus loin dans le lot', cks: o.cks.filter((k: any) => k.l === 'err') }) } last.set(k, en) })
  return out
}

/** Synthèse affichée en tête de l'aperçu (comptes par statut, contrôles) */
export function summarizePlan(plan: any[], ctx: ImportCtx) {
  const es = plan.filter((en) => en.kind !== 'c'), cnt = (k: string) => es.filter((en) => en.status === k).length, cks = (l: string) => plan.reduce((s, en) => s + en.cks.filter((k: any) => k.l === l).length, 0)
  const keep = es.filter((en) => en.kind === 'e' && en.status === 'rep' && en.same && en.man).length, nCalE = plan.filter((en) => en.kind === 'c' && en.status !== 'ign').length
  const newS = new Set<string>()
  plan.forEach((en) => { if (en.status !== 'ign' && en.v && !sondeOf(ctx, en.v) && en.kind !== 'f') newS.add(en.v) })
  const n = cnt('new') + cnt('rep')
  return { nNew: cnt('new'), nRep: cnt('rep'), nIgn: cnt('ign'), keep, nCalE, newSondes: newS.size, err: cks('err'), warn: cks('warn'), n, canImport: !!n || !!nCalE, label: n ? `Importer ${n} essai(s)` : nCalE ? 'Importer les calibrages' : 'Rien à importer' }
}

/* ---------- application du plan ---------- */
export interface DevRep { new: number; rep: number; ign: number; keep: number; reset: number; sondes: number; forage: number; cal: number; etal: number; meta: number; pos: number; loc: number; alt: number; sd: string[] }
export interface DevResult { rep: DevRep; bilans: { sondage: string; rows: GteBilan[]; fname: string }[]; first: Essai | null; calSondeId: string | null; sondages: Sondage[]; essais: Essai[]; sondes: any[]; message: string }

/** Rejoue le plan sur des copies de travail du projet (le projet n'est pas modifié) ; l'appelant enregistre le résultat d'un bloc */
export function applyDevPlan(project: Project, M: DevModel, F: DevForm): DevResult {
  const base = ctxOf(project)
  const ctx: ImportCtx = { crs: base.crs, sondages: project.sondages.map((s) => ({ ...s, meta: s.meta ? { ...s.meta } : s.meta })), essais: JSON.parse(JSON.stringify(base.essais)), sondes: JSON.parse(JSON.stringify(base.sondes)) }
  const plan = buildDevPlan(M, F, base)
  const { G, lims, calS, gl, bs, xt } = M
  const bilans: DevResult['bilans'] = []
  const made = new Map<string, any>(), rep: DevRep = { new: 0, rep: 0, ign: 0, keep: 0, reset: 0, sondes: 0, forage: 0, cal: 0, etal: 0, meta: 0, pos: 0, loc: 0, alt: 0, sd: [] }
  const touch = (e: any) => { e.maj = new Date().toISOString() }
  let first: Essai | null = null
  const madeE = new Set<any>() // essais créés par cet import (un étalonnage joint peut précéder l'enregistrement principal)
  return withWorkingDep(project, { essais: ctx.essais, sondes: ctx.sondes }, () => {
    const sdOfName = (nm: unknown) => {
      const name = String(nm || '').trim()
      if (!name) return null
      let sd = findSd(ctx, name)
      if (!sd && F.cr) { sd = { id: uid('S'), name, strata: [], data: {} }; ctx.sondages.push(sd); rep.sd.push(name) }
      return sd || null
    }
    const sonde = (v: string, t0?: any) => {
      if (!v) return null
      if (made.has(v)) return made.get(v)
      let s: any = null
      if (v.startsWith('cal:')) s = sondeFromCal(v.slice(4), calS.get(v.slice(4)), null)
      else if (v.startsWith('ser:')) s = sondeFromCal(v.slice(4), null, t0)
      else if (v.startsWith('lim:')) { const l = lims[+v.slice(4)]; s = newSonde('PRESSIOLIM ' + (l.serial || '') + ' · ' + l.date + (l.time ? ' ' + l.time : '')); s.unitP = 'bar'; Object.assign(s, { lc: l.fiche.lc, dc: l.fiche.dc, dci: l.fiche.dci, di: l.fiche.di, pm: ok(l.fiche.pmBar) ? +(l.fiche.pmBar / 10).toFixed(4) : null }) }
      else s = sondeOf(ctx, v)
      if (s && !sondeOf(ctx, s.id)) { ctx.sondes.push(s); rep.sondes++ }
      made.set(v, s)
      return s
    }
    const getE = (sd: Sondage, key: string, z: number) => {
      let e: any = findEssai(ctx, sd, key, z)
      const isNew = !e || madeE.has(e)
      if (!e) { e = engine.newEssai(key, sd.id, z); ctx.essais.push(e); madeE.add(e) }
      first = first || e
      return { e, isNew }
    }
    plan.forEach((en) => { if (en.status === 'ign') rep.ign++ })
    plan.filter((en) => en.kind === 'e' && en.status !== 'ign').forEach((en) => { // essais pressiométriques (appareil et CSV)
      const sd = sdOfName(en.nm)
      if (!sd) { rep.ign++; return }
      const so = en.csv ? null : sonde(en.v, en.src.p.tests[0]), { e, isNew } = getE(sd, 'pressio', en.z), same = !isNew && en.same
      if (!same) {
        if (en.csv) Object.assign(e.par, { unitP: 'MPa', proc: en.rows.some((q: any) => ok(q.pr1) || ok(q.v1)) ? 'B' : 'A' })
        else {
          const t = en.src.t
          Object.assign(e.par, { proc: 'A', unitP: 'bar', hc: ok(t.hc) ? t.hc : 0, tube: (/^TF/i.test(t.tubeCode) || (t.fendu == null ? !!((lims[gl.length ? M.vlOf(gl[0]) : -1] || lims.find((l) => l.sect === 'volume_loss' && l.serial === t.serial) || ({} as any)).fendu) : t.fendu)) ? 'fendu' : 'souple' })
          e.com = impCom(e.com, `Import ${en.src.p.fname} · essai ${t.n} du ${t.date} ${t.time} · série ${t.serial}`)
        }
        e.brut = en.rows; e.bornes = { auto: true, pf: null } // relevés différents : les bornes n'ont plus de sens
        if (!isNew && en.man) rep.reset++
      } else if (en.man) rep.keep++ // mêmes relevés : bornes, statut, commentaire et réglages restent tels quels
      if (so) e.sonde = so.id
      touch(e); rep[isNew ? 'new' : 'rep']++
    })
    const refPl = new Set(gl.map((g) => bs(g.plRef))), prio = (l: LimFile) => (l.sect === 'pressure_loss' && refPl.has(bs(l.fname)) ? 1 : 0) // dernier appliqué = celui que les essais référencent
    plan.filter((en) => en.kind === 'c' && en.status !== 'ign').sort((a, b) => prio(a.lim) - prio(b.lim)).forEach((en) => {
      const l: LimFile = en.lim, so = sonde(en.v)
      if (!so) return
      const rr = limRowsOf(l, so.unitP)
      if (l.sect === 'pressure_loss') { if (!sameCal(so.eta.rows, rr)) { so.eta.rows = rr; so.modeEta = 'brut' } rep.cal++; return }
      if (!sameCal(so.cal.rows, rr)) { so.cal.rows = rr; so.cal.i0 = calI0(so.cal.rows); so.modeCal = 'brut' } // calibrage identique : point de départ et réglages conservés
      ;(['lc', 'dc', 'dci', 'di'] as const).forEach((k) => { if (!ok(so[k]) && ok(l.fiche[k])) so[k] = l.fiche[k] })
      if (!ok(so.pm) && ok(l.fiche.pmBar)) so.pm = +(l.fiche.pmBar / 10).toFixed(4)
      if (dateIso(dateMs(l.date))) so.calDate = dateIso(dateMs(l.date))
      rep.cal++
    })
    /* en-tête du relevé (position GPS, altitude, machine, dates, contrat) → sondage, champs vides seulement ; un étalonnage ne donne ni les dates ni le commentaire */
    const forageInfo = (sd: any, q: ForageFile, main: boolean) => {
      if (ok(q.lat) && ok(q.lon) && !ok(sd.lat) && !ok(sd.lon)) { sd.lat = +(+q.lat).toFixed(7); sd.lon = +(+q.lon).toFixed(7) } // GPS d'origine conservé (WGS84), converti dès que le repère du projet est géoréférencé
      if (ok(q.lat) && ok(q.lon) && !ok(sd.x) && !ok(sd.y)) {
        const xy = lonLatToCrs(ctx.crs || 'local', q.lon, q.lat)
        if (xy) { sd.x = +xy[0].toFixed(ctx.crs === 'wgs84' ? 6 : 2); sd.y = +xy[1].toFixed(ctx.crs === 'wgs84' ? 6 : 2); rep.pos++ } else rep.loc++
      }
      if (ok(q.alt) && !ok(sd.zt)) { sd.zt = q.alt; rep.alt++ }
      const I: any = q.info || {}
      sd.meta = sd.meta || {}
      let n = 0
      ;([['machine', I.machine], ['chantier', I.chantier], ['contrat', I.contrat], ...(main ? [['debut', I.debut], ['fin', I.fin]] : [])] as [string, string][]).forEach(([k, v]) => { if (v && !sd.meta[k]) { sd.meta[k] = v; n++ } })
      const ob = [I.chantier ? 'Chantier ' + I.chantier : '', I.contrat ? 'Contrat ' + I.contrat : ''].filter(Boolean).join(' · ')
      if (ob && !sd.meta.obs) { sd.meta.obs = ob; n++ }
      if (n) rep.meta++
    }
    plan.filter((en) => en.kind === 'f' && en.status !== 'ign').sort((x, y) => ((y.ro === 'ess') as any) - ((x.ro === 'ess') as any)).forEach((en) => {
      const sd = sdOfName(en.nm)
      if (!sd) { rep.ign++; return }
      const q: ForageFile = G.find((g) => g.t === 'f' && 'f' + g.k + '.0' === en.id)!.q
      if (en.ro === 'ess') {
        if (q.bilan?.length) bilans.push({ sondage: sd.name, rows: q.bilan, fname: q.fname })
        if (q.outil && !sd.outil) { const o = outilOf(q.outil); if (o.k) sd.outil = { k: o.k, d: o.d }; else { sd.meta = sd.meta || {}; if (!sd.meta.outil) sd.meta.outil = q.outil; if (o.d && !sd.meta.diam) sd.meta.diam = o.d } }
        if (q.pdg?.length) { // pénétromètre dynamique : un essai « pdg » (Nd10 par tranche de 10 cm)
          const { e, isNew } = getE(sd, 'pdg', 0), same = !q.rows.length && en.same
          if (isNew || !same) { e.brut = pdgBrut(q); e.com = `Import ${q.fname}${q.date ? ' · ' + q.date : ''}${q.info?.machine ? ' · machine ' + q.info.machine : ''}` }
          touch(e); rep[isNew ? 'new' : 'rep']++
        }
        if (!q.rows.length) { forageInfo(sd, q, true); return } // export sans enregistrement : en-tête et bilan seulement
        const { e, isNew } = getE(sd, 'forage', 0)
        if (q.tiges) e.tiges = q.tiges.slice()
        if (isNew || !en.same) { e.brut = q.rows.slice() as any; e.com = `Import ${q.fname}${q.date ? ' · ' + q.date : ''}` }
        touch(e); rep[isNew ? 'new' : 'rep']++; rep.forage++
        forageInfo(sd, q, true)
        { const I: any = q.info || {}; if (isNew || !en.same) e.com += (ok(I.longueur) ? ' · longueur ' + fx(I.longueur, 2) + ' m' : '') + (I.machine ? ' · machine ' + I.machine : '') }
        return
      }
      const { e } = getE(sd, 'forage', 0)
      e.etal = e.etal || {}
      const had = !!e.etal[en.ro]
      e.etal[en.ro] = { fname: q.fname, name: q.sd, date: q.date, rows: q.rows.slice() }
      /* valeurs d'étalonnage à vide = médiane de l'enregistrement (hors les 5 premiers cm, régime transitoire), sans écraser une valeur saisie à la main */
      const mdn = (k: string) => { const v = q.rows.filter((r: any) => r.z >= 0.1 && ok(r[k])).map((r: any) => r[k] as number).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null }
      ;['VIA', 'PO', 'CR', 'PI'].forEach((k) => { const f = 'c' + k + en.ro, m = mdn(k); if (m !== null && (!ok(e.par[f]) || had)) e.par[f] = +m.toFixed(k === 'VIA' ? 0 : 2) })
      forageInfo(sd, q, false); touch(e); rep.etal++
    })
    const calSondeId: string | null = rep.cal && !first ? (made.get(F.so_l0) || {}).id || null : null
    const nE = rep.new + rep.rep
    const message = `${nE} essai(s) importé(s) (${rep.new} nouveau(x), ${rep.rep} remplacé(s)${rep.keep ? ', bornes manuelles conservées sur ' + rep.keep : ''}${rep.reset ? ', remises en automatique sur ' + rep.reset : ''})${rep.ign ? ', ' + rep.ign + ' ignoré(s)' : ''}${rep.cal ? ', ' + rep.cal + ' calibrage(s) ' + (lims[0] ? xt(lims[0].fname) : '.lim') : ''}${rep.etal ? ', ' + rep.etal + ' étalonnage(s) de forage' : ''}${rep.meta ? ', machine et dates reprises pour ' + rep.meta + ' sondage(s)' : ''}${rep.pos ? ', position GPS reprise pour ' + rep.pos + ' sondage(s)' : ''}${rep.loc ? ', position GPS non reprise (repère du projet local : choisir Lambert-93 dans Sondages)' : ''}${rep.alt ? ', altitude reprise pour ' + rep.alt + ' sondage(s)' : ''}${rep.sondes ? ', ' + rep.sondes + ' sonde(s) créée(s)' : ''}${rep.sd.length ? ', sondage(s) créé(s) : ' + rep.sd.join(', ') : ''}.`
    return { rep, bilans, first, calSondeId, sondages: ctx.sondages, essais: ctx.essais, sondes: ctx.sondes, message }
  })
}
