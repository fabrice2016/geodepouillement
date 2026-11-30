import { create } from 'zustand'

export type Page = 'apercu' | 'bruts' | 'sondes' | 'sondages' | 'mesures' | 'coupe' | 'synthese' | 'plan' | 'profils' | 'print' | 'guide' | 'iso' | 'referentiel'
export const PAGES: Page[] = ['apercu', 'bruts', 'sondes', 'sondages', 'mesures', 'coupe', 'synthese', 'plan', 'profils', 'print', 'guide', 'iso', 'referentiel']
export type Theme = 'light' | 'dark' | 'system'

const KEY = 'geodep-ui-v2'
export interface CoupeCfg {
  sd: string | null; scale: number; orient: 'l' | 'p'; all: boolean; off: Record<string, boolean>; offE: Record<string, boolean>; order: string[]
  g: Record<string, unknown>; tk: Record<string, Record<string, unknown>>; lit: Record<string, { col?: string; name?: string; fig?: string }>; pick: Record<string, boolean>
  zmin: number | null; zmax: number | null; model: string; hide: boolean; open: Record<string, boolean>; zoom: number; edit: string | null
}
export const CP_INIT: CoupeCfg = { sd: null, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: {}, zmin: null, zmax: null, model: '', hide: false, open: { print: true, scale: true, trk: true }, zoom: 1, edit: null }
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
  synthScope: string // 'all' | 'grp:<nom>' | 'sd:<id>'
  synthCompact: boolean
  planLabels: boolean
  rawSel: string
  cp: CoupeCfg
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
}
const defaults: Prefs = {
  theme: 'system', sidebar: true, groupFilter: '', mesuresTest: 'pressio', coupeMode: 'sondage', coupeTracks: [], coupeLink: 'none',
  coupeAxis: 'depth', coupeScale: 18, coupeValues: true, synthScope: 'all', synthCompact: false, planLabels: true, rawSel: '', cp: CP_INIT, seuils: {}, density: 'confort', printLogo: '', printModels: {}, rawMode: 'native', printSel: [], printScale: 100, printZ0: null, printZ1: null, printFmt: 'A4', printOri: 'landscape', printMargin: 8, printStep: 0, printAll: false, printValues: true, printHdr: {},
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
}
const pageFromHash = (): Page => {
  const h = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] as Page
  return PAGES.includes(h) ? h : 'apercu'
}
export const useUI = create<UI>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch)
    const { set: _s, page: _p, setPage: _sp, cmdOpen: _c, setCmd: _sc, ...prefs } = get()
    void _s; void _p; void _sp; void _c; void _sc
    try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* ignoré */ }
  },
  page: pageFromHash(),
  setPage: (p) => { if (location.hash !== '#/' + p) location.hash = '#/' + p; set({ page: p }) },
  cmdOpen: false,
  setCmd: (v) => set({ cmdOpen: v }),
}))
window.addEventListener('hashchange', () => useUI.setState({ page: pageFromHash() }))

export function applyDensity(d: 'compact' | 'confort' | 'tactile') {
  document.documentElement.style.fontSize = d === 'compact' ? '14px' : d === 'tactile' ? '18px' : '16px'
}
export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
