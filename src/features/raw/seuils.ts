import { ok } from '@/core/geocore'
import { GD_FAM, GD_GRID, gdCls, gdFam } from '@/features/guide/guide'

/** Définition des paramètres de découpage en couches, par type d'essai (reprise de l'application d'origine) */
export interface SeuilParam { l: string; u: string; t: number[] | null; d: number }
export interface SeuilDef { l: string; n: string[]; p: string; P: Record<string, SeuilParam> }
export const SEUIL_DEF: Record<string, SeuilDef> = {
  pdg: { l: 'Pénétromètre dynamique', n: ['meuble', 'moyen', 'compact', 'très compact'], p: 'qd', P: { qd: { l: 'qd', u: 'MPa', t: [2, 5, 10], d: 1 }, nd: { l: 'Nd10', u: 'coups/10 cm', t: null, d: 0 }, cr: { l: 'couple', u: 'N·m', t: null, d: 0 } } },
  cpt: { l: 'CPT', n: ['mou', 'moyen', 'ferme', 'très ferme'], p: 'qc', P: { qc: { l: 'qc', u: 'MPa', t: [1, 5, 15], d: 1 }, fs: { l: 'fs', u: 'MPa', t: null, d: 3 }, u2: { l: 'u2', u: 'kPa', t: null, d: 0 }, rf: { l: 'Rf = fs/qc', u: '%', t: [1, 2, 4], d: 1 } } },
  pressio: { l: 'Pressiomètre', n: ['mou', 'moyen', 'ferme', 'très ferme'], p: 'Pl', P: { Pn: { l: 'p*LM', u: 'MPa', t: [0.4, 1.2, 2], d: 2 }, Pl: { l: 'pLM', u: 'MPa', t: [0.4, 1.2, 3], d: 2 }, EM: { l: 'EM', u: 'MPa', t: [5, 15, 40], d: 1 }, Pf: { l: 'pfM', u: 'MPa', t: null, d: 2 } } },
  forage: { l: 'Paramètres de forage', n: ['très décomprimé', 'décomprimé', 'compact', 'horizon dur'], p: 'Ir', P: { Ir: { l: 'Ir', u: '', t: [0.3, 0.5, 0.8], d: 2 }, Es: { l: 'Es : énergie spécifique (Teale)', u: 'MJ/m³', t: null, d: 1 }, Rdn: { l: 'Rd net = PO net · CR net / VIA', u: '', t: null, d: 0 }, POn: { l: 'PO net', u: 'bar', t: null, d: 0 }, CRn: { l: 'CR net', u: 'bar', t: null, d: 0 }, CR: { l: 'CR', u: 'bar', t: null, d: 0 }, VIA: { l: 'VIA', u: 'm/h', t: null, d: 0 }, PO: { l: 'PO', u: 'bar', t: null, d: 0 }, PI: { l: 'PI', u: 'bar', t: null, d: 1 }, Id: { l: 'Id', u: '', t: null, d: 1 } } },
}
/** Types pour lesquels le classement « guide ISO 22476 » existe, avec la grille et le paramètre associés */
export const GD_STRIP: Record<string, { p: string; gk: 'pmt' | 'cpt' | 'dp' }> = { pressio: { p: 'Pl', gk: 'pmt' }, cpt: { p: 'qc', gk: 'cpt' }, pdg: { p: 'qd', gk: 'dp' } }

export interface SeuilSetting { mode?: 'guide' | 'perso'; p?: string; n?: string[]; byP?: Record<string, number[] | null> }
export type SeuilPrefs = Record<string, SeuilSetting>

export interface SeuilGet { guide: boolean; k: string; p: string; P: SeuilParam; t: number[] | null; n: string[]; l: string; gk?: 'pmt' | 'cpt' | 'dp' }
/** Réglage effectif : `raw` = réglage personnalisé même si le mode guide est actif (pour l'éditeur) */
export function seuilGet(prefs: SeuilPrefs, k: string, pOv?: string, raw?: boolean): SeuilGet {
  const d = SEUIL_DEF[k], u = prefs[k] ?? {}
  const pk = pOv && d.P[pOv] ? pOv : u.p && d.P[u.p] ? u.p : d.p
  const P = d.P[pk], bt = u.byP?.[pk]
  const base: SeuilGet = {
    guide: false, k, p: pk, P, l: d.l,
    t: Array.isArray(bt) && bt.length === 3 && bt.every(ok) ? bt : u.byP && pk in u.byP ? null : P.t,
    n: Array.isArray(u.n) && u.n.length === 4 ? u.n.map((x, i) => String(x || '').trim() || d.n[i]) : d.n,
  }
  if (raw || pOv || !GD_STRIP[k]) return base
  if (u.mode === 'perso') return base
  return { ...base, guide: true, gk: GD_STRIP[k].gk, p: GD_STRIP[k].p, P: d.P[GD_STRIP[k].p], t: d.P[GD_STRIP[k].p].t }
}

export type ClsFn = (m: number, seg?: { top: number; base: number }) => [number, string, number]
/** Classement d'une valeur : grille du guide selon la lithologie au milieu du segment, sinon trois seuils (automatiques si vides) */
export function seuilCls(g: SeuilGet, vals: (number | null)[], layerName: (z: number) => string): ClsFn {
  const manual = (): ClsFn => {
    let t = g.t
    if (!t) { const v = vals.filter(ok).sort((a, b) => a - b), n = v.length; t = n ? [v[Math.floor(n / 3)], v[Math.floor((n * 2) / 3)], v[Math.min(n - 1, Math.floor(n * 0.92))]] : [1, 2, 3] }
    const T = t
    return (m) => { const i = m < T[0] ? 0 : m < T[1] ? 1 : m < T[2] ? 2 : 3; return [i, g.n[i], 4] }
  }
  const fb = manual()
  if (!g.guide || !g.gk) return fb
  const G = GD_GRID[g.gk]
  return (m, seg) => {
    const z = seg ? (seg.top + seg.base) / 2 : null
    const fam = z !== null ? gdFam(layerName(z)) : null
    const gr = g.gk === 'dp' ? G.all : fam ? G[fam] : null
    if (!gr) return fb(m)
    const c = gdCls(gr, m) as string
    return [gr.n.indexOf(c), (g.gk === 'dp' ? '' : (GD_FAM[fam as string] ?? '') + ' : ') + c, gr.n.length]
  }
}
