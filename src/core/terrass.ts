import { paramsOf, pv } from './catalog'
import { ok } from './geocore'
import { stabTalus, type StabLigne } from './talus'
import { zPlancherBas } from './elevation'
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
  /** stabilité du talus de fouille (Taylor) : court et long terme, couche la plus défavorable */
  stab?: StabLigne
  /** fouille à bord vertical (soutènement) : pas de talus ni de vérification de Taylor */
  paroi?: boolean
  /** profondeur des travaux sous la nappe (fond de fouille ou assise), m > 0 : rabattement à prévoir */
  sousNappe: number | null
  /** alertes de blindage : fouille générale ou tranchée de fondation plus profonde que le seuil */
  blindage: ('fouille' | 'tranchee')[]
  /** pressiomètre : Pl* minimal (MPa) mesuré de l'assise à 1,50 m dessous, nombre de mesures, alerte sous le seuil */
  plAss: number | null
  plN: number
  plFaible: boolean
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
/** Seuil d'alerte par défaut sur le Pl* sous l'assise (MPa) et hauteur de la zone examinée sous l'assise (m) */
export const PL_MIN = 0.5
export const ZONE_PL = 1.5

/** Pl* (MPa) mesurés dans un sondage entre deux profondeurs */
function plDans(p: Project, sd: Sondage, d0: number, d1: number): number[] {
  const P = paramsOf('pressio').find((q) => q.id === 'Pls')
  if (!P) return []
  return (sd.data.pressio ?? []).filter((r) => r.z >= d0 - 1e-9 && r.z <= d1 + 1e-9).map((r) => pv('pressio', P, r, { proj: p, sd })).filter((v): v is number => ok(v))
}

/** Ancrage dans une formation entière : `layerId` = « form:<formation en minuscules> » (toutes ses couches, enchaînées) */
export const ANC_FORM = 'form:'
const cleForm = (l?: { name: string; form?: string }) => (l ? (l.form?.trim() || l.name).trim().toLowerCase() : '')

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
  const vide: LigneTerrass = { sd, pl, tn, zFini: null, zFF: null, profFini: null, profFF: null, deblai: null, remblai: null, couche: null, coucheId: null, purge: null, zNappe, nappeSrc: ok(t.nappeProj) ? 'projet' : zMes !== null ? 'mesuree' : null, fouille: null, emprise: null, sousNappe: null, blindage: [], plAss: null, plN: 0, plFaible: false, margeNappe: null, ancNom: null, ancH: null, toitAnc: null, zAssise: null, profAssise: null, hFond: null, margeNappeAssise: null, assiseForcee: false }
  if (!pl) return { ...vide, manque: 'aucune plateforme' }
  if (!ok(pl.zFini)) return { ...vide, manque: 'cote finie à saisir' }
  // avec des sous-sols, les terrassements partent du plancher du dernier sous-sol
  const zFini = zPlancherBas(pl) as number, zFF = r3(zFini - (ok(pl.ep) ? pl.ep : 0)), paroi = pl.bord === 'paroi'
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
    const fk = anc.layerId.startsWith(ANC_FORM) ? anc.layerId.slice(ANC_FORM.length) : null
    const dans = (layerId: string) => (fk !== null ? cleForm(p.layers.find((l) => l.id === layerId)) === fk : layerId === anc.layerId)
    const L = fk !== null ? p.layers.find((l) => cleForm(l) === fk) : p.layers.find((l) => l.id === anc.layerId)
    fond.ancNom = (fk !== null ? L?.form?.trim() || L?.name : L?.name) ?? null; fond.ancH = anc.h
    const dFF = Math.max(0, dh)
    const i0 = st.findIndex((x) => dans(x.layerId) && x.base > dFF + 1e-6)
    // formation : ses strates consécutives forment une seule couche d'ancrage
    let sa = i0 >= 0 ? { top: st[i0].top, base: st[i0].base } : null
    if (sa && fk !== null) for (let j = i0 + 1; j < st.length && dans(st[j].layerId) && Math.abs(st[j].top - sa.base) < 0.011; j++) sa.base = st[j].base
    let dAss: number | null = null
    if (sa) {
      const start = Math.max(sa.top, dFF)
      fond.toitAnc = r3(sa.top); dAss = r3(start + anc.h)
      if (dAss > sa.base + 1e-6) fond.noteAssise = sa.base >= Math.max(...st.map((x) => x.base)) - 1e-6 ? 'ancrage sous le fond du sondage' : 'ancrage au-delà de la couche'
    } else fond.noteAssise = st.some((x) => dans(x.layerId)) ? 'couche enlevée par le déblai' : 'couche non reconnue'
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
  if (fouille > seuil + 1e-9 && !paroi) blindage.push('fouille')
  if (ok(fond.hFond) && (fond.hFond as number) > seuil + 1e-9) blindage.push('tranchee')
  const pls = ok(fond.profAssise) ? plDans(p, sd, fond.profAssise as number, (fond.profAssise as number) + ZONE_PL) : []
  const plAss = pls.length ? r3(Math.min(...pls)) : null
  const bas = Math.min(zFouille, ok(fond.zAssise) ? (fond.zAssise as number) : Infinity)
  return {
    ...vide, ...fond, zFini, zFF,
    plAss, plN: pls.length, plFaible: plAss !== null && plAss < (ok(t.plMin) ? (t.plMin as number) : PL_MIN),
    fouille, paroi, emprise: paroi ? 0 : r3(fouille * (ok(t.talus) ? (t.talus as number) : TALUS)), blindage, stab: paroi ? undefined : stabTalus(p, sd, fouille, ok(t.talus) ? (t.talus as number) : TALUS),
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

/** Coefficient de foisonnement par défaut (transport des déblais) */
export const FOISON = 1.25

/** Couches réutilisables en remblai : choix de l'utilisateur, sinon toutes celles qui ne sont pas à purger */
export function reemploiIds(p: Project): Set<string> {
  const t = terrassOf(p)
  if (t.reemploi) return new Set(t.reemploi)
  const pur = new Set(purgeIds(p))
  return new Set(p.layers.map((l) => l.id).filter((id) => !pur.has(id)))
}

export interface VolCouche { layerId: string; /** épaisseur moyenne déblayée (m, moyenne sur les sondages de la plateforme) */ h: number; /** épaisseur moyenne purgée sous le fond de forme (m) */ hp: number; vol: number | null; volP: number | null; reemploi: boolean }
export interface BilanPlat {
  couches: VolCouche[]
  /** volumes en place (m³) : déblai réutilisable, déblai et purge à évacuer, besoin en remblai (remblai + comblement des purges) */
  reutil: number | null; evac: number | null; besoin: number | null
  /** excédent (> 0) ou déficit (< 0) de matériaux réutilisables, en place ; volume à transporter foisonné */
  solde: number | null; transport: number | null
  n: number
}

/** Volumes de déblai par nature de sol et bilan déblais / remblais d'une plateforme (épaisseurs moyennes aux sondages × surface) */
export function bilanPlateforme(p: Project, lignes: LigneTerrass[], pl: Plateforme): BilanPlat {
  const l = lignes.filter((x) => x.pl?.id === pl.id && x.deblai !== null)
  const S = ok(pl.surf) ? (pl.surf as number) : null, reu = reemploiIds(p), t = terrassOf(p), f = ok(t.foison) ? (t.foison as number) : FOISON
  const acc = new Map<string, { h: number; hp: number }>()
  l.forEach((x) => {
    const st = [...x.sd.strata].filter((q) => q.base > q.top)
    const d = x.deblai as number, dp = d + (x.purge ?? 0) // déblai jusqu'au fond de forme, purge en dessous
    st.forEach((q) => {
      const a = acc.get(q.layerId) ?? { h: 0, hp: 0 }
      a.h += Math.max(0, Math.min(q.base, d) - q.top)
      a.hp += Math.max(0, Math.min(q.base, dp) - Math.max(q.top, d))
      acc.set(q.layerId, a)
    })
  })
  const n = l.length || 1
  const couches: VolCouche[] = [...acc.entries()].map(([layerId, a]) => ({ layerId, h: r3(a.h / n), hp: r3(a.hp / n), vol: S !== null ? r3((a.h / n) * S) : null, volP: S !== null ? r3((a.hp / n) * S) : null, reemploi: reu.has(layerId) })).filter((c) => c.h > 0 || c.hp > 0)
  const ord = p.layers.map((q) => q.id); couches.sort((a, b) => ord.indexOf(a.layerId) - ord.indexOf(b.layerId))
  if (S === null || !l.length) return { couches, reutil: null, evac: null, besoin: null, solde: null, transport: null, n: l.length }
  const reutil = couches.filter((c) => c.reemploi).reduce((s, c) => s + (c.vol as number), 0)
  const evac = couches.reduce((s, c) => s + (c.reemploi ? 0 : (c.vol as number)) + (c.volP as number), 0)
  const hR = l.reduce((s, x) => s + (x.remblai as number) + (x.purge ?? 0), 0) / l.length
  const besoin = hR * S, solde = reutil - besoin
  return { couches, reutil: r3(reutil), evac: r3(evac), besoin: r3(besoin), solde: r3(solde), transport: r3((evac + Math.max(0, solde)) * f), n: l.length }
}
