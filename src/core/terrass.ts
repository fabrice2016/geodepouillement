import { ok } from './geocore'
import type { Plateforme, Project, Sondage, Terrass } from './types'

/** Couches proposées à la purge par défaut : couverture, terre végétale, remblais */
export const PURGE_AUTO = /couverture|v[ée]g[ée]tal|remblai|terre\s+arable|enrob|b[ée]ton|d[ée]molition/i

export const terrassOf = (p: Project): Terrass => p.terrass ?? { plats: [], forc: {} }
export const purgeIds = (p: Project): string[] => terrassOf(p).purge ?? p.layers.filter((l) => PURGE_AUTO.test(l.name)).map((l) => l.id)

/** Plateforme retenue pour un sondage : exception saisie, sinon la première de son ouvrage */
export function plateformeDe(p: Project, sd: Sondage): Plateforme | null {
  const t = terrassOf(p), f = t.forc[sd.id]
  if (f !== undefined) return f ? t.plats.find((q) => q.id === f) ?? null : null
  return t.plats.find((q) => q.grp === (sd.grp ?? '')) ?? null
}

export interface LigneTerrass {
  sd: Sondage
  pl: Plateforme | null
  /** cote du terrain naturel au droit du sondage (NGF) */
  tn: number | null
  zFini: number | null
  /** cote du fond de forme = niveau fini − épaisseur de structure */
  zFF: number | null
  /** profondeurs sous le TN (m) ; négatives quand le niveau est au-dessus du TN */
  profFini: number | null
  profFF: number | null
  /** hauteurs de terrassement jusqu'au fond de forme (m, ≥ 0) */
  deblai: number | null
  remblai: number | null
  /** couche rencontrée au fond de forme (ou sous le remblai) */
  couche: string | null
  coucheId: string | null
  /** épaisseur de couches à purger sous le fond de forme (m) */
  purge: number | null
  /** nappe : cote NGF et marge fond de forme − nappe (m, > 0 = fond de forme au-dessus de l'eau) */
  zNappe: number | null
  margeNappe: number | null
  /** fondation : couche d'ancrage retenue, toit de la couche (m/TN), cote et profondeur d'assise, hauteur sous le fond de forme, marge sur la nappe */
  ancNom: string | null
  ancH: number | null
  toitAnc: number | null
  zAssise: number | null
  profAssise: number | null
  hFond: number | null
  margeNappeAssise: number | null
  /** origine de la nappe retenue : mesurée dans le sondage ou nappe de projet */
  nappeSrc: 'mesuree' | 'projet' | null
  /** fouille générale : profondeur du fond de fouille (fond de forme − purge) sous le TN (m) et emprise horizontale du talus (m) */
  fouille: number | null
  emprise: number | null
  /** profondeur des travaux sous la nappe (fond de fouille ou assise), m > 0 : rabattement à prévoir */
  sousNappe: number | null
  /** alertes de blindage : fouille générale ou tranchée de fondation plus profonde que le seuil */
  blindage: ('fouille' | 'tranchee')[]
  /** cote d'assise forcée par glissement sur la coupe */
  assiseForcee: boolean
  /** remarque sur l'assise (couche non reconnue, ancrage hors couche…) */
  noteAssise?: string
  /** raison quand le calcul est impossible */
  manque?: string
}

/** Seuil d'alerte par défaut sur la hauteur de fondation sous le fond de forme (m) */
export const H_MAX = 1.5
/** Pente de talus par défaut (H/V : 3/2) et seuil de profondeur au-delà duquel on alerte sur le blindage (m) */
export const TALUS = 1.5
export const BLIND = 1.3

/** Couche et hauteur d'ancrage retenues pour une plateforme (valeurs propres, sinon globales) */
export function ancrageDe(t: Terrass, pl: Plateforme | null): { layerId: string; h: number } | null {
  const layerId = pl?.ancLayer || t.anc?.layerId
  if (!layerId) return null
  return { layerId, h: ok(pl?.ancH) ? (pl!.ancH as number) : t.anc?.h ?? 0.3 }
}

const r3 = (v: number) => Math.round(v * 1000) / 1000

/** Terrassement de rattrapage au droit d'un sondage */
export function ligneTerrass(p: Project, sd: Sondage): LigneTerrass {
  const pl = plateformeDe(p, sd)
  const tn = ok(sd.zt) ? (sd.zt as number) : null
  const t = terrassOf(p)
  const zMes = tn !== null && ok(sd.nappe) ? r3(tn - (sd.nappe as number)) : null
  const zNappe = ok(t.nappeProj) ? (t.nappeProj as number) : zMes
  const vide: LigneTerrass = { sd, pl, tn, zFini: null, zFF: null, profFini: null, profFF: null, deblai: null, remblai: null, couche: null, coucheId: null, purge: null, zNappe, nappeSrc: ok(t.nappeProj) ? 'projet' : zMes !== null ? 'mesuree' : null, fouille: null, emprise: null, sousNappe: null, blindage: [], margeNappe: null, ancNom: null, ancH: null, toitAnc: null, zAssise: null, profAssise: null, hFond: null, margeNappeAssise: null, assiseForcee: false }
  if (!pl) return { ...vide, manque: 'aucune plateforme' }
  if (!ok(pl.zFini)) return { ...vide, manque: 'cote finie à saisir' }
  const zFini = pl.zFini as number, zFF = r3(zFini - (ok(pl.ep) ? pl.ep : 0))
  if (tn === null) return { ...vide, zFini, zFF, manque: 'cote du TN inconnue' }
  const dh = r3(tn - zFF) // > 0 : déblai, < 0 : remblai
  const st = [...sd.strata].filter((x) => x.base > x.top).sort((a, b) => a.top - b.top)
  const d = Math.max(0, dh) + 1e-6
  const at = st.find((x) => d >= x.top && d < x.base) ?? null
  const lay = at ? p.layers.find((l) => l.id === at.layerId) ?? null : null
  // purge : couches « à purger » contiguës à partir du fond de forme
  const pids = new Set(purgeIds(p))
  let purge: number | null = null
  if (at) {
    let fin = Math.max(0, dh), i = st.indexOf(at)
    while (i < st.length && pids.has(st[i].layerId) && st[i].top <= fin + 1e-6) { fin = st[i].base; i++ }
    purge = r3(fin - Math.max(0, dh))
  }
  // fondation : toit de la couche d'ancrage (ou fond de forme s'il est déjà dans la couche) + ancrage ; cote forcée prioritaire
  const anc = ancrageDe(t, pl)
  const fond: Partial<LigneTerrass> = {}
  if (anc) {
    const L = p.layers.find((l) => l.id === anc.layerId)
    fond.ancNom = L?.name ?? null; fond.ancH = anc.h
    const dFF = Math.max(0, dh)
    const sa = st.find((x) => x.layerId === anc.layerId && x.base > dFF + 1e-6)
    let dAss: number | null = null
    if (sa) {
      const start = Math.max(sa.top, dFF)
      fond.toitAnc = r3(sa.top); dAss = r3(start + anc.h)
      if (dAss > sa.base + 1e-6) fond.noteAssise = sa.base >= Math.max(...st.map((x) => x.base)) - 1e-6 ? 'ancrage sous le fond du sondage' : 'ancrage au-delà de la couche'
    } else fond.noteAssise = st.some((x) => x.layerId === anc.layerId) ? 'couche enlevée par le déblai' : 'couche non reconnue'
    if (dAss !== null) { fond.zAssise = r3(tn - dAss); fond.profAssise = dAss }
  }
  const forcee = t.assise?.[sd.id]
  if (ok(forcee)) { fond.zAssise = forcee as number; fond.profAssise = r3(tn - (forcee as number)); fond.assiseForcee = true; fond.noteAssise = undefined }
  if (ok(fond.zAssise)) {
    fond.hFond = r3(zFF - (fond.zAssise as number))
    if (vide.zNappe !== null) fond.margeNappeAssise = r3((fond.zAssise as number) - vide.zNappe)
  }
  // fouille générale (jusqu'au fond de purge), talus, blindage et nappe
  const zFouille = r3(zFF - (purge ?? 0))
  const fouille = r3(Math.max(0, tn - zFouille)), seuil = ok(t.blind) ? (t.blind as number) : BLIND
  const blindage: LigneTerrass['blindage'] = []
  if (fouille > seuil + 1e-9) blindage.push('fouille')
  if (ok(fond.hFond) && (fond.hFond as number) > seuil + 1e-9) blindage.push('tranchee')
  const bas = Math.min(zFouille, ok(fond.zAssise) ? (fond.zAssise as number) : Infinity)
  return {
    ...vide, ...fond, zFini, zFF,
    fouille, emprise: r3(fouille * (ok(t.talus) ? (t.talus as number) : TALUS)), blindage,
    sousNappe: zNappe !== null ? r3(Math.max(0, zNappe - bas)) : null,
    profFini: r3(tn - zFini), profFF: dh,
    deblai: Math.max(0, dh), remblai: r3(Math.max(0, -dh)),
    couche: lay?.name ?? (st.length && d >= st[st.length - 1].base ? 'sous le fond du sondage' : null), coucheId: lay?.id ?? null,
    purge,
    margeNappe: vide.zNappe !== null ? r3(zFF - vide.zNappe) : null,
  }
}

/** Volumes indicatifs d'une plateforme : surface × hauteur moyenne de déblai et de remblai aux sondages qui lui sont rattachés */
export function volumes(lignes: LigneTerrass[], pl: Plateforme) {
  const l = lignes.filter((x) => x.pl?.id === pl.id && x.deblai !== null)
  if (!l.length) return { n: 0, hD: null, hR: null, vD: null, vR: null }
  const hD = l.reduce((s, x) => s + (x.deblai as number), 0) / l.length, hR = l.reduce((s, x) => s + (x.remblai as number), 0) / l.length
  const S = ok(pl.surf) ? (pl.surf as number) : null
  return { n: l.length, hD, hR, vD: S !== null ? S * hD : null, vR: S !== null ? S * hR : null }
}
