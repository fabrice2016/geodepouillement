/**
 * PV de laboratoire (PDF) : reconnaissance du type d'essai (granulométrie, Atterberg, retrait, VBS, fiche d'identification GTR, cisaillement à la boîte),
 * lecture des valeurs, essais proposés avec contrôles croisés, plan d'import et application. Porté à l'identique de l'ancien moteur.
 */
import { ok, uid } from '../geocore'
import type { PvLine } from '@/lib/pdfText'
import type { Project, Sondage } from '../types'
import { CAT, engine, engineProject, withWorkingDep, type Essai } from './api'
import { ctxOf, findEssai, findSd, type ImportCtx } from './devImport'
import { fx, num } from './devices'

type L = PvLine
const pvN = (s: unknown): number | null => { const m = /^(-?\d+(?:[.,]\d+)?)\s*%?$/.exec(String(s).trim()); return m ? +m[1].replace(',', '.') : null }
const pvNorm = (s: unknown) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const pvTxt = (l: { items: { s: string }[] }) => l.items.map((i) => i.s).join(' ')
const numAfter = (l: L, i: number) => { for (let j = i + 1; j < l.items.length; j++) { const v = pvN(l.items[j].s); if (v !== null) return v } return null }
const pvFind = (Ls: L[], re: RegExp) => { for (const l of Ls) for (let i = 0; i < l.items.length; i++) if (re.test(pvNorm(l.items[i].s))) return { l, i }; return null }
const pvVal = (Ls: L[], re: RegExp) => { for (const l of Ls) for (let i = 0; i < l.items.length; i++) if (re.test(pvNorm(l.items[i].s))) { const v = numAfter(l, i); if (v !== null) return v } return null }
const pvStr = (Ls: L[], re: RegExp) => { const f = pvFind(Ls, re); if (!f) return ''; const o: string[] = []; for (let j = f.i + 1; j < f.l.items.length; j++) { const s = f.l.items[j].s; if (/:\s*$/.test(s)) break; o.push(s) } return o.join(' ').trim() }
const pvRange = (s: unknown): [number, number] | null => { const m = /(\d+(?:[.,]\d+)?)\s*(?:-|–|à)\s*(\d+(?:[.,]\d+)?)/.exec(String(s || '')); if (m) return [+m[1].replace(',', '.'), +m[2].replace(',', '.')]; const v = pvN(String(s || '').trim()); return v === null ? null : [v, v] }
const pvRowNums = (Ls: L[], re: RegExp) => { for (const l of Ls) for (let i = 0; i < l.items.length; i++) if (re.test(pvNorm(l.items[i].s))) { const a = l.items.slice(i + 1).map((x) => pvN(x.s)).filter((v): v is number => v !== null); if (a.length >= 2) return a } return [] as number[] }

export type PvKind = 'cis' | 'ret' | 'att' | 'gra' | 'fic' | 'vbs' | 'ipi' | 'unk'
export function pvKind(Ls: L[]): PvKind {
  const t = pvNorm(Ls.slice(0, 7).map(pvTxt).join(' '))
  return /indice portant immediat/.test(t) ? 'ipi' : /cisaillement/.test(t) ? 'cis' : /limite de retrait/.test(t) ? 'ret' : /limites d.atterberg/.test(t) ? 'att' : /analyse granulom/.test(t) ? 'gra' : /fiche d.identification|classification des sols/.test(t) ? 'fic' : /bleu de methylene|\bvbs\b/.test(t) ? 'vbs' : 'unk'
}
export interface PvHeader { dossier: string; chantier: string; site: string; client: string; recep: string; dateEssais: string; sondage: string; zEch: [number, number] | null; zPrel: [number, number] | null; T: number | null; desc: string }
export function pvHeader(Ls: L[]): PvHeader {
  const h: PvHeader = { dossier: pvStr(Ls, /^dossier/), chantier: pvStr(Ls, /^chantier/), site: pvStr(Ls, /^site/), client: pvStr(Ls, /^client/).replace(/\s*Matériau.*$/, ''), recep: pvStr(Ls, /^reception/), dateEssais: pvStr(Ls, /^date des essais/), sondage: pvStr(Ls, /^sondage/),
    zEch: pvRange(pvStr(Ls, /^prof\.?\s*echan/)), zPrel: pvRange(pvStr(Ls, /^prof\.?\s*prel/)), T: null, desc: '' }
  const t = /(\d+)/.exec(pvStr(Ls, /^temperature/))
  if (t) h.T = +t[1]
  const lab = pvFind(Ls, /^description visuelle/), rc = pvFind(Ls, /^reception/), pr = pvFind(Ls, /^prof\.?\s*prel/)
  if (lab) {
    const x0 = lab.l.items[lab.i].x + 60, yTop = pr ? pr.l.y : lab.l.y + 40, yBot = rc ? rc.l.y - 8 : lab.l.y - 40
    h.desc = Ls.filter((l) => l.y < yTop - 1 && l.y >= yBot).map((l) => l.items.filter((i) => i.x >= x0).map((i) => i.s).join(' ')).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
  }
  return h
}
function pvGranulo(Ls: L[]) {
  const f = pvFind(Ls, /^passants$/), xmax = f ? f.l.items[f.i].x + 50 : 160, yh = f ? f.l.y : Infinity, rows: { d: number; pas: number }[] = []
  Ls.forEach((l) => { if (l.y >= yh) return; const a = l.items.filter((i) => i.x < xmax); if (a.length < 2) return; const d = pvN(a[0].s), p = pvN(a[1].s); if (d !== null && p !== null && d > 0 && p >= 0 && p <= 100 && !rows.some((r) => r.d === d)) rows.push({ d, pas: p }) })
  return { rows, dmax: pvVal(Ls, /^dmax/), lmax: pvVal(Ls, /^lmax/), w: pvVal(Ls, /^w \(%\)/), d10: pvVal(Ls, /^d\s?10\b/), d30: pvVal(Ls, /^d\s?30\b/), d60: pvVal(Ls, /^d\s?60\b/), cu: pvVal(Ls, /^cu\b/), cc: pvVal(Ls, /^cc\b/), date: '' }
}
function pvAtterberg(Ls: L[]) {
  const pen = pvRowNums(Ls, /^enfoncement \(mm\)$/), w = pvRowNums(Ls, /^teneur en eau, w \(%\)$/), wps: number[] = []
  Ls.forEach((l) => { if (l.items[0] && /^w\s*=$/.test(l.items[0].s)) { const v = numAfter(l, 0); if (v !== null) wps.push(v) } })
  const rows = pen.map((p, i) => ({ pen: p, w: w[i] })).filter((r) => r.w != null && r.w !== undefined)
  return { rows, wps, wL: pvVal(Ls, /^limite de liquidite\s*:/), wP: pvVal(Ls, /^limite de plasticite\s*:/), IP: pvVal(Ls, /^indice de plasticite/), IC: pvVal(Ls, /^indice de consistance/), wn: pvVal(Ls, /^teneur en eau du sol/), date: '' }
}
/** Indice portant immédiat (NF P 94-078) : mode de compactage, ρd et w de confection, relevé effort – enfoncement, IPI */
function pvIpi(Ls: L[]) {
  const pen = pvRowNums(Ls, /^enfoncement \(mm\)$/), F = pvRowNums(Ls, /^effort en \(kn\)$/)
  const rows = pen.map((p, i) => ({ pen: p, F: F[i] })).filter((r) => r.F != null && r.F !== undefined)
  const after = (re: RegExp) => { for (const l of Ls) { const t = pvNorm(pvTxt(l)); if (re.test(t)) { const m = /=\s*(-?\d+(?:[.,]\d+)?)/.exec(t.replace(/\s+/g, ' ')); if (m) return +m[1].replace(',', '.') } } return null }
  const mode = (() => { const f = pvFind(Ls, /^mode de compactage/); if (!f) return ''; const t = f.l.items.slice(f.i + 1).map((i) => i.s).join(' ').trim(); return /^[A-Za-z]{2,5}$/.test(t) ? t.toUpperCase() : '' })()
  const ipi = (() => { for (const l of Ls) { const i = l.items.findIndex((q) => /^ipi\s*=?$/i.test(q.s.trim())); if (i >= 0) { const v = numAfter(l, i); if (v !== null) return v } } return null })()
  return { rows, mode, rhod: after(/densite seche/), w: after(/teneur en eau de confection/), ipi, i25: pvVal(Ls, /^ipi - 2,5/), i50: pvVal(Ls, /^ipi - 5 /), date: '' }
}
function pvRetrait(Ls: L[]) { let wR: number | null = null; Ls.forEach((l) => { const it = l.items.map((i) => i.s); if (it[0] === 'w' && it.includes('(%)') && !it.includes('Ri')) { const v = numAfter(l, it.indexOf('(%)')); if (v !== null) wR = v } }); return { wR, date: '' } }
function pvVbs(Ls: L[]) {
  const f = pvFind(Ls, /^vbs$/)
  if (!f) return { vbs: null as number | null, date: '' }
  const x = f.l.items[f.i].x
  for (const l of Ls) { if (l.y >= f.l.y) continue; const i = l.items.find((q) => Math.abs(q.x - x) <= 30 && pvN(q.s) !== null); if (i) return { vbs: pvN(i.s), date: '' } }
  return { vbs: null, date: '' }
}
function pvFiche(Ls: L[]) {
  const o = { ip: pvVal(Ls, /^indice de plasticite ip/), wn: pvVal(Ls, /^teneur en eau wn/), ic: pvVal(Ls, /^indice de consistance ic/), cu: null as number | string | null, cls: '', etat: '', lib: '' }
  // Cu de la fiche (« > 6 » quand le laboratoire ne donne qu'une borne) : nombre, sinon texte conservé tel quel
  const fc = pvFind(Ls, /coefficient d.uniformite/)
  if (fc) { const v = fc.l.items.slice(fc.i + 1).map((i) => i.s.trim()).filter((t) => /^[<>≤≥]?\s*\d+(?:[.,]\d+)?$/.test(t)).pop(); if (v) o.cu = pvN(v) ?? v.replace(/\s+/g, ' ') }
  const k = Ls.findIndex((l) => /classe du sol/.test(pvNorm(pvTxt(l))))
  if (k >= 0) Ls.slice(k + 1, k + 5).forEach((l) => l.items.forEach((i, n) => { const cm = !o.cls ? /^([A-Z]{1,2}\d{1,2}(?:[A-Z]\d{1,2})?[a-z]?)(?:\s+([a-z]{1,3}))?$/.exec(i.s.trim()) : null // « G1 », « F2 th », « VC2G1 ins »
      if (cm) { o.cls = cm[1]; const nx = l.items[n + 1]; if (cm[2]) o.etat = cm[2]; else if (nx && /^[a-z]{1,3}$/.test(nx.s)) o.etat = nx.s } else if (!o.lib && /^[A-Z]{1,2}\d{1,2}[a-z]?_/.test(i.s)) o.lib = i.s.replace(/^[^_]*_/, '') }))
  return o
}
function pvCis(Ls: L[]) {
  const sp: { n: number | null; sig: number | null; tp: number | null; dlp: number | null; tf: number | null; dlf: number | null }[] = []
  const o: any = { sp, cp: null, phip: null, cf: null, phif: null, sv0: null, vit: null, h: pvVal(Ls, /^hauteur/), larg: pvVal(Ls, /^largeur/), date: '', T: null }
  Ls.forEach((l) => {
    const a = l.items.map((i) => pvN(i.s))
    if (l.items.length >= 12 && a[0] !== null && Number.isInteger(a[0]) && a.filter((v) => v !== null).length >= 12) { const v = a; sp.push({ n: v[0], sig: v[9], tp: v[10], dlp: v[11], tf: v[12], dlf: v[13] }) }
    l.items.forEach((i, n) => {
      if (/^[ФφΦϕ]'?$|^c'$/.test(i.s) && l.items[n + 1] && /^[pf]$/.test(l.items[n + 1].s)) { const v = numAfter(l, n + 1), k = (i.s === "c'" ? 'c' : 'phi') + l.items[n + 1].s; if (v !== null) o[k] = v }
      if (i.s === "σ'" && l.items[n + 1] && /^v0$/i.test(l.items[n + 1].s)) o.sv0 = numAfter(l, n + 1)
      if (/m\/min$/.test(i.s) && n > 0 && pvN(l.items[n - 1].s) !== null) o.vit = pvN(l.items[n - 1].s)
    })
  })
  return o
}

export interface PvSample { fname: string; h: PvHeader; d: { fic?: any; gra?: any; att?: any; attT?: number; ret?: any; vbs?: any; cis?: any; ipi?: any }; kinds: PvKind[] }
export interface PvDoc { samples: PvSample[]; unk: string[]; fname: string }
/** Lit un PV : chaque page est rattachée à un échantillon (sondage + profondeur de prélèvement) ; les pages non reconnues sont listées */
export function parseLabPV(pages: L[][], fname: string): PvDoc {
  const S2 = new Map<string, PvSample>(), unk: string[] = []
  pages.forEach((Ls, pi) => {
    const kind = pvKind(Ls), h = pvHeader(Ls)
    if (kind === 'unk' || !h.sondage) { unk.push(`page ${pi + 1}${kind === 'unk' ? ' : ' + pvTxt(Ls[0] || { items: [] }).slice(0, 60) : ' : sondage non lu'}`); return }
    const zr = h.zPrel || h.zEch, k = h.sondage.toLowerCase() + '|' + (zr ? zr.join('-') : '?')
    if (!S2.has(k)) S2.set(k, { fname, h, d: {}, kinds: [] })
    const s = S2.get(k)!
    s.kinds.push(kind)
    if (kind === 'fic') s.d.fic = pvFiche(Ls)
    else if (kind === 'gra') { s.d.gra = pvGranulo(Ls); s.d.gra.date = h.dateEssais }
    else if (kind === 'att') { s.d.att = pvAtterberg(Ls); s.d.att.date = h.dateEssais; if (h.T) s.d.attT = h.T }
    else if (kind === 'ret') { s.d.ret = pvRetrait(Ls); s.d.ret.date = h.dateEssais }
    else if (kind === 'vbs') { s.d.vbs = pvVbs(Ls); s.d.vbs.date = h.dateEssais }
    else if (kind === 'ipi') { s.d.ipi = pvIpi(Ls); s.d.ipi.date = h.dateEssais }
    else if (kind === 'cis') { s.d.cis = pvCis(Ls); s.d.cis.date = h.dateEssais; s.d.cis.T = h.T }
    if (!s.h.desc && h.desc) s.h.desc = h.desc
    if (h.T && !s.h.T) s.h.T = h.T
  })
  return { samples: [...S2.values()], unk, fname }
}
export const pvZ = (h: PvHeader) => { const r = h.zPrel || h.zEch; return r ? +(((r[0] + r[1]) / 2).toFixed(3)) : null }
const sameRows = (a: any, b: any) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r: any, i: number) => Object.keys(b[i]).every((k) => { const x = r[k], y = b[i][k]; return ok(x) || ok(y) ? ok(x) && ok(y) && Math.abs(x - y) < 1e-9 : (x == null ? null : x) === (y == null ? null : y) }))

/** Recalcul d'un essai temporaire (valeurs du PV → sorties de l'application) */
function makeCalcTmp(project: Project) {
  return (key: string, par: Record<string, any>, brut: any[]): Record<string, number | null> => {
    try {
      const C = CAT[key], e: any = { id: 'tmp', key, par: {}, brut, calib: {}, bornes: { auto: true }, p0: { mode: 'calc', val: null } }
      C.champs.forEach((c) => { e.par[c.k] = c.def })
      Object.assign(e.par, par)
      return engine.METHODES[key].calc(e, { proj: engineProject(project), sd: null }).out || {}
    } catch { return {} }
  }
}

export interface PvCand { key: string; label: string; par: Record<string, any>; brut: any[]; cks: { l: string; t: string; mm?: boolean }[]; com: string; lu: string; out: Record<string, number | null>
  /** valeurs imprimées dans le PV (conservées telles quelles : le calcul ne sert que pour ce qui n'y figure pas) */
  pvLu?: Record<string, number | string>
  /** sorties de l'essai remplacées par la valeur du PV quand elle diffère du calcul */
  ovr?: Record<string, number>
  suggest?: { sn: number[]; motif: string } | null }
/** Essais proposés pour un échantillon, avec les contrôles croisés entre les valeurs du PV et le recalcul de l'application */
export function labCandidates(s: PvSample, project: Project): PvCand[] {
  const calcTmp = makeCalcTmp(project), linreg = engine.linreg
  const d = s.d, c: PvCand[] = []
  const com = (x: string, date?: string) => `Import PV ${s.fname} · dossier ${s.h.dossier || '?'} · réception ${s.h.recep || '?'}${date ? ' · essai du ' + date : ''}${x ? ' · ' + x : ''}`.replace(/\|/g, '/')
  const wCands = [d.fic && d.fic.wn, d.gra && d.gra.w, d.att && d.att.wn].filter(ok) as number[], wn = wCands.length ? wCands[0] : null
  if ((d.gra && d.gra.rows.length >= 3) || (d.vbs && ok(d.vbs.vbs))) {
    const rows: { d: number; pas: number }[] = d.gra ? d.gra.rows.map((r: any) => ({ d: r.d, pas: r.pas })) : [], par: Record<string, any> = { vbs: d.vbs && ok(d.vbs.vbs) ? d.vbs.vbs : null, ...(d.gra && ok(d.gra.dmax) ? { dmax: d.gra.dmax } : {}), ...(d.fic && d.fic.cls ? { clsPv: d.fic.cls + (d.fic.etat ? ' ' + d.fic.etat : '') } : {}) }, o = rows.length >= 3 ? calcTmp('granulo', par, rows) : {}, cks: PvCand['cks'] = []
    for (let i = 1; i < rows.length; i++) if (rows[i].d < rows[i - 1].d && rows[i].pas > rows[i - 1].pas + 0.05) { cks.push({ l: 'warn', t: `Passant qui augmente quand le tamis diminue (${fx(rows[i - 1].d, 3)} → ${fx(rows[i].d, 3)} mm).` }); break }
    if (rows.length && rows.length < 8) cks.push({ l: 'info', t: `${rows.length} tamis seulement.` })
    c.push({ key: 'granulo', label: 'Granulométrie', par, brut: rows, cks, com: com((d.fic && d.fic.cls ? 'classe GTR du PV : ' + d.fic.cls + (d.fic.etat ? ' ' + d.fic.etat : '') + (d.fic.lib ? ' (' + d.fic.lib + ')' : '') : '') + (d.gra && ok(d.gra.dmax) ? ' · Dmax ' + fx(d.gra.dmax, 1) + ' mm' : ''), (d.gra || d.vbs).date),
      pvLu: compact({ lmax: d.gra && d.gra.lmax, d10: d.gra && d.gra.d10, d30: d.gra && d.gra.d30, d60: d.gra && d.gra.d60, cu: d.gra && ok(d.gra.cu) ? d.gra.cu : d.fic && d.fic.cu, cc: d.gra && d.gra.cc, ip: d.fic && d.fic.ip, wn: d.fic && d.fic.wn, ic: d.fic && d.fic.ic }), // Dmax et classe GTR : dans par (dmax, clsPv)
      lu: [rows.length ? `${rows.length} tamis, de ${fx(rows[0].d, rows[0].d < 1 ? 3 : 0)} à ${fx(rows[rows.length - 1].d, 3)} mm` : null, rows.length ? `${fx(rows[rows.length - 1].pas, 1)} % à ${fx(rows[rows.length - 1].d * 1000, 0)} µm` : null, ok(par.vbs) ? `VBS ${fx(par.vbs, 2)}` : null].filter(Boolean).join(' · '), out: o })
  }
  const a = d.att, rt = d.ret && ok(d.ret.wR) ? d.ret.wR : null
  if ((a && (a.rows.length >= 3 || ok(a.wL))) || rt !== null) {
    const par: Record<string, any> = { meth: 'cone' }, cks: PvCand['cks'] = [], rows = a ? a.rows : []
    if (a && a.wps[0] !== undefined) par.wp1 = a.wps[0]
    if (a && a.wps[1] !== undefined) par.wp2 = a.wps[1]
    if (!ok(par.wp1) && a && ok(a.wP)) par.wp1 = a.wP
    if (rt !== null) par.wS = rt
    const lu: string[] = []
    let reg: any = null
    if (a && rows.length >= 3) {
      reg = linreg(rows.map((r: any) => r.pen), rows.map((r: any) => r.w))
      if (reg && ok(a.wL)) { const best = [17, 20].map((p) => ({ p, e: Math.abs(reg.a + reg.b * p - a.wL) })).sort((x, y) => x.e - y.e)[0]; if (best.e <= 0.3) par.penL = best.p; else cks.push({ l: 'warn', t: `wL du PV (${fx(a.wL, 1)} %) ne correspond ni à la lecture à 17 mm (${fx(reg.a + reg.b * 17, 1)}) ni à 20 mm (${fx(reg.a + reg.b * 20, 1)}) : vérifier.` }) }
    } else if (a && ok(a.wL)) { par.meth = 'direct'; par.wLd = a.wL }
    const o = calcTmp('atterberg', par, rows)
    const ovr = a ? ovrOf(o, { wL: a.wL, wP: a.wP, IP: a.IP }) : {}
    if (a && ok(a.wL) && ok(o.wL) && Math.abs(o.wL - a.wL) > 0.3) cks.push({ l: 'warn', t: `wL recalculée ${fx(o.wL, 1)} % ≠ ${fx(a.wL, 1)} % du PV : valeur du PV retenue.` })
    if (a && ok(a.IP) && ok(o.IP) && Math.abs(o.IP - a.IP) > 0.3) cks.push({ l: 'warn', t: `IP recalculé ${fx(o.IP, 1)} ≠ ${fx(a.IP, 1)} du PV : valeur du PV retenue.` })
    if (a && ok(a.wP) && ok(o.wP) && Math.abs(o.wP - a.wP) > 0.3) cks.push({ l: 'warn', t: `wP recalculée ${fx(o.wP, 1)} % ≠ ${fx(a.wP, 1)} % du PV : valeur du PV retenue.` })
    if (a && ok(a.IC) && ok(o.wL) && ok(o.IP) && ok(wn) && o.IP > 0 && Math.abs((o.wL - wn) / o.IP - a.IC) > 0.03) cks.push({ l: 'warn', t: `Ic recalculé ${fx((o.wL - wn) / o.IP, 2)} ≠ ${fx(a.IC, 2)} du PV.` })
    if (a && a.wps.length === 2 && Math.abs(a.wps[0] - a.wps[1]) > 1) cks.push({ l: 'info', t: `Les deux déterminations de wP diffèrent de ${fx(Math.abs(a.wps[0] - a.wps[1]), 1)} point.` })
    if (a && rows.length) lu.push(`${rows.length} points au cône`)
    if (a && ok(a.wL)) lu.push(`wL ${fx(a.wL, 1)} %${ok(par.penL) ? ' (lue à ' + par.penL + ' mm)' : ''}`)
    if (a && ok(a.wP)) lu.push(`wP ${fx(a.wP, 1)} %`)
    if (a && ok(a.IP)) lu.push(`IP ${fx(a.IP, 1)}`)
    if (rt !== null) lu.push(`wR (retrait) ${fx(rt, 1)} %`)
    c.push({ key: 'atterberg', label: 'Limites d\'Atterberg', par, brut: rows, cks, ovr, pvLu: compact({ ic: a && a.IC, wn: a && a.wn, wR: rt }), lu: lu.join(' · '), out: o, com: com(rt !== null ? `limite de retrait wR = ${fx(rt, 1)} % (XP P 94-060-1), reportée en wS` : '', (a || d.ret).date) })
  }
  if (ok(wn)) {
    const T = s.h.T || d.attT || null, par: Record<string, any> = { wd: wn }
    if (ok(T)) { par.T = T; par.sol = T <= 60 ? 'organique' : 'normal' }
    const cks: PvCand['cks'] = []
    if (wCands.some((v) => Math.abs(v - (wn as number)) > 0.15)) cks.push({ l: 'warn', t: 'Teneurs en eau différentes d\'une page à l\'autre du PV : ' + wCands.map((v) => fx(v, 1)).join(' / ') + ' %.' })
    c.push({ key: 'w', label: 'Teneur en eau', par, brut: [], cks, lu: `w ${fx(wn, 1)} %${ok(T) ? ' · étuve ' + T + ' °C' : ''}`, out: calcTmp('w', par, []), com: com('', (d.gra || d.att || ({} as any)).date) })
  }
  if (d.ipi && d.ipi.rows.length >= 3) {
    const x = d.ipi, cks: PvCand['cks'] = [], base: Record<string, any> = { type: 'IPI', meth: 'courbe' }
    // la correction d'origine automatique n'est pas toujours celle du laboratoire : on retient le réglage qui retrouve l'IPI du PV
    const oa = calcTmp('cbr', { ...base, corr: 'auto' }, x.rows), on = calcTmp('cbr', { ...base, corr: 'non' }, x.rows)
    const dA = ok(x.ipi) && ok(oa.IPI) ? Math.abs((oa.IPI as number) - x.ipi) : null, dN = ok(x.ipi) && ok(on.IPI) ? Math.abs((on.IPI as number) - x.ipi) : null
    const corr = dN !== null && (dA === null || dN < dA) ? 'non' : 'auto', par = { ...base, corr }, o = corr === 'non' ? on : oa
    if (ok(x.ipi) && ok(o.IPI) && Math.abs((o.IPI as number) - x.ipi) > 1) cks.push({ l: 'warn', t: `IPI recalculé ${fx(o.IPI, 1)} ≠ ${fx(x.ipi, 0)} du PV : valeur du PV retenue.` })
    if (x.rows.length < 6) cks.push({ l: 'info', t: `${x.rows.length} points seulement sur la courbe effort – enfoncement.` })
    c.push({ key: 'cbr', label: 'IPI (indice portant immédiat)', par, brut: x.rows, cks, out: o, ovr: ovrOf(o, { IPI: x.ipi }), pvLu: compact({ ipi: x.ipi, i25: x.i25, i50: x.i50, rhod: x.rhod, wConf: x.w, mode: x.mode }),
      lu: [`${x.rows.length} points effort – enfoncement`, ok(x.ipi) ? `IPI ${fx(x.ipi, 0)} %` : null, ok(x.i25) && ok(x.i50) ? `I(2,5) ${fx(x.i25, 0)} · I(5) ${fx(x.i50, 0)}` : null].filter(Boolean).join(' · '),
      com: com([x.mode ? 'compactage ' + x.mode : '', ok(x.rhod) ? 'ρd ' + fx(x.rhod, 3) + ' Mg/m³' : '', ok(x.w) ? 'w de confection ' + fx(x.w, 1) + ' %' : ''].filter(Boolean).join(', '), x.date) })
  }
  if (d.cis && d.cis.sp.length) {
    const x = d.cis, rows = x.sp.filter((q: any) => ok(q.sig) && ok(q.tp)).map((q: any) => ({ sn: q.sig, tau: q.tp })), o = calcTmp('boite', {}, rows), cks: PvCand['cks'] = []
    if (rows.length < 3) cks.push({ l: 'warn', t: `${rows.length} éprouvette(s) : 3 au minimum pour la droite de rupture.` })
    const dc = ok(x.cp) && ok(o.c) && Math.abs((o.c as number) - x.cp) > 1.5, dp = ok(x.phip) && ok(o.phi) && Math.abs((o.phi as number) - x.phip) > 1
    let suggest: PvCand['suggest'] = null
    if (dc || dp) { // l'écart vient-il d'une éprouvette écartée par le laboratoire ?
      let why = ''
      const n = rows.length
      for (let m = 1; m < (1 << n) - 1 && !suggest; m++) {
        const sub = rows.filter((_: any, i: number) => m & (1 << i))
        if (sub.length < 2 || sub.length === n) continue
        const r = linreg(sub.map((q: any) => q.sn), sub.map((q: any) => q.tau))
        if (r && Math.abs(r.a - x.cp) <= 1 && Math.abs(Math.atan(r.b) * 180 / Math.PI - x.phip) <= 1) {
          const gone = rows.filter((q: any) => !sub.includes(q)).map((q: any) => q.sn)
          suggest = { sn: gone, motif: `Exclusion déduite du PV ${s.fname} : sa droite de pic (c' ${fx(x.cp, 0)} kPa, φ' ${fx(x.phip, 0)}°) ne correspond qu'aux éprouvettes σ' = ${sub.map((q: any) => fx(q.sn, 0)).join(' et ')} kPa ; motif non indiqué par le laboratoire, à confirmer.` }
          why = ` Le PV correspond à un ajustement sur σ' = ${sub.map((q: any) => fx(q.sn, 0)).join(' et ')} kPa seulement (éprouvette σ' = ${gone.map((v: number) => fx(v, 0)).join(', ')} kPa écartée ?) : cochez « reprendre l'exclusion » pour l'appliquer avec son motif.`
        }
      }
      cks.push({ l: 'warn', mm: true, t: `Droite de pic recalculée : c' ${fx(o.c, 1)} kPa, φ' ${fx(o.phi, 1)}° ; PV : c' ${fx(x.cp, 0)} kPa, φ' ${fx(x.phip, 0)}°.${why}` })
    }
    if (ok(o.c) && (o.c as number) < 0) cks.push({ l: 'info', t: 'c\' négative.' })
    c.push({ key: 'boite', label: 'Cisaillement à la boîte (CD, pic)', par: {}, brut: rows, cks, suggest, pvLu: compact({ cp: x.cp, phip: x.phip, cf: x.cf, phif: x.phif, sv0: x.sv0, vit: x.vit }), ovr: ovrOf(o, { c: x.cp, phi: x.phip }), lu: [`${rows.length} éprouvettes (σ' ${rows.map((r: any) => fx(r.sn, 0)).join(' / ')} kPa)`, ok(x.cp) ? `c'p ${fx(x.cp, 0)} kPa` : null, ok(x.phip) ? `φ'p ${fx(x.phip, 0)}°` : null].filter(Boolean).join(' · '), out: o,
      com: com(`résistance finale : c'f = ${ok(x.cf) ? fx(x.cf, 0) : '?'} kPa, φ'f = ${ok(x.phif) ? fx(x.phif, 0) : '?'}° · σ'v0 ${ok(x.sv0) ? fx(x.sv0, 0) + ' kPa' : '?'} · vitesse ${ok(x.vit) ? fx(x.vit, 0) + ' µm/min' : '?'}`, x.date) })
  }
  return c
}
const compact = (o: Record<string, any>) => { const r: Record<string, any> = {}; Object.keys(o).forEach((k) => { const v = o[k]; if (typeof v === 'string' ? v !== '' : ok(v)) r[k] = v }); return r }
/** Sorties que le PV donne : la valeur du PV est retenue dès qu'elle diffère du calcul (le calcul ne sert que pour ce que le PV ne donne pas) */
const ovrOf = (out: Record<string, number | null>, pv: Record<string, number | null | undefined>) => {
  const r: Record<string, number> = {}
  Object.keys(pv).forEach((k) => { const v = pv[k]; if (ok(v) && (!ok(out[k]) || Math.abs((out[k] as number) - (v as number)) > 1e-6)) r[k] = v as number })
  return r
}
const labCom = (old: unknown, line: string) => { const base = String(old || '').replace(/(?:^|\s*\|\s*)Import PV [^|]*$/, '').trim(); return base ? base + ' | ' + line : line }

/* ---------- plan d'import ---------- */
export interface LabGroup { s: PvSample; cand: PvCand[]; z: number | null; pv: PvDoc }
export interface LabModel { G: LabGroup[]; bad: string[]; unk: string[] }
export function prepareLabImport(pvs: PvDoc[], bad: string[], project: Project): LabModel {
  const G: LabGroup[] = []
  pvs.forEach((pv) => pv.samples.forEach((s) => { G.push({ s, cand: labCandidates(s, project), z: pvZ(s.h), pv }) }))
  return { G, bad, unk: pvs.filter((p) => p.unk.length).map((p) => `${p.fname} : ${p.unk.join(' ; ')}`) }
}
/** Valeurs du formulaire : `sd_{g}` (sondage), `z_{g}` (profondeur, virgule ou point), `exc_{g}` (reprendre l'exclusion), `cr` (créer les sondages inconnus) */
export type LabForm = Record<string, any>
export const defaultLabForm = (M: LabModel): LabForm => {
  const F: LabForm = { cr: true }
  M.G.forEach((g, gi) => { F['sd_' + gi] = g.s.h.sondage; F['z_' + gi] = g.z == null ? '' : String(g.z).replace('.', ',') })
  return F
}
export function buildLabPlan(M: LabModel, F: LabForm, project: Project, ctx: ImportCtx = ctxOf(project)): any[] {
  const calcTmp = makeCalcTmp(project), cr = !!F.cr, out: any[] = []
  M.G.forEach((g, gi) => g.cand.forEach((c, n) => {
    const nm = String(F['sd_' + gi] == null ? g.s.h.sondage : F['sd_' + gi]).trim(), z = num(F['z_' + gi])
    const en: any = Object.assign({ id: gi + '.' + n, g: gi, nm, z, status: 'new', note: '', same: false, cks: c.cks.slice(), brut: c.brut, out: c.out, ovr: c.ovr ?? {} }, { c })
    if (c.suggest && F['exc_' + gi]) {
      en.brut = c.brut.map((r) => (c.suggest!.sn.includes(r.sn) ? Object.assign({}, r, { excl: true, motif: c.suggest!.motif }) : r)); en.out = calcTmp('boite', {}, en.brut); en.cks = en.cks.filter((k: any) => !k.mm); en.ovr = ovrOf(en.out, { c: c.pvLu?.cp as number, phi: c.pvLu?.phip as number })
      en.cks.push({ l: 'info', t: `Exclusion reprise du PV, avec son motif : c' ${fx(en.out.c, 1)} kPa, φ' ${fx(en.out.phi, 1)}° (2 éprouvettes retenues, pas de R²).` })
    }
    if (!ok(z) || z <= 0) { en.status = 'ign'; en.note = 'profondeur absente'; en.cks = [{ l: 'err', t: 'Profondeur absente : l\'essai ne peut pas être placé dans le sondage.' }] }
    else if (!nm) { en.status = 'ign'; en.note = 'sondage sans nom' }
    else {
      const sd = findSd(ctx, nm)
      if (!sd && !cr) { en.status = 'ign'; en.note = 'sondage inconnu (création décochée)' }
      else {
        en.sd = sd
        const e: any = findEssai(ctx, sd, c.key, z)
        if (e) { en.status = 'rep'; en.exist = e; en.same = sameRows(e.brut, en.brut) && JSON.stringify(e.pvLu ?? {}) === JSON.stringify(c.pvLu ?? {}) && Object.keys(en.ovr).every((k) => e.ovr?.[k] === en.ovr[k]) && Object.keys(c.par).every((k) => (e.par || {})[k] === c.par[k] || (ok(e.par[k]) && ok(c.par[k]) && Math.abs(e.par[k] - c.par[k]) < 1e-9)); en.note = en.same ? 'données identiques' : 'données mises à jour' }
      }
    }
    out.push(en)
  }))
  const last = new Map<string, any>()
  out.forEach((en) => { if (en.status === 'ign') return; const k = en.nm.toLowerCase() + '|' + en.c.key + '|' + en.z.toFixed(4); if (last.has(k)) Object.assign(last.get(k), { status: 'ign', note: 'même essai fourni plusieurs fois : le dernier est retenu', cks: [] }); last.set(k, en) })
  return out
}
export function summarizeLabPlan(plan: any[]) {
  const cnt = (k: string) => plan.filter((en) => en.status === k).length, cks = (l: string) => plan.reduce((n, en) => n + en.cks.filter((k: any) => k.l === l).length, 0), n = cnt('new') + cnt('rep')
  return { nNew: cnt('new'), nRep: cnt('rep'), nIgn: cnt('ign'), err: cks('err'), warn: cks('warn'), n, label: n ? `Importer ${n} essai(s)` : 'Rien à importer' }
}

/* ---------- application ---------- */
export interface LabResult { new: number; rep: number; ign: number; sd: string[]; first: Essai | null; sondages: Sondage[]; essais: Essai[]; sondes: any[]; message: string }
export function applyLabPlan(project: Project, M: LabModel, F: LabForm): LabResult {
  const base = ctxOf(project)
  const ctx: ImportCtx = { crs: base.crs, sondages: project.sondages.slice(), essais: JSON.parse(JSON.stringify(base.essais)), sondes: JSON.parse(JSON.stringify(base.sondes)) }
  const plan = buildLabPlan(M, F, project, base), rep = { new: 0, rep: 0, keep: 0, ign: 0, sd: [] as string[] }
  let first: any = null
  withWorkingDep(project, { essais: ctx.essais, sondes: ctx.sondes }, () => {
    plan.forEach((en) => {
      if (en.status === 'ign') { rep.ign++; return }
      let sd = findSd(ctx, en.nm)
      if (!sd) { sd = { id: uid('S'), name: en.nm, strata: [], data: {} }; ctx.sondages.push(sd); rep.sd.push(en.nm) }
      let e: any = findEssai(ctx, sd, en.c.key, en.z)
      const isNew = !e
      if (isNew) { e = engine.newEssai(en.c.key, sd.id, en.z); ctx.essais.push(e) }
      first = first || e
      if (isNew || !en.same) {
        const old = e.brut || []
        Object.assign(e.par, en.c.par); e.brut = en.brut.map((q: any) => Object.assign({}, q))
        if (en.c.key === 'boite') e.brut.forEach((q: any) => { const o = old.find((x: any) => ok(x.sn) && Math.abs(x.sn - q.sn) < 1e-9); if (o && o.excl && !q.excl) { q.excl = true; q.motif = o.motif } }) // les exclusions déjà motivées sont conservées
        // valeurs imprimées dans le PV : conservées sur l'essai ; sorties remplacées par celles du PV quand elles diffèrent du calcul
        if (en.c.pvLu && Object.keys(en.c.pvLu).length) e.pvLu = { ...en.c.pvLu }; else delete e.pvLu
        const ov = { ...(e.ovr || {}) }; (e.pvOvr || []).forEach((k: string) => delete ov[k])
        Object.assign(ov, en.ovr || {})
        if (Object.keys(ov).length) e.ovr = ov; else delete e.ovr
        if (en.ovr && Object.keys(en.ovr).length) e.pvOvr = Object.keys(en.ovr); else delete e.pvOvr
        e.com = labCom(e.com, en.c.com); e.maj = new Date().toISOString()
      }
      rep[isNew ? 'new' : 'rep']++
    })
  })
  const message = `${rep.new + rep.rep} essai(s) de laboratoire importé(s) (${rep.new} nouveau(x), ${rep.rep} remplacé(s))${rep.ign ? ', ' + rep.ign + ' ignoré(s)' : ''}${rep.sd.length ? ', sondage(s) créé(s) : ' + rep.sd.join(', ') : ''}.`
  return { ...rep, first, sondages: ctx.sondages, essais: ctx.essais, sondes: ctx.sondes, message }
}
