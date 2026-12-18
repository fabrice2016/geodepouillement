import type { TestGroup } from './calc'
import { ok } from './geocore'
import { CATALOGUE, type Layer, type Struct, type Voie } from './chausseeCatalogue'
import { ETAT, GTR_NOM, gtrClass, gtrEtat } from '@/features/raw/gtr'

/**
 * Plate-forme support de chaussée d'une couche : classe GTR 2024 → état hydrique → PST → arase (AR) → plate-forme visée (PF)
 * → couche de forme en grave naturelle. Règles et épaisseurs : Guide de dimensionnement des chaussées métropolitaines
 * (Grand Lyon, 2018), §4.2 et tableaux 4 à 6 ; classes de sols reprises du GTR 2024.
 * Indicatif : la portance doit être vérifiée à la plaque (NF P 94-117-1, K = EV2/EV1 < 2) avant la mise en œuvre du corps de chaussée.
 */
export interface PstRow { pst: string; ar: string; pf: string; cdf: string; cdfG: string; note: string }
export interface Chaussee {
  cls: string; auto: boolean; nom: string; etat: string | null; etatTxt: string; ins: boolean; vbs: number | null; ic: number | null
  why: string; rows: PstRow[]; geotextile: boolean | null; gtxNote: string; miss: string[]
  /** classe lue sur le PV (et non choisie à la main) ; autres : autres classes lues sur les PV de la couche */
  pv: boolean; autres: string[]
}

/** Classes d'arase (portance Ps du sol support) et de plate-forme (module EV2) — tableaux du guide */
export const AR_TXT: Record<string, string> = { AR0: 'Ps < 20 MPa', AR1: '20 ≤ Ps < 50 MPa', AR2: '50 ≤ Ps < 120 MPa', AR3: '120 ≤ Ps < 200 MPa', AR4: 'Ps ≥ 200 MPa' }
export const PF_TXT: Record<string, string> = { 'PF1+': '30 ≤ EV2 < 50 MPa', PF2: '50 ≤ EV2 < 80 MPa', PF2qs: '80 ≤ EV2 < 120 MPa', PF3: '120 ≤ EV2 < 200 MPa' }

/** Tableau 6 (grave naturelle GN) : [sans géotextile, avec géotextile] ; absent = non prévu */
const CDF: Record<string, Partial<Record<string, [string, string]>>> = {
  PST1: { 'PF1+': ['40 cm', '25 cm'], PF2: ['70 cm', '50 cm'], PF2qs: ['90 cm', '70 cm'] },
  PST2: { 'PF1+': ['30 cm', '20 cm'], PF2: ['50 cm', '40 cm'], PF2qs: ['70 cm', '60 cm'], PF3: ['80 cm', '70 cm'] },
  PST3: { 'PF1+': ['20 cm', ''], PF2: ['40 cm', '30 cm'], PF2qs: ['50 cm', '40 cm'], PF3: ['65 cm', '55 cm'] },
  PST3d: { PF2: ['30 cm', '25 cm'], PF2qs: ['40 cm', '35 cm'], PF3: ['65 cm', ''] },
  PST4: { PF2qs: ['30 cm', ''], PF3: ['45 cm', ''] },
  PST5: { PF3: ['35 cm', ''] },
}
/** Tableau 7 (grave de mâchefers MIDND) : [sans géotextile, avec géotextile] */
const CDF_M: Record<string, Partial<Record<string, [string, string]>>> = {
  PST1: { PF2: ['80 cm', '70 cm'] },
  PST2: { PF2: ['60 cm', '50 cm'], PF2qs: ['80 cm', '60 cm'] },
  PST3: { PF2: ['45 cm', '35 cm'], PF2qs: ['60 cm', '50 cm'] },
  PST3d: { PF2: ['35 cm', '25 cm'], PF2qs: ['45 cm', '35 cm'] },
}
export type MatCdf = 'GN' | 'MIDND'
export const CLASSES = ['F1', 'F2', 'F3', 'F4', 'I1', 'I2', 'S1', 'S2', 'S3', 'S4', 'G1', 'G2', 'G3', 'G4'] as const
export interface ChOpt { cls?: string; etat?: string; mat?: MatCdf; raw?: { p2m: number | null; dmax: number | null; cu: number | null } | null; vbs?: number | null; pv?: string[] }
const cdfOf = (k: string, pf: string, gtx: boolean | null, mat: MatCdf = 'GN'): { v: string; g: string } => {
  const c = (mat === 'MIDND' ? CDF_M : CDF)[k]?.[pf]
  if (!c) return { v: '—', g: '' }
  const g = c[1] ? `géotextile + ${c[1]}` : ''
  return { v: gtx && c[1] ? g : c[0], g: gtx === null && g ? ` ou ${g}` : '' }
}

export function chaussee(groups: TestGroup[], opt: ChOpt = {}): Chaussee | null {
  const m = (k: string, id: string) => { const p = groups.find((g) => g.key === k)?.params.find((q) => q.id === id); return p ? p.s.mean : null }
  const p80 = m('granulo', 'p80'), p2 = opt.raw?.p2m ?? null, ip = m('atterberg', 'IPc'), ic = m('atterberg', 'IC'), vbs = m('vbs', 'VBS') ?? opt.vbs ?? null
  if (!ok(p80) && !opt.cls) return null
  const K = opt.cls ? { cls: opt.cls, miss: [] as string[] } : gtrClass(p80, p2, opt.raw?.dmax ?? null, ip, vbs, opt.raw?.cu ?? null)
  if (!K.cls) return null
  const cls = K.cls
  const miss = [...(K.miss ?? [])]
  const sg = /^[SG]/.test(cls)
  const ins = sg && ok(vbs) && vbs <= 0.1
  const etat = sg ? null : (opt.etat || gtrEtat(cls, ic))
  const gtx = ok(vbs) ? vbs > 0.1 : null
  const gtxNote = gtx === null ? 'VBS non disponible : géotextile anti-contaminant à décider (pertinent si VBS > 0,10 g/100 g)' : gtx ? `VBS ≈ ${vbs!.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} > 0,10 : géotextile anti-contaminant pertinent` : 'VBS ≤ 0,10 : géotextile inutile'
  const row = (key: string, pst: string, ar: string, pf: string, note = ''): PstRow => { const c = cdfOf(key, pf, gtx, opt.mat); return { pst, ar, pf, cdf: c.v, cdfG: c.g, note } }
  const base = { cls, nom: GTR_NOM[cls] ?? '', etat, etatTxt: etat ? ETAT[etat] + (opt.etat ? ' · choisi' : '') : 'à préciser', auto: !opt.cls, pv: !!opt.pv?.length, autres: (opt.pv ?? []).slice(1), ins, vbs: ok(vbs) ? vbs : null, ic: ok(ic) ? ic : null, geotextile: gtx, gtxNote, miss }
  if (cls === 'F4+' || cls === 'VC') return { ...base, why: 'Classe hors du champ du guide : étude spécifique (purge, substitution, traitement)', rows: [] }
  if (sg && ins) {
    const sab = /^S/.test(cls)
    return { ...base, why: `${sab ? 'Sable' : cls === 'S · G' ? 'Sable ou grave' : 'Grave'} insensible à l’eau (VBS ≤ 0,10) : ${cls === 'S · G' ? 'PST5 (sable) ou PST6 (grave)' : sab ? 'PST5' : 'PST6'}`, rows: [
      ...(sab || cls === 'S · G' ? [row('PST5', 'PST5', 'AR2 (long terme) · AR3 (court terme)', 'PF2qs', 'Couche de forme non indispensable ; 35 cm si PF3 visée (traficabilité)')] : []),
      ...(!sab ? [{ pst: 'PST6', ar: 'AR3 · AR4', pf: 'PF3', cdf: 'Fin réglage', cdfG: '', note: 'Insensible à l’eau, non gélif : aucune couche de forme' }] : []),
    ] }
  }
  if (sg) return { ...base, why: 'Sol sableux ou graveleux sensible à l’eau (VBS > 0,10 ou inconnue) : à traiter comme un sol sensible', rows: [row('PST2', 'PST2', 'AR1', 'PF2'), row('PST1', 'PST1', 'AR1', 'PF2')] }
  if (etat === 'th') return { ...base, why: 'État très humide : PST0 (AR0). Purge, substitution, drainage ou traitement à la chaux nécessaires pour reclasser en PST1 (AR1)', rows: [{ pst: 'PST0', ar: 'AR0', pf: 'PF2', cdf: '—', cdfG: '', note: 'Reclassement obligatoire avant couche de forme ; PF1+ déconseillée (effet « enclume » non obtenu)' }] }
  if (etat === 'h') return { ...base, why: 'État humide : PST1 (AR1) ; traitement durable à la chaux et/ou aux liants hydrauliques pour passer en PST4', rows: [row('PST1', 'PST1', 'AR1', 'PF2', 'Mauvaise portance à court et long terme'), row('PST4', 'PST4', 'AR2', 'PF2qs', 'Après traitement durable (enduit de cure)')] }
  if (etat === 'm' || etat === 's' || etat === 'ts') return { ...base, why: 'État moyen à sec : PST2 (AR1), ou PST3 si le drainage de l’arase évite les infiltrations ; couche de forme indispensable', rows: [row('PST2', 'PST2', 'AR1', 'PF2', 'Bonne portance à court terme, mauvaise à long terme'), row('PST3', 'PST3', 'AR1', 'PF2', 'Sans mesure de drainage'), { ...row('PST3d', 'PST3', 'AR2', 'PF2qs', 'Avec drainage de la base de chaussée'), pst: 'PST3 + drainage' }] }
  if (!ok(ic) && gtrEtat(cls, 1) !== null && !opt.etat) miss.push('IC (Atterberg + teneur en eau)')
  return { ...base, why: 'État hydrique à préciser (IC) : PST1 si humide, PST2-3 si moyen ou sec', rows: [row('PST1', 'PST1', 'AR1', 'PF2', 'Si état humide'), row('PST2', 'PST2', 'AR1', 'PF2', 'Si état moyen ou sec'), row('PST3', 'PST3', 'AR1', 'PF2', 'Si état moyen ou sec, sans remontée d’eau')] }
}

/** Corps de chaussée : voies, classes de trafic PL (MJA PL/jour/sens) et lecture du catalogue (guide Grand Lyon, §5.3) */
export const VOIES: Record<Voie, string> = { transit: 'Transit, interurbaine, périurbaine, Z.I.', liaison: 'Liaison, structurante, pénétrante', distribution: 'Distribution', desserte: 'Desserte', tc: 'Transport en commun' }
export const TRAFICS: Record<Voie, string[]> = { transit: ['T0', 'T1', 'T2', 'T3'], liaison: ['T1', 'T2', 'T3', 'T4'], distribution: ['T3', 'T4', 'T5'], desserte: ['T4', 'T5', 'T6'], tc: ['T0', 'T1', 'T2', 'T3'] }
export const TRAFIC_TXT: Record<string, string> = { T0: '≥ 750 PL/j/sens', T1: '300 à 750', T2: '150 à 300', T3: '50 à 150', T4: '25 à 50', T5: '10 à 25', T6: '< 10' }
export const STRUCT_TXT: Record<Struct, string> = { GC: 'Tout grave-ciment', EME: 'Tout EME', GB: 'Tout grave-bitume', GBGNT: 'GB sur GNT', GNT: 'Tout GNT' }
export interface CorpsOpt { struct: Struct; dec: boolean; layers: Layer[]; total: number; totalZ: number }
export function corps(voie: Voie, pf: string, trafic: string): CorpsOpt[] {
  return CATALOGUE.filter((r) => r[0] === voie && r[1] === pf && r[3] === trafic).map((r) => {
    const layers = r[5]
    return { struct: r[2], dec: r[4] === 1, layers, total: layers.reduce((a, l) => a + l[1], 0), totalZ: layers.reduce((a, l) => a + (l[2] ?? l[1]), 0) }
  })
}
