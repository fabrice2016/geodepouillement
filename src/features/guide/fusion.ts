/* Regroupement des lectures répétées d'un indicateur (module pur, testable sans navigateur) */

const numFr = (s: string) => parseFloat(s.replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'))
const fmtFr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

/**
 * Commentaires automatiques : les lectures répétées d'un même indicateur (une par sondage ou par faciès, ex.
 * « Guide ISO 22476, EM / p*LM ≈ 7 : … ») sont réunies en une ligne donnant la plage observée (min à max) et
 * les classes rencontrées, avec leur nombre quand il y en a plusieurs. Les autres lignes sont gardées une fois.
 */
export function fusionLignes(lines: string[], quoi = 'faciès'): string[] {
  const RE = /^(.+?) (≈|=) (.+?)(?: \(n = (\d+)\))? : (.+)$/
  const grp = new Map<string, { lo: number; hi: number; unit: string; n: number; hasN: boolean; cls: Map<string, number>; nb: number }>()
  const out: (string | { key: string })[] = [], seen = new Set<string>()
  for (const l of lines) {
    const m = RE.exec(l), nums = m ? [...m[3].matchAll(/-?\d[\d\s\u202f\u00a0]*(?:,\d+)?/g)].map((x) => numFr(x[0])).filter(Number.isFinite) : []
    if (!m || !nums.length) { if (!seen.has(l)) { seen.add(l); out.push(l) } continue }
    const key = m[1], unit = m[3].replace(/.*\d/, '').trim()
    let g = grp.get(key)
    if (!g) { g = { lo: Infinity, hi: -Infinity, unit, n: 0, hasN: false, cls: new Map(), nb: 0 }; grp.set(key, g); out.push({ key }) }
    g.lo = Math.min(g.lo, ...nums); g.hi = Math.max(g.hi, ...nums); g.nb++
    if (m[4]) { g.n += +m[4]; g.hasN = true }
    g.cls.set(m[5], (g.cls.get(m[5]) ?? 0) + 1)
  }
  return out.map((o) => {
    if (typeof o === 'string') return o
    const g = grp.get(o.key)!, u = g.unit ? ' ' + g.unit : ''
    const val = g.lo === g.hi ? `${o.key} ≈ ${fmtFr(g.lo)}${u}` : `${o.key} de ${fmtFr(g.lo)} à ${fmtFr(g.hi)}${u}`
    const cls = g.cls.size === 1 ? [...g.cls.keys()][0] : [...g.cls].sort((a, b) => b[1] - a[1]).map(([t, k]) => `${t} pour ${k} ${k === 1 ? quoi.replace(/([^è])s$/, '$1') : quoi}`).join(' ; ')
    return `${val}${g.hasN ? ` (n = ${g.n})` : ''}${g.nb > 1 ? ` sur ${g.nb} ${quoi}` : ''} : ${cls}`
  })
}
