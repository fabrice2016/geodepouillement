import type { Project, Sondage } from './types'

/** Nom normalisé pour comparer « SD04 », « sd4 », « SD4 bis » et « SD4B » */
export const normName = (s: string) =>
  s.toUpperCase().replace(/[\s_\-.]+/g, '').replace(/BIS$/, 'B').replace(/^([A-Z]+)0+(\d)/, '$1$2')

export interface RefName { key: string; name: string }

/**
 * Liste de sondages saisie à la main : séparés par des virgules, points-virgules ou retours à la ligne ;
 * plages « SD1-SD8 », « SD1–8 », « SD1…SD8 », « SD1 à SD8 ».
 */
export function parseRefNames(text: string): RefName[] {
  const out: RefName[] = [], seen = new Set<string>()
  const push = (name: string) => { const n = name.trim(); const key = normName(n); if (n && !seen.has(key)) { seen.add(key); out.push({ key, name: n }) } }
  for (const tok of text.split(/[,;\n]+/)) {
    const t = tok.trim()
    if (!t) continue
    const m = t.match(/^([A-Za-z]+)\s*0*(\d+)(?:\s*(?:-|–|—|…|\.\.)\s*|\s+à\s+)(?:([A-Za-z]+)\s*)?0*(\d+)$/i)
    if (m && (!m[3] || m[3].toUpperCase() === m[1].toUpperCase()) && +m[4] >= +m[2] && +m[4] - +m[2] <= 500) {
      for (let k = +m[2]; k <= +m[4]; k++) push(m[1].toUpperCase() + k)
    } else push(t)
  }
  return out
}

const nRows = (s: Sondage) => Object.values(s.data).reduce((n, v) => n + v.length, 0)
/** Sondage carotté : pas d'enregistrement de paramètres, donc pas de mesures attendues */
const isCore = (key: string) => /^SC\d/.test(key)

export interface RefIssue { sev: 'err' | 'warn' | 'info'; name: string; sdId: string; msg: string }

/** Compare les sondages du projet au plan d'implantation de référence */
export function checkRefPlan(p: Project): RefIssue[] {
  const rp = p.refPlan
  if (!rp || (!rp.prevus.trim() && !rp.annules.trim())) return []
  const prevus = parseRefNames(rp.prevus), annules = parseRefNames(rp.annules)
  const cancelled = new Set(annules.map((x) => x.key))
  const expected = prevus.filter((x) => !cancelled.has(x.key))
  const known = new Set([...prevus, ...annules].map((x) => x.key))
  const by = new Map<string, Sondage>()
  p.sondages.forEach((s) => { const k = normName(s.name); if (!by.has(k)) by.set(k, s) })
  const out: RefIssue[] = []
  for (const e of expected) {
    const s = by.get(e.key)
    if (!s) { if (!isCore(e.key)) out.push({ sev: 'err', name: e.name, sdId: '', msg: 'prévu au plan d’implantation mais absent du projet' }); continue }
    if (!isCore(e.key) && nRows(s) === 0) out.push({ sev: 'warn', name: s.name, sdId: s.id, msg: 'prévu au plan mais sans aucune mesure (relevé non importé, incomplet ou essais non retenus)' })
  }
  for (const a of annules) {
    const s = by.get(a.key)
    if (!s) continue
    const n = nRows(s)
    out.push(n > 0
      ? { sev: 'warn', name: s.name, sdId: s.id, msg: `annulé au plan d’implantation mais présent dans le projet (${n.toLocaleString('fr-FR')} mesure${n > 1 ? 's' : ''})` }
      : { sev: 'info', name: s.name, sdId: s.id, msg: 'annulé au plan d’implantation, présent dans le projet sans mesure' })
  }
  for (const s of p.sondages) if (!known.has(normName(s.name))) out.push({ sev: 'warn', name: s.name, sdId: s.id, msg: 'absent du plan d’implantation de référence' })
  return out
}
