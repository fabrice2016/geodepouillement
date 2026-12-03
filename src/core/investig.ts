import { DATA_KEYS, TEST } from './catalog'
import { depthMax } from './calc'
import type { Sondage } from './types'
import { ok } from './geocore'

/** Tableau récapitulatif des investigations (sondage, type, profondeur, essais en place, analyses au laboratoire) */
export interface InvRow { names: string; type: string; prof: number; essais: string[]; labo: string[]; typeSpan?: number }

const fmt = (v: number, d = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 }).replace(/ /g, ' ')
const PRIO = ['pressio', 'cpt', 'pdg', 'spt', 'panda', 'dmt', 'scisso', 'forage']
const TYPE: Record<string, string> = { pressio: 'Pressiométrique', cpt: 'Pénétrométrique statique (CPT)', pdg: 'Pénétrométrique dynamique', spt: 'Sondage avec SPT', panda: 'Pénétrométrique léger (Panda)', dmt: 'Dilatométrique (DMT)', scisso: 'Scissométrique', forage: 'Sondage destructif' }
const rowsOf = (s: Sondage, k: string) => (s.data[k] ?? []).filter((r) => ok(r.z)) as { z: number }[]

/** Pas entre essais : de la plus petite à la plus grande valeur courante (arrondies à 0,5 m), sans les écarts isolés */
function pas(zs: number[]): string {
  if (zs.length < 3) return ''
  const z = [...zs].sort((a, b) => a - b), g = z.slice(1).map((v, i) => Math.round(((v - z[i]) * 2)) / 2).filter((v) => v > 0).sort((a, b) => a - b)
  if (g.length < 2) return ''
  const lo = g[Math.floor((g.length - 1) * 0.1)], hi = g[Math.ceil((g.length - 1) * 0.9)]
  return lo === hi ? ` tous les ${fmt(lo)} m` : ` tous les ${fmt(lo)} à ${fmt(hi)} m`
}

function essaisOf(s: Sondage): string[] {
  const out: string[] = []
  for (const k of DATA_KEYS.filter((x) => TEST[x]?.tab === 'insitu')) {
    const r = rowsOf(s, k)
    if (!r.length) continue
    const T = TEST[k], n = r.length
    if (T.cont) { out.push(`${T.label} jusqu’à ${fmt(Math.max(...r.map((x) => x.z)))} m`); continue }
    const noun = k === 'pressio' ? (n > 1 ? 'essais pressiométriques' : 'essai pressiométrique') : k === 'spt' ? (n > 1 ? 'essais SPT' : 'essai SPT') : (n > 1 ? `× ${T.label}` : T.label)
    out.push(`${n} ${noun}${pas(r.map((x) => x.z))}`)
  }
  return out
}
function laboOf(s: Sondage): string[] {
  const out: string[] = []
  for (const k of DATA_KEYS.filter((x) => TEST[x]?.tab === 'labo')) {
    const n = (s.data[k] ?? []).length
    if (!n) continue
    out.push(k === 'agsol' ? `${n} analyse${n > 1 ? 's' : ''} d’agressivité du sol vis-à-vis du béton` : k === 'ageau' ? `${n} analyse${n > 1 ? 's' : ''} d’agressivité de l’eau` : `${n} × ${TEST[k].label}`)
  }
  return out
}
const typeOf = (s: Sondage) => { const k = PRIO.find((x) => rowsOf(s, x).length) ?? DATA_KEYS.find((x) => TEST[x]?.tab === 'insitu' && rowsOf(s, x).length); return k ? TYPE[k] ?? TEST[k].label : 'Sondage de reconnaissance' }

export function investigations(list: Sondage[]): InvRow[] {
  const info = list.map((s) => ({ s, type: typeOf(s), prof: Math.round(depthMax(s) * 10) / 10, essais: essaisOf(s), labo: laboOf(s) }))
  const runs: (typeof info)[] = []
  for (const x of info) {
    const last = runs[runs.length - 1]?.[0]
    if (last && last.type === x.type && last.prof === x.prof && last.essais.join('|') === x.essais.join('|')) runs[runs.length - 1].push(x)
    else runs.push([x])
  }
  const rows: InvRow[] = runs.map((g) => {
    const nm = g.map((x) => x.s.name)
    const names = nm.length === 1 ? nm[0] : nm.length === 2 ? `${nm[0]} et ${nm[1]}` : `${nm[0]} à ${nm[nm.length - 1]}`
    const by = new Map<string, string[]>()
    g.forEach((x) => x.labo.forEach((l) => by.set(l, [...(by.get(l) ?? []), x.s.name])))
    const labo = [...by.entries()].map(([l, who]) => (who.length === g.length ? l : `${l} en ${who.join(', ')}`))
    return { names, type: g[0].type, prof: g[0].prof, essais: g[0].essais, labo }
  })
  for (let i = 0; i < rows.length; i++) {
    if (i > 0 && rows[i].type === rows[i - 1].type) { rows[i].typeSpan = 0; continue }
    let n = 1; while (i + n < rows.length && rows[i + n].type === rows[i].type) n++
    rows[i].typeSpan = n
  }
  return rows
}
export const profTxt = (p: number) => fmt(p)
