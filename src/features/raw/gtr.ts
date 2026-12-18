import { computeEssai, depOf, engine, type Essai } from '@/core/raw/api'
import { ok } from '@/core/geocore'
import type { Project } from '@/core/types'
import { voisin } from './liaison'

/* Classification GTR 2024 (guide des terrassements routiers, fascicule 2, annexe 1) — règles reprises de l'application d'origine */
export const GTR_NOM: Record<string, string> = {
  F1: 'Limons peu plastiques, loess, silts alluvionnaires, sables fins peu pollués', F2: 'Sables fins argileux, limons, argiles et marnes peu plastiques', F3: 'Argiles et argiles marneuses, limons très plastiques', F4: 'Argiles et argiles marneuses très plastiques', 'F4+': 'Argiles très plastiques (IP > 55)',
  I1: 'Sables et graves très silteux', I2: 'Sables et graves argileux à très argileux',
  S1: 'Sables propres, silteux, granulométrie étalée', S2: 'Sables propres, mal gradués', S3: 'Sables limoneux ou argileux, granulométrie étalée', S4: 'Sables limoneux ou argileux, mal gradués',
  G1: 'Graves contenant peu de fines, granulométrie étalée', G2: 'Graves homométriques contenant peu de fines', G3: 'Graves silteuses ou argileuses, granulométrie étalée', G4: 'Graves silteuses ou argileuses, mal graduées',
  F: 'Sol fin (plus de 35 % < 63 µm) : sous-classe F1 à F4 à préciser', I: 'Sol intermédiaire (15 à 35 % de fines) : I1 ou I2', 'S · G': 'Sol sableux ou graveleux (15 % de fines au plus) : sous-classe à préciser', VC: 'Sol à gros éléments (Dmax > 63 mm)',
}
const GTR_IC: Record<string, number[]> = { F2: [0.95, 1.05, 1.15, 1.3], F3: [0.85, 1, 1.1, 1.25], F4: [0.8, 1, 1.1, 1.2], I2: [0.85, 1, 1.15, 1.25] }
export const ETAT: Record<string, string> = { th: 'très humide (th)', h: 'humide (h)', m: 'moyen (m)', s: 'sec (s)', ts: 'très sec (ts)' }
export const gtrEtat = (k: string, ic: number | null) => { const t = GTR_IC[k]; if (!t || !ok(ic)) return null; return ic <= t[0] ? 'th' : ic <= t[1] ? 'h' : ic <= t[2] ? 'm' : ic <= t[3] ? 's' : 'ts' }
export const gtrHasIc = (k: string) => !!GTR_IC[k]

export interface Klass { cls?: string; other?: string; by?: string; miss?: string[]; /** classe de la fraction 0/63 mm quand Dmax > 63 mm (classe VC) */ sub?: string }
export function gtrClass(p63: number | null, p2m: number | null, dmax: number | null, ip: number | null, vbs: number | null, cu: number | null): Klass {
  const hasIp = ok(ip), hasV = ok(vbs)
  if (!ok(p63)) return { miss: ['courbe granulométrique'] }
  if (ok(dmax) && dmax > 63) { const k = gtrClass(p63, p2m, null, ip, vbs, cu); return { cls: 'VC', sub: k.cls, other: `Dmax > 63 mm : classe VC, à rattacher à la classe de la fraction 0/63 mm${k.cls ? ` (${k.cls})` : ''}` } }
  if (p63 > 35) {
    if (hasIp && ip! > 12) return { cls: ip! <= 22 ? 'F2' : ip! <= 40 ? 'F3' : ip! <= 55 ? 'F4' : 'F4+', by: 'IP' }
    if (hasV) return { cls: vbs! <= 2.5 ? 'F1' : vbs! <= 6 ? 'F2' : vbs! <= 8 ? 'F3' : 'F4', by: 'VBS' }
    if (hasIp) return { cls: 'F1', by: 'IP' }
    return { cls: 'F', miss: ['VBS ou IP (Atterberg à ±1,5 m ou dans la même couche)'] }
  }
  if (p63 > 15) {
    if (hasV) return { cls: vbs! <= 1.5 ? 'I1' : 'I2', by: 'VBS' }
    if (hasIp) return { cls: ip! <= 12 ? 'I1' : 'I2', by: 'IP' }
    return { cls: 'I', miss: ['VBS ou IP (Atterberg à ±1,5 m ou dans la même couche)'] }
  }
  if (!ok(p2m)) return { cls: 'S · G', miss: ['passant à 2 mm'] }
  if (!ok(cu)) return { cls: 'S · G', miss: ['Cu (la courbe doit atteindre 10 %)'] }
  const sand = p2m - p63! >= 100 - p2m
  return { cls: (sand ? 'S' : 'G') + (cu! >= 6 ? (p63! <= 5 ? 1 : 3) : p63! <= 5 ? 2 : 4) }
}
type Lv = 'ok' | 'cond' | 'no' | 'na'
/** Insensibilité à l'eau (annexe 1, p. 16-17) : ≤ 5 % et VBS < 0,2, ou 5-10 % et VBS < 0,1. Les cas 10-12 % (VBS < 0,1 et CBRi > 20) ou 5-10 % avec 0,1 ≤ VBS < 0,2 (CBRi > 20) exigent le CBRi, non géré ici : classés sensibles par prudence. */
const insens = (p63: number, vbs: number | null) => ok(vbs) && ((p63 <= 5 && vbs < 0.2) || (p63 <= 10 && vbs < 0.1))
export function gtrUse(c: string, p63: number, vbs: number | null): { cdf: [Lv, string]; rem: [Lv, string] } | null {
  const ins = insens(p63, vbs)
  if (c === 'F1' || c === 'F2') return { cdf: ['cond', 'traitement obligatoire (liant hydraulique ± chaux)'], rem: ['cond', 'selon l’état hydrique (th : inutilisable en l’état)'] }
  if (c === 'F3') return { cdf: ['cond', 'traitement : chaux + liant, ou chaux seule (étude)'], rem: ['cond', 'selon l’état hydrique (th : inutilisable en l’état)'] }
  if (c === 'F4') return { cdf: ['no', 'sols normalement inutilisables'], rem: ['cond', 'remblai de faible hauteur, traitement et étude spécifique'] }
  if (c === 'F4+') return { cdf: ['no', 'sols normalement inutilisables'], rem: ['no', 'non envisageable en l’état hors étude spécifique'] }
  if (c === 'I1' || c === 'I2') return { cdf: ['cond', 'traitement obligatoire (liant ± chaux)'], rem: ['cond', 'selon l’état hydrique'] }
  if (/^S/.test(c)) return ins ? { cdf: ['cond', 'insensible à l’eau, mais peu traficable : en l’état ou traité'], rem: ['ok', 'insensible à l’eau'] } : { cdf: ['cond', 'sensible à l’eau : traitement au liant hydraulique'], rem: ['cond', 'selon l’état hydrique'] }
  if (/^G/.test(c)) return ins ? { cdf: ['ok', 'insensible à l’eau : en l’état (LA, MDE, gel, Dmax à vérifier)'], rem: ['ok', 'insensible à l’eau'] } : { cdf: ['cond', 'sensible à l’eau : traitement ou élimination des fines'], rem: ['cond', 'selon l’état hydrique'] }
  return null
}
export interface Cell { v: Lv; t: string; c: string }
export function gtrMeteo(c: string, p63: number, vbs: number | null): { cells: Cell[]; note: string } | null {
  const ins = insens(p63, vbs)
  const N: Cell = { v: 'no', t: 'NON', c: '' }, NA: Cell = { v: 'na', t: 'non précisé', c: '' }
  const Z = (v: Lv, t: string, cc: string): Cell => ({ v, t, c: cc })
  if (c === 'F1' || c === 'F2') return { cells: [N, N, Z('cond', 'traitement liant ± chaux', '0122')], note: '' }
  if (c === 'F3') return { cells: [N, Z('cond', 'chaux + liant, ou chaux seule', '0132 / 0142'), Z('cond', 'chaux + liant, ou chaux seule', '0132 / 0142')], note: 'F3 : évaporation importante = NON ; sol sec déconseillé (humidification difficile).' }
  if (c === 'F4' || c === 'F4+') return { cells: [N, N, N], note: 'Sols normalement inutilisables en couche de forme.' }
  if (c === 'I1') return { cells: [N, N, Z('cond', 'traitement liant ± chaux', '0121')], note: '' }
  if (c === 'I2') return { cells: [N, N, Z('cond', 'traitement chaux + liant', '0131')], note: '' }
  if (/^S/.test(c)) return ins ? { cells: [NA, Z('ok', 'en l’état', '0000'), Z('cond', 'liant ou en l’état', '0152 / 0000')], note: 'Insensible à l’eau si grains résistants (LA, MDE) ; sinon traitement obligatoire (0152).' } : { cells: [N, N, Z('cond', 'traitement liant hydraulique', '0112')], note: '' }
  if (/^G/.test(c)) return ins ? { cells: [Z('ok', 'en l’état', '0000'), Z('ok', 'en l’état', '0000'), Z('ok', 'en l’état ou liant', '0000 / 0111')], note: 'Si grains résistants (LA, MDE) ; vérifier gel et Dmax (fascicule 1).' } : { cells: [NA, N, Z('cond', 'liant, ou élimination des fines', '0111')], note: '' }
  return null
}
const PST: Record<string, string[]> = {
  PST1: ['PST1', 'AR1 · 20 MPa', '75 cm', '100 cm'], PST2: ['PST2', 'AR1 · 20 MPa', '50 cm', '75 cm'],
  PST3a: ['PST3 (arase AR1)', 'AR1 · 20 MPa', '40 cm', '65 cm'], PST3b: ['PST3 (arase AR2)', 'AR2 · 50 MPa', '30 cm', '40 cm'],
  PST4: ['PST4', 'AR2 · 50 MPa', 'réglage 10-15 cm*', '40 cm'], PST5: ['PST5', 'AR2 · 50 MPa', 'réglage 10-15 cm*', '40 cm'], PST6: ['PST6', 'AR2 · 50 MPa', 'réglage 10-15 cm*', '40 cm'],
}
export function gtrPlat(c: string, et: string | null, ins: boolean): { why: string; rows: string[][] } | null {
  let keys: string[] = [], why = ''
  if (/^S/.test(c) && ins) { keys = ['PST5']; why = 'sable insensible à l’eau (VBS faible) : PST5' }
  else if (/^G/.test(c) && ins) { keys = ['PST6']; why = 'grave insensible à l’eau (VBS faible) : PST6' }
  else if (c === 'F4+' || !c) return null
  else if (et === 'th') return { why: 'état très humide (th) : PST0, pas de couche de forme sans reclassement (drainage, purge, substitution, traitement)', rows: [] }
  else if (et === 'h') { keys = ['PST1']; why = 'état humide (h) : PST1, ou traitement en place pour passer en PST3-4' }
  else if (et === 'm' || et === 's') { keys = ['PST2', 'PST3a', 'PST3b']; why = 'état moyen ou sec : PST2, ou PST3 sans risque de remontée de nappe (drainage)' }
  else { keys = ['PST1', 'PST2', 'PST3a']; why = 'état hydrique à préciser (Atterberg + w) : PST1 si humide, PST2-3 si moyen ou sec' }
  return { why, rows: keys.map((k) => PST[k]) }
}

export interface GtrResult {
  p63: number | null; p2m: number | null; dmax: number | null; cu: number | null; ip: number | null; ipZ: number | null; vbs: number | null
  K: Klass; use: ReturnType<typeof gtrUse> | null; meteo: ReturnType<typeof gtrMeteo> | null; ic: number | null; wZ: number | null; etat: string | null
  plat: ReturnType<typeof gtrPlat> | null; layer: { name: string; top: number; base: number } | null
}
/** Classification GTR d'un essai de granulométrie, avec les Atterberg et teneurs en eau voisins (± 1,5 m) */
export function gtrOf(project: Project, e: Essai): GtrResult | null {
  if (e.key !== 'granulo') return null
  const R = computeEssai(project, e)
  const rows = (R.rows ?? []).filter((r) => ok(r.d) && ok(r.pas)) as { d: number; pas: number }[]
  const has = rows.length >= 3
  const X = rows.map((r) => Math.log10(r.d)), Y = rows.map((r) => r.pas)
  const pAt = (d: number) => { if (!has) return null; const lx = Math.log10(d); const v = engine.interpX(X, Y, lx); if (ok(v)) return v as number; return lx > X[X.length - 1] ? Y[Y.length - 1] : null }
  const dAt = (p: number) => { for (let i = 0; i + 1 < rows.length; i++) if (Y[i + 1] > Y[i] && p >= Y[i] && p <= Y[i + 1]) return Math.pow(10, X[i] + ((p - Y[i]) / (Y[i + 1] - Y[i])) * (X[i + 1] - X[i])); return null }
  let p63 = ok(pAt(0.063)) ? pAt(0.063) : (R.out.p80 as number | null)
  let p2m = pAt(2)
  let dmax: number | null = null
  for (const r of rows) if (r.pas >= 95) { dmax = r.d; break }
  if (ok(e.par.dmax) && (e.par.dmax as number) > (dmax ?? 0)) dmax = e.par.dmax as number // Dmax mesuré, repris du PV
  // Dmax > 63 mm : le guide classe la fraction 0/63 mm, donc passants et Cu se rapportent à cette fraction (et non au matériau total)
  let k63 = 1
  if (ok(dmax) && dmax > 63) { const f = pAt(63); if (ok(f) && (f as number) > 0 && (f as number) < 100) k63 = (f as number) / 100 }
  if (k63 !== 1) { if (ok(p63)) p63 = (p63 as number) / k63; if (ok(p2m)) p2m = (p2m as number) / k63 }
  // D10, D60 et Cu imprimés dans le PV : prioritaires ; le calcul sur la courbe ne sert que pour ce qui n'y figure pas
  const PV = (e.pvLu ?? {}) as Record<string, any>
  const D10 = ok(PV.d10) ? (PV.d10 as number) : dAt(10 * k63), D60 = ok(PV.d60) ? (PV.d60 as number) : dAt(60 * k63)
  const cu = ok(PV.cu) ? (PV.cu as number) : ok(D10) && ok(D60) && D10 > 0 ? D60 / D10 : null
  // Atterberg et teneur en eau naturelle d'un essai voisin du sondage : ±1,5 m, sinon même couche
  const va = voisin(project, e, 'atterberg', ['IP']), vw = voisin(project, e, 'w', ['w'])
  const at = va ? { ip: va.out.IP as number, wL: va.out.wL as number, dz: va.dz, z: va.e.z } : null
  const wn = vw ? { w: vw.out.w as number, dz: vw.dz, z: vw.e.z } : null
  const A = at as { ip: number; wL: number; dz: number; z: number } | null, Wn = wn as { w: number; dz: number; z: number } | null
  const vbs = ok(e.par.vbs) ? (e.par.vbs as number) : null
  const ipPv = !A && ok(PV.ip) ? (PV.ip as number) : null // IP de la fiche d'identification du PV, faute d'Atterberg voisin
  let K = gtrClass(p63, p2m, dmax, A ? A.ip : ipPv, vbs, cu)
  let ic = A && Wn && A.ip > 0 ? (A.wL - Wn.w) / A.ip : null
  if (!ok(ic) && ok(PV.ic)) ic = PV.ic as number
  let etat = K.cls ? gtrEtat(K.cls, ic) : null
  // Classe inscrite sur le PV du laboratoire (« G1 », « F2 th », « VC2G1 ins »…) : elle prime sur le calcul (VC1/VC2, états hydriques via IPI ou w/wOPN)
  const pv = typeof e.par.clsPv === 'string' ? /^(VC[12]|F4\+|[FISG]\d)(\S*)(?:\s+(th|h|m|s|ts|ins))?$/.exec(e.par.clsPv.trim()) : null
  if (pv) {
    const vc = pv[1].startsWith('VC')
    K = vc ? { cls: 'VC', sub: pv[1] + pv[2], by: 'PV', other: `Dmax > 63 mm : classe ${pv[1]}${pv[2] ? ` (fraction 0/63 mm : ${pv[2]})` : ''} lue sur le PV` } : { cls: pv[1], by: 'PV' }
    etat = pv[3] && pv[3] !== 'ins' ? pv[3] : (vc ? null : etat)
  }
  // classe VC : les règles d'emploi sont celles de la fraction 0/63 mm (G1, S2, F3…), avec élimination ou fragmentation des gros éléments
  const base = K.cls === 'VC' ? (/[FISG]\d/.exec(K.sub ?? '')?.[0] ?? null) : K.cls
  const use = base && ok(p63) ? gtrUse(base, p63 as number, vbs) : null
  if (use && K.cls === 'VC') { use.cdf = [use.cdf[0], use.cdf[1] + ' ; éliminer ou fragmenter les éléments > 63 mm gênant le réglage'] as typeof use.cdf }
  const sd = project.sondages.find((s) => s.id === e.sd)
  const st = sd?.strata.find((s) => e.z >= s.top && e.z < s.base)
  const lay = st ? project.layers.find((l) => l.id === st.layerId) : null
  return {
    p63: p63 as number | null, p2m, dmax, cu, ip: A ? A.ip : ipPv, ipZ: A ? A.z : ipPv != null ? e.z : null, vbs, K, use, ic, wZ: Wn ? Wn.z : null, etat,
    meteo: base && ok(p63) && use ? gtrMeteo(base, p63 as number, vbs) : null,
    plat: base && use ? gtrPlat(base, etat, insens(p63 as number, vbs)) : null,
    layer: st ? { name: lay?.name ?? 'couche', top: st.top, base: st.base } : null,
  }
}

/** Classe et état hydrique lus sur un PV (« G1 », « F2 th », « VC2G1 ins ») : options de la chaussée (VC → classe de la fraction 0/63 mm) */
export function pvOpt(clsPv: string | null | undefined): { cls?: string; etat?: string } {
  const m = clsPv ? /^(VC[12])?(F4\+|[FISG]\d)\S*(?:\s+(th|h|m|s|ts|ins))?$/.exec(clsPv.trim()) : null
  return m ? { cls: m[2], ...(m[3] && m[3] !== 'ins' ? { etat: m[3] } : {}) } : {}
}

/** Données de la courbe granulométrique (essais bruts) agrégées par couche : passant à 2 mm, Dmax, Cu (moyennes sur les courbes de la couche) */
export interface GtrCouche { p2m: number | null; dmax: number | null; cu: number | null; n: number }
export function gtrParCouche(project: Project, list: { id: string }[]): Map<string, GtrCouche> {
  const ids = new Set(list.map((s) => s.id)), acc = new Map<string, { p2: number[]; dm: number[]; cu: number[]; n: number }>()
  for (const e of depOf(project).essais) {
    if (e.key !== 'granulo' || !ids.has(e.sd)) continue
    const G = gtrOf(project, e)
    if (!G?.layer) continue
    const k = G.layer.name.trim().toLowerCase(), a = acc.get(k) ?? { p2: [], dm: [], cu: [], n: 0 }
    a.n++
    if (ok(G.p2m)) a.p2.push(G.p2m); if (ok(G.dmax)) a.dm.push(G.dmax); if (ok(G.cu)) a.cu.push(G.cu)
    acc.set(k, a)
  }
  const avg = (v: number[]) => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : null)
  const out = new Map<string, GtrCouche>()
  acc.forEach((a, k) => out.set(k, { p2m: avg(a.p2), dmax: a.dm.length ? Math.max(...a.dm) : null, cu: avg(a.cu), n: a.n }))
  return out
}
