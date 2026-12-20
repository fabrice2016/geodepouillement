import { create } from 'zustand'
import type { NomMode } from '../core/types'

export type Page = 'apercu' | 'bruts' | 'sondes' | 'sondages' | 'mesures' | 'coupe' | 'synthese' | 'plan' | 'profils' | 'print' | 'guide' | 'iso' | 'referentiel' | 'agress' | 'terrass' | 'eau'
export const PAGES: Page[] = ['apercu', 'bruts', 'sondes', 'sondages', 'mesures', 'coupe', 'synthese', 'plan', 'profils', 'print', 'guide', 'iso', 'referentiel', 'agress', 'terrass', 'eau']
export type Theme = 'light' | 'dark' | 'system'

const KEY = 'geodep-ui-v2'
let saveT: ReturnType<typeof setTimeout> | undefined
export interface CoupeCfg {
  sd: string | null; scale: number; orient: 'l' | 'p'; all: boolean; ecart?: string; ecartTxt?: string; off: Record<string, boolean>; offE: Record<string, boolean>; order: string[]
  g: Record<string, unknown>; tk: Record<string, Record<string, unknown>>; lit: Record<string, { col?: string; name?: string; litho?: string; fig?: string }>; pick: Record<string, boolean>
  zmin: number | null; zmax: number | null; model: string; hide: boolean; open: Record<string, boolean>; zoom: number; edit: string | null
  /** une page par coupe : l'échelle de chaque coupe est ajustée automatiquement (actif sauf si false) */
  fitAuto?: boolean
  /** échelle ajustée par coupe (« Ajuster sur une page ») : prioritaire sur `scale` */
  scales?: Record<string, number>
}
export const CP_INIT: CoupeCfg = { sd: null, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: {}, zmin: null, zmax: null, model: '', hide: false, open: { print: true, scale: true, trk: true }, zoom: 1, edit: null }
export interface IsoCfg {
  view: 'plan' | 'coupe' | '3d' | 'piezo'; rep: 'strati' | 'champ'; wm: 'hatch' | 'wedge' | 'off'; param: string; layer: string
  fop: number; fdist: number; rxf: number; fmode: 'smooth' | 'bands' | 'layer'; nlev: number; fint: 'lin' | 'idw'
  real: boolean; pxm: number; pts: boolean; /** lissage vertical des profils (m, écart-type du noyau gaussien) ; 0 = interpolation linéaire entre mesures */ liss?: number; /** étiquettes des valeurs à côté des points de mesure (coupes) */ ptVal?: boolean; lines: boolean; curves: boolean; pa: string; pb: string
  slice: boolean; sz: number; sh: number
  /** ne garder que les sondages d'un même type (préfixe du nom : SP, RT, EM…) ; '' = tous */
  typ?: string
  cmode: 'bands' | 'smooth' | 'lines'; lab: 'none' | 'name' | 'value' | 'both'; hulls: boolean
  pz: 'iso' | 'arrows' | 'both'; pzfill: boolean
  v3: 'vol' | 'tubes' | 'fence' | 'slab' | 'cont' | 'curves'; vreal: boolean; /** rendu réaliste : part du bloc gardée d'ouest en est (%), 100 = bloc entier */ vcut?: number; vgrass: boolean; ve: number; vop: number; xray: boolean; cw: number; ngf: boolean; names: boolean; volHide: string[]
  pal: string; palRev: boolean
  vcol: 'layer' | 'param'; tubes: boolean; vfield: 'cont' | 'layer'; wSurf: boolean; wVol: boolean; wFlow: boolean; wAnim: boolean; npor: number
  open: Record<string, boolean>
}
/** Fond de plan du plan d'implantation */
export interface PlanBg { base: string; /* 'none' ou l'identifiant d'un fond de features/plan/sources */ over: string[]; img: boolean; op: number; opOver: number
  /** rideau de comparaison : second fond affiché à gauche du rideau ('none' = pas de comparaison), position du rideau (0 à 1 de la largeur) */
  cmp?: string; cmpX?: number }
export const PLAN_BG: PlanBg = { base: 'none', over: [], img: true, op: 1, opOver: 0.7 }
export const ISO_INIT: IsoCfg = { view: 'coupe', pz: 'both', pzfill: true, rep: 'strati', wm: 'hatch', param: '', layer: '', fop: 0.9, fdist: 2, rxf: 1, fmode: 'smooth', nlev: 14, fint: 'idw', real: false, pxm: 14, pts: true, ptVal: true, lines: true, curves: false, pa: '', pb: '', slice: false, sz: 0, sh: 0.5, cmode: 'bands', lab: 'name', hulls: true, v3: 'vol', vreal: false, vgrass: true, ve: 2, vop: 1, xray: false, cw: 1, ngf: false, names: true, volHide: [], pal: 'spectral', palRev: false, vcol: 'layer', tubes: true, vfield: 'cont', wSurf: false, wVol: false, wFlow: false, wAnim: false, npor: 0.3, open: { champ: true, vue: true, piezo: true } }
interface Prefs {
  theme: Theme
  sidebar: boolean
  groupFilter: string // '' = tous, '__none' = sans groupe
  mesuresTest: string
  coupeMode: 'sondage' | 'multi'
  coupeTracks: string[] // pistes visibles (clés de TRACKS) ; vide = auto (celles qui ont des données)
  coupeLink: 'none' | 'delta' | 'same'
  coupeAxis: 'depth' | 'ngf'
  coupeScale: number // px par mètre
  coupeValues: boolean
  /** nom des couches affiché dans l'appli : stratigraphie (formation, défaut) ou lithologie */
  nomCouche: NomMode
  /** Coupe multi-sondages ordonnée le long d'un profil tracé sur le plan : az = direction du profil (°, 0 = nord, 90 = est), null = axe principal des sondages */
  /** coupe multi-sondages : ne garder qu'un type de sondage (préfixe du nom) ; '' = tous */
  coupeTyp?: string
  /** Terrassements : type de sondage retenu ; '' = tous */
  terrTyp?: string
  /** Terrassements, tableau « Au droit des sondages » : colonnes masquées et sondages écartés */
  terrHideCols?: string[]
  terrOffSd?: string[]
  /** Terrassements : blocs repliés (plats, sondages, volumes, vues) */
  terrPlie?: string[]
  coupeProfil: { on: boolean; az: number | null; /** encart du plan affiché (le fermer garde l'ordre du profil) */ encart?: boolean; /** longueur du profil côtés A et B (m depuis le pivot) : les sondages au-delà sont exclus */ lim?: { a: number | null; b: number | null } | null }
  synthScope: string // 'all' | 'grp:<nom>' | 'sd:<id>'
  synthCompact: boolean
  /** synthèse globale par couche (défaut) ou par formation (colonne Formation des couches) */
  synthBy: 'couche' | 'formation'
  planLabels: boolean
  /** quadrillage en coordonnées du plan d'implantation (lignes et valeurs) */
  planGrid?: boolean
  /** valeurs écrites à côté des points des profils de sondage (pressiométrique, SPT, hydrique) */
  profEtiq?: boolean
  /** rayon de la légende géologique autour du chantier (m) */
  geolR?: number
  /** onglet ouvert de la page Étalonnage & calibrage */
  etalTab?: 'sondes' | 'forage'
  planBg: PlanBg
  rawSel: string
  cp: CoupeCfg
  iso: IsoCfg
  seuils: Record<string, { mode?: 'guide' | 'perso'; p?: string; n?: string[]; byP?: Record<string, number[] | null> }>
  density: 'compact' | 'confort' | 'tactile'
  printLogo: string
  printModels: Record<string, Record<string, unknown>>
  printSel: string[]
  printScale: number
  printZ0: number | null
  printZ1: number | null
  printFmt: 'A4' | 'A3'
  printOri: 'landscape' | 'portrait'
  printMargin: number
  printStep: number
  printAll: boolean
  printValues: boolean
  printHdr: Record<string, Record<string, string>>
  rawMode: 'native' | 'advanced'
  symCustom: { id: string; name: string; src: string }[] // plan : tampons (images) importés par l'utilisateur, utilisables comme icônes de sondage
  symMap: Record<string, string> // plan : icône choisie pour chaque type de sondage (type → nom d'icône) ; vide = icône d'origine
  pressioSnap: boolean // pressiomètre : repères p1 / p2 / pf aimantés aux paliers, pour tous les essais
  labHideCols: string[]; labOffTests: string[] // synthèse labo : colonnes masquées, essais exclus
  agHideCols: string[]; agOff: string[] // agressivité : colonnes masquées (« sol:SO4 »…), échantillons exclus (« sondage|z|zb »)
  mgHideCols: string[]; mgOffTests: string[] // modèle géotechnique
  planPrint: Record<string, unknown> // réglages de l'impression du plan (feuille, échelles, cartouche)
  chaussee: { voie: string; trafic: string; mat: string; zone: boolean; over: Record<string, { cls?: string; etat?: string }> } // plate-forme et corps de chaussée
  pfHideCols: string[] // synthèse des profils : colonnes masquées
  syHideCols: string[]; syOffTests: string[] // synthèse par couche
  /** blocs « Réglages avancés » ouverts (identifiants), mémorisés d'une session à l'autre */
  avance?: string[]
}
const defaults: Prefs = {
  labHideCols: [], labOffTests: [], agHideCols: [], agOff: [], mgHideCols: [], mgOffTests: [], planPrint: {}, chaussee: { voie: 'liaison', trafic: 'T2', mat: 'GN', zone: false, over: {} }, pfHideCols: [], syHideCols: [], syOffTests: [], theme: 'system', sidebar: true, groupFilter: '', mesuresTest: 'pressio', coupeMode: 'sondage', coupeTracks: [], coupeLink: 'none',
  coupeAxis: 'depth', coupeScale: 18, coupeValues: true, nomCouche: 'strat', coupeProfil: { on: false, az: null }, synthScope: 'all', synthCompact: false, synthBy: 'couche', planLabels: true, planBg: PLAN_BG, rawSel: '', cp: CP_INIT, iso: ISO_INIT, seuils: {}, density: 'confort', printLogo: '', printModels: {}, rawMode: 'native', symMap: {}, symCustom: [], pressioSnap: false, printSel: [], printScale: 100, printZ0: null, printZ1: null, printFmt: 'A4', printOri: 'landscape', printMargin: 8, printStep: 0, printAll: false, printValues: true, printHdr: {},
}
function load(): Prefs {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return defaults }
}
interface UI extends Prefs {
  set: (patch: Partial<Prefs>) => void
  page: Page
  setPage: (p: Page) => void
  cmdOpen: boolean
  setCmd: (v: boolean) => void
  helpOpen: boolean
  setHelp: (v: boolean) => void
}
const pageFromHash = (): Page => {
  const h = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] as Page
  return PAGES.includes(h) ? h : 'apercu'
}
export const useUI = create<UI>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch)
    const { set: _s, page: _p, setPage: _sp, cmdOpen: _c, setCmd: _sc, helpOpen: _h, setHelp: _sh, ...prefs } = get()
    void _s; void _p; void _sp; void _c; void _sc; void _h; void _sh
    // écriture regroupée : un curseur qui bouge ne réécrit pas toutes les préférences à chaque pas
    clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* ignoré */ } }, 250)
    if ('seuils' in patch) syncLegacySeuils(get().seuils)
  },
  page: pageFromHash(),
  setPage: (p) => { if (location.hash !== '#/' + p) location.hash = '#/' + p; set({ page: p }) },
  cmdOpen: false,
  setCmd: (v) => set({ cmdOpen: v }),
  helpOpen: false,
  setHelp: (v) => set({ helpOpen: v }),
}))
window.addEventListener('hashchange', () => useUI.setState({ page: pageFromHash() }))

/* Seuils d'interprétation utilisés par le moteur de dépouillement */
const LEGACY_SEUILS = 'dep.seuils'
function syncLegacySeuils(v: Prefs['seuils']) {
  try { const s = JSON.stringify(v ?? {}); if (localStorage.getItem(LEGACY_SEUILS) !== s) localStorage.setItem(LEGACY_SEUILS, s) } catch { /* ignoré */ }
}
try {
  // au démarrage : reprendre les seuils du moteur complet s'ils sont seuls à exister, sinon les lui transmettre
  const own = useUI.getState().seuils, leg = JSON.parse(localStorage.getItem(LEGACY_SEUILS) || '{}')
  if (!Object.keys(own ?? {}).length && Object.keys(leg).length) useUI.getState().set({ seuils: leg })
  else syncLegacySeuils(own)
} catch { /* ignoré */ }
window.addEventListener('storage', (e) => {
  if (e.key !== LEGACY_SEUILS || e.newValue === null) return
  try { const v = JSON.parse(e.newValue); if (JSON.stringify(v) !== JSON.stringify(useUI.getState().seuils)) useUI.getState().set({ seuils: v }) } catch { /* ignoré */ }
})

export function applyDensity(d: 'compact' | 'confort' | 'tactile') {
  document.documentElement.style.fontSize = d === 'compact' ? '14px' : d === 'tactile' ? '18px' : '16px'
}
export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
