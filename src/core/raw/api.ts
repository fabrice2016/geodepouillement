// @ts-ignore
import { createEngine } from './engine.js'
import type { Project } from '../types'

export type Statut = 'retenu' | 'ecarte' | 'revoir'
export const STATUTS: Record<Statut, string> = { retenu: 'Retenu', ecarte: 'Écarté', revoir: 'À revoir' }
/**
 * Motif d'écart ou de mise à revoir : texte libre, porté par l'essai (e.motif) ou, pour un paramètre écarté seul,
 * par e.motifP[paramètre]. Propositions courantes par type d'essai, puis communes.
 */
const MOTIFS_COMMUNS = ['Valeur aberrante', 'Erreur de saisie', 'Essai incomplet ou interrompu', 'Terrain remanié', 'Doublon', 'Hors de la couche étudiée']
const MOTIFS_ESSAI: Record<string, string[]> = {
  pressio: ['Sonde éclatée', 'Forage remanié (paroi dégradée)', 'Courbe non exploitable (pf mal défini)', 'Pression limite non atteinte', 'Fluage anormal', 'Volume limite atteint trop tôt'],
  spt: ['Refus', 'Remontée de sable dans le tubage', 'Caillou ou bloc'],
  penetro: ['Refus', 'Frottement latéral parasite', 'Caillou ou bloc'],
  forage: ['Arrêt ou reprise de forage', 'Changement d’outil', 'Capteur défaillant'],
}
export const motifsPour = (key: string): string[] => [...(MOTIFS_ESSAI[key] ?? []), ...MOTIFS_COMMUNS]
/** motif d'un essai, ou d'un paramètre écarté seul */
export const motifDe = (e: Essai, param?: string): string => (param && e.motifP?.[param]) || (e.statut !== 'retenu' ? e.motif ?? '' : '')
export interface Essai {
  id: string; sd: string; key: string; z: number; statut: Statut; com: string
  par: Record<string, any>; calib: Record<string, any>; brut: Record<string, number | null>[]
  bornes: { auto?: boolean; i1?: number; i2?: number; pf?: number | null; extrap?: boolean }; p0: { mode: 'calc' | 'saisi'; val: number | null }
  sonde: string | null; maj?: string; ovr?: Record<string, number>; [k: string]: any
}
export interface Sonde { id: string; name: string; [k: string]: any }
/** Constantes d'une foreuse recopiées dans les essais MWD rattachés */
export const FOREUSE_CST = [
  { k: 'Sv', l: 'Sv : section du vérin de poussée', u: 'cm²', d: 2 }, { k: 'km', l: 'km : constante du moteur de rotation', u: 'N·m/bar', d: 3 },
  { k: 'Dt', l: 'Dt : diamètre du taillant', u: 'mm', d: 0 }, { k: 'Nrot', l: 'Vitesse de rotation', u: 'tr/min', d: 0 },
] as const
/** Étalonnage à vide (début / fin de forage) des paramètres VIA, PO, CR, PI */
export const FOREUSE_CAL = [
  { p: 'VIA', u: 'm/h', d: 'cVIAd', f: 'cVIAf' }, { p: 'PO', u: 'bar', d: 'cPOd', f: 'cPOf' },
  { p: 'CR', u: 'bar', d: 'cCRd', f: 'cCRf' }, { p: 'PI', u: 'bar', d: 'cPId', f: 'cPIf' },
] as const
/** Foreuse (atelier de forage) : constantes et étalonnage à vide proposé par défaut aux forages rattachés */
export interface Foreuse { id: string; nom: string; cal: Record<string, number | null>; com: string; [k: string]: any }
export interface RawResult {
  out: Record<string, number | null>; flags: { l: string; t: string }[]; kpis?: { l: string; v: string; u: string; na?: boolean; adj?: boolean }[]
  chips?: [string, string][]; rows?: Record<string, number | null>[]; pts?: any[]; n?: number; [k: string]: any
}
export interface ColSpec { k: string; l: string; u: string; procs?: string[] }
export interface Champ { k: string; t?: 'num' | 'choice'; l: string; u?: string; def: any; help?: string; opts?: Record<string, string>; si?: Record<string, string> }
export interface Catalogue {
  key: string; label: string; norme: string; short?: string; gen?: boolean; profile?: boolean
  champs: Champ[]; brut: { cols: ColSpec[]; si?: Record<string, string> } | null
  calib: { champs: Champ[]; tables: { k: string; l: string; cols: string[]; help?: string }[] }
  sorties: { k: string; l: string; u: string; d: number }[]; verifier: string[]
}

const S: any = { proj: null, dep: { fv: 2, essais: [], sondes: [] } }
export const engine = createEngine(S)
export const CAT: Record<string, Catalogue> = engine.CATALOGUE

export const depOf = (p: Project): { essais: Essai[]; sondes: Sonde[]; foreuses: Foreuse[] } => {
  const d = p.depouillement as any
  return { essais: d?.essais ?? [], sondes: d?.sondes ?? [], foreuses: d?.foreuses ?? [] }
}

let last: Project | null = null
const sondagesMetaChanged = (a: Project, b: Project) => {
  if (a.sondages === b.sondages) return false
  if (a.sondages.length !== b.sondages.length) return true
  return a.sondages.some((s, i) => {
    const t = b.sondages[i]
    if (s === t) return false
    for (const k of new Set([...Object.keys(s), ...Object.keys(t)])) if (k !== 'data' && (s as any)[k] !== (t as any)[k]) return true
    return false
  })
}
/** Aligne le moteur sur le projet courant (appelé avant tout calcul) */
export function useEngineFor(project: Project) {
  if (project === last) return engine
  const prev = last
  last = project
  S.proj = { ...project, sondages: project.sondages.map(({ data, ...s }) => ({ ...s, ...data })) }
  const dep = depOf(project)
  S.dep = { fv: 2, essais: dep.essais, sondes: dep.sondes }
  // Le cache du moteur (par essai) n'est invalidé que si ce dont dépend un calcul change : couches, paramètres,
  // sondes, ou un sondage hors mesures (strates, nappe, cote, équipement…). Modifier un essai ne recalcule que lui.
  if (!prev || prev.layers !== project.layers || prev.par !== project.par || depOf(prev).sondes !== dep.sondes || sondagesMetaChanged(prev, project)) engine.touchAll()
  return engine
}
/** État de travail du moteur pendant un import : essais et sondes du lot en cours de construction (newEssai reprend les réglages du dernier essai du sondage, lot compris) */
export function withWorkingDep<T>(project: Project, dep: { essais: Essai[]; sondes: Sonde[] }, fn: () => T): T {
  const keep = { proj: S.proj, dep: S.dep }
  S.proj = { ...project, sondages: project.sondages.map(({ data, ...s }) => ({ ...s, ...data })) }
  S.dep = { fv: 2, essais: dep.essais, sondes: dep.sondes }
  engine.touchAll()
  try { return fn() } finally { S.proj = keep.proj; S.dep = keep.dep; last = null; engine.touchAll() }
}
/** Projet « à plat » vu par le moteur (pour les calculs d'essais temporaires) */
export const engineProject = (project: Project): any => { useEngineFor(project); return S.proj }
export const computeEssai = (project: Project, e: Essai): RawResult => useEngineFor(project).compute(e)

/** Normalise le bloc « dépouillement » d'un projet importé */
export function normalizeDep(dep: any, sondageIds: Set<string>) {
  if (!dep || !Array.isArray(dep.essais)) return dep
  const essais = dep.essais.map((e: any) => engine.normEssai(JSON.parse(JSON.stringify(e)))).filter((e: any) => e && sondageIds.has(e.sd))
  return { ...dep, essais, sondes: Array.isArray(dep.sondes) ? dep.sondes : [], foreuses: Array.isArray(dep.foreuses) ? dep.foreuses.filter((f: any) => f && f.id).map((f: any) => ({ nom: 'Foreuse', com: '', ...f, cal: f.cal && typeof f.cal === 'object' ? f.cal : {} })) : [] }
}

/** Ligne(s) transmise(s) à la synthèse pour un essai retenu */
export const rowsFor = (project: Project, e: Essai): any[] => {
  const eng = useEngineFor(project)
  return eng.rowsGD(e, e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key)
}
export const headline = (project: Project, e: Essai): string => {
  const C = CAT[e.key]
  const R = computeEssai(project, e)
  const s = C.sorties.slice(0, 2).map((x) => (typeof R.out?.[x.k] === 'number' ? `${x.l} ${R.out[x.k]!.toLocaleString('fr-FR', { maximumFractionDigits: x.d })}` : null)).filter(Boolean)
  if (s.length) return s.join(' · ')
  return R.n ? `${R.n} mesures` : ''
}
export const newEssaiFor = (project: Project, key: string, sdId: string, z: number): Essai => {
  const eng = useEngineFor(project)
  return eng.newEssai(key, sdId, z)
}
export const resultOf = (project: Project, e: Essai) => useEngineFor(project).resultOf(e)

export const sondeCalc = (project: Project, s: Sonde): any => useEngineFor(project).sondeCalc(s)
export const SONDE_CAT: Record<string, { l: string; lc: number; lt: number; V0: [number, number]; pe: number; a: number }> = engine.SONDE_CAT
export const PE_METHODES: Record<string, string> = engine.PE_METHODES
export const newSonde = (nom: string): Sonde => engine.newSonde(nom)
export const normSonde = (s: Sonde): Sonde => engine.normSonde(JSON.parse(JSON.stringify(s)))

export interface LabViz { title: string; sub: string; W: number; H: number; g: string; aria: string; tc: string; plot: string }
export const labVizOf = (project: Project, e: Essai): LabViz | null => { try { return useEngineFor(project).labViz(e) } catch (err) { console.error(err); return null } }
export const LAB_REP = ['granulo', 'oedo', 'boite', 'spt']
