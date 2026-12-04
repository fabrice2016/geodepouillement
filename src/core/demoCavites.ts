/**
 * Jeu d'essai « forages avec cavités » : paramètres de forage (MWD) synthétiques, avec vides francs, vide bridé par la retenue,
 * terrain décomprimé et bourrage, pour tester la détection par concomitance (VIA, PO, CR, PI, PR) et les rendus (profil, coupe).
 * Généré à la volée (graine fixe, résultat identique à chaque chargement) à partir des couches du projet de démonstration.
 */
export type CavKind = 'vide' | 'bride' | 'decomp' | 'bourrage'
export interface Cav { z0: number; z1: number; kind: CavKind }
export interface CavSondage { name: string; note: string; cav: Cav[] }

export const CAV_SONDAGES: CavSondage[] = [
  { name: 'MWD-T1', note: 'Témoin : craie saine, aucune anomalie', cav: [] },
  { name: 'MWD-C1', note: 'Vide franc de 1,2 m sous un terrain décomprimé', cav: [{ z0: 11.6, z1: 12.4, kind: 'decomp' }, { z0: 12.4, z1: 13.6, kind: 'vide' }] },
  { name: 'MWD-C2', note: 'Petit vide (0,3 m) et vide bridé par la retenue', cav: [{ z0: 18.0, z1: 18.3, kind: 'vide' }, { z0: 24.0, z1: 24.6, kind: 'bride' }] },
  { name: 'MWD-C3', note: 'Cavité remblayée : bourrage argileux, sans vide', cav: [{ z0: 15.0, z1: 17.0, kind: 'bourrage' }] },
  { name: 'MWD-C4', note: 'Marnière à deux niveaux : deux vides, décompression entre', cav: [{ z0: 9.8, z1: 10.2, kind: 'vide' }, { z0: 10.2, z1: 11.0, kind: 'decomp' }, { z0: 14.5, z1: 15.5, kind: 'vide' }] },
]

/** Étalonnage à vide (capteur hors sol), début et fin de forage : la dérive est répartie linéairement avec la profondeur */
const CAL = { VIA: [216, 222], PO: [4, 7], CR: [3, 6], PI: [0.3, 0.6] }
const ZMAX = 30, STEP = 0.05
const rd = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d

function rng(seed: number) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

/** Lithologie du site : limon, argile à silex, craie */
const STRATA = [
  { top: 0, base: 3, layer: 'Limon', via: 105, po: 34, cr: 22 },
  { top: 3, base: 8, layer: 'Argile à silex', via: 55, po: 52, cr: 31 },
  { top: 8, base: ZMAX + 0.2, layer: 'Craie', via: 38, po: 62, cr: 38 },
]

function profile(cav: Cav[], seed: number) {
  const r = rng(seed), n = (a: number) => (r() - 0.5) * 2 * a
  const rows: { z: number; VIA: number; PO: number; CR: number; PI: number; PR: number }[] = []
  const nz = Math.round(ZMAX / STEP)
  for (let i = 0; i <= nz; i++) {
    const z = rd(i * STEP, 2), t = z / ZMAX
    const lin = (c: number[]) => c[0] + (c[1] - c[0]) * t
    const st = STRATA.find((s) => z >= s.top && z < s.base) ?? STRATA[2]
    // petites variations lentes : bancs plus ou moins durs
    const slow = Math.sin(z * 1.7) * 0.08 + Math.sin(z * 0.43 + seed) * 0.06
    let VIA = st.via * (1 + slow) * (1 + n(0.12)), PO = lin(CAL.PO) + st.po * (1 - slow) * (1 + n(0.06)), CR = lin(CAL.CR) + st.cr * (1 - slow) * (1 + n(0.07))
    let PI = 8 + n(0.8), PR = 4 + n(0.35)
    const c = cav.find((q) => z >= q.z0 && z <= q.z1)
    if (c?.kind === 'vide') { VIA = rd(214 + r() * 10, 1); PO = lin(CAL.PO) + r() * 1.5; CR = lin(CAL.CR) + r() * 1; PI = 0.6 + r() * 0.6 }
    else if (c?.kind === 'bride') { VIA = 95 + r() * 30; PO = lin(CAL.PO) + r() * 1.5; CR = lin(CAL.CR) + r() * 1; PI = 1 + r(); PR = 19 + r() * 4 }
    else if (c?.kind === 'decomp') { VIA = st.via * (1.8 + r() * 0.5); PO = lin(CAL.PO) + (PO - lin(CAL.PO)) * 0.6; CR = lin(CAL.CR) + (CR - lin(CAL.CR)) * 0.7; PI = 2 + r() }
    else if (c?.kind === 'bourrage') { VIA = st.via * (1.9 + r() * 0.4); PO = lin(CAL.PO) + (PO - lin(CAL.PO)) * 0.7; CR = lin(CAL.CR) + (CR - lin(CAL.CR)) * 0.75; PI = 12 + r() * 2 }
    rows.push({ z, VIA: rd(Math.max(1, VIA)), PO: rd(PO), CR: rd(CR), PI: rd(Math.max(0.1, PI)), PR: rd(PR) })
  }
  return rows
}

const uid = (p: string, k: number) => `${p}${k}`

/** Projet de démonstration « cavités » : reprend les réglages et couches du projet de démonstration (JSON d'origine) */
export function buildCavitesDemo(base: any) {
  const lay = (name: string, id: string, color: string, gam: number, from: any) => ({ ...from, id, name, color, gam })
  const L1 = base.layers.find((l: any) => /limon/i.test(l.name)) ?? base.layers[0]
  const layers = [lay('Limon', 'LC1', L1.color, 19, L1), lay('Argile à silex', 'LC2', '#b08a6b', 20, L1), lay('Craie', 'LC3', '#ece8dc', 21, L1)]
  const lid = { Limon: 'LC1', 'Argile à silex': 'LC2', Craie: 'LC3' } as Record<string, string>
  const sondages = CAV_SONDAGES.map((s, k) => ({
    id: uid('MC', k + 1), name: s.name, grp: 'Cavités (essai)', zt: 20, nappe: 14, px: k * 9, py: 0, com: s.note,
    strata: STRATA.map((q) => ({ top: q.top, base: q.base, layerId: lid[q.layer] })),
  }))
  const essais = CAV_SONDAGES.map((s, k) => ({
    id: uid('EC', k + 1), sd: uid('MC', k + 1), key: 'forage', z: 0, statut: 'retenu', com: s.note,
    par: { ztn: 'oui', cVIAd: CAL.VIA[0], cVIAf: CAL.VIA[1], cPOd: CAL.PO[0], cPOf: CAL.PO[1], cCRd: CAL.CR[0], cCRf: CAL.CR[1], cPId: CAL.PI[0], cPIf: CAL.PI[1], Sv: null, km: null, Dt: null, Nrot: null },
    calib: {}, brut: profile(s.cav, 1000 + k * 7919), bornes: { auto: true, pf: null }, p0: { mode: 'calc', val: null },
    maj: '2026-01-01T00:00:00.000Z', sonde: null, calibEff: {}, resultat: { norme: 'NF EN ISO 22476-15', calcul: 'auto' },
  }))
  return {
    ...base, name: 'Démonstration : forages avec cavités (MWD)', layers, sondages, activeId: 'MC2', ngf: false,
    depouillement: { ...base.depouillement, essais, sondes: [], note: 'Données de forage synthétiques pour tester la détection de cavités.' },
  }
}
