/**
 * Lecture des rapports d'essai de laboratoire (ALS et formats voisins) pour l'agressivité vis-à-vis du béton :
 * une colonne par échantillon (« N° d'échantillon », « Désignation d'échantillon »), une ligne par paramètre.
 */
export interface Line { y: number; items: { s: string; x: number; w?: number }[]; page?: number }
export interface AlsVal { v: number; lt: boolean }
export interface AlsSample {
  id: string; desig: string; type: 'sol' | 'eau'; date?: string
  sd?: string; z0?: number; z1?: number
  vals: Record<string, AlsVal>; xaLab: number | null; xaLabTxt?: string
}
export interface AlsReport { ref?: string; projet?: string; samples: AlsSample[] }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const num = (s: string): AlsVal | null => { const m = /^([<>≤])?\s*(-?\d+(?:[.,]\d+)?)(?:\s*\([^)]{0,4}\))*\s*\*?$/.exec(s.trim()); return m ? { v: +m[2].replace(',', '.'), lt: m[1] === '<' || m[1] === '≤' } : null }

/** Paramètres reconnus : clé, motif du libellé, unité attendue (sol ou eau) */
const PARAMS: { k: string; re: RegExp; unit?: RegExp }[] = [
  { k: 'MS', re: /^matiere seche/ },
  { k: 'BG', re: /^degre d'acidite|baumann/ },
  { k: 'SO4', re: /^sulfates?\b|^so4/ },
  { k: 'pH', re: /^ph\b|^ph \(|potentiel hydrogene/ },
  { k: 'CO2', re: /co2 agressif|dioxyde de carbone agressif|gaz carbonique agressif|^co2\b/ },
  { k: 'NH4', re: /^ammonium|^nh4/ },
  { k: 'Mg', re: /^magnesium|^mg\b(?!\/)/ },
]

export function parseAls(lines: Line[]): AlsReport {
  const txt = (l: Line) => l.items.map((i) => i.s).join(' ')
  const ref = lines.map(txt).map((t) => /(?:n°\s*rapport d'essai|rapport d'essai n°\.?\s*:)\s*([A-Z]{2,}[A-Z0-9-]+)/i.exec(t)?.[1]).find(Boolean)
  const projet = lines.map(txt).map((t) => /projet\s*:\s*(.+)$/i.exec(t)?.[1]).find(Boolean)?.trim()
  const samples: AlsSample[] = []
  // un rapport peut avoir plusieurs pages d'échantillons : chaque ligne « N° d'échantillon » ouvre un bloc
  const heads = lines.map((l, i) => ({ l, i })).filter(({ l }) => /^n° d'echantillon/.test(norm(txt(l))))
  heads.forEach(({ l: h, i: hi }, bi) => {
    const end = bi + 1 < heads.length ? heads[bi + 1].i : lines.length
    const cols = h.items.filter((it) => /\d{2}-\d{4,}-\d{2}/.test(it.s)).map((it) => ({ id: it.s, x: it.x + (it.w ?? 0) / 2 }))
    if (!cols.length) return
    const left = Math.min(...cols.map((c) => c.x)) - 40
    const colOf = (it: { x: number; w?: number }) => { const cx = it.x + (it.w ?? 0) / 2; let b = 0, bd = Infinity; cols.forEach((c, k) => { const d = Math.abs(c.x - cx); if (d < bd) { bd = d; b = k } }); return b }
    const S: AlsSample[] = cols.map((c) => ({ id: c.id, desig: '', type: 'sol', vals: {}, xaLab: null }))
    // désignation : lignes autour de « Désignation d'échantillon » jusqu'à la première section d'analyse
    let k = hi - 2
    const stop = (t: string) => /^(analyse|parametres|preparation|cations|metaux|informations|elements|classe)/.test(norm(t))
    for (let j = Math.max(0, hi - 2); j < end; j++) { if (j > hi && stop(txt(lines[j]))) { k = j; break } }
    for (let j = hi + 1; j < k; j++) lines[j].items.forEach((it) => { if (it.x + (it.w ?? 0) / 2 < left || /^(unite|designation)/.test(norm(it.s))) return; const c = colOf(it); S[c].desig = (S[c].desig + ' ' + it.s).trim() })
    // lignes de paramètres
    for (let j = k; j < end; j++) {
      const l = lines[j], lab = l.items.filter((it) => it.x < left).map((it) => it.s).join(' '), nl = norm(lab)
      const vals = l.items.filter((it) => it.x >= left)
      if (/^type d'echantillon/.test(nl)) { vals.forEach((it) => { S[colOf(it)].type = /eau/i.test(it.s) ? 'eau' : 'sol' }); continue }
      if (/^date de prelevement/.test(nl)) { vals.forEach((it) => { S[colOf(it)].date = it.s }); continue }
      if (/^classe d'exposition/.test(nl) && vals.length) { vals.forEach((it) => { const c = S[colOf(it)], m = /XA\s*([123])/i.exec(it.s); c.xaLabTxt = it.s.replace(/\s*\(A\)\s*/, ''); c.xaLab = m ? +m[1] : /hors classe|non agressif/i.test(it.s) ? 0 : c.xaLab }); continue }
      const P = PARAMS.find((q) => q.re.test(nl)); if (!P || !vals.length) continue
      const unit = l.items.filter((it) => it.x < left).map((it) => it.s).find((s) => /\/(kg|l)\b|%/.test(s)) ?? ''
      vals.forEach((it) => { const v = num(it.s); if (!v) return; const c = S[colOf(it)]; if (P.k === 'SO4' && /\/l\b/.test(unit)) c.type = 'eau'; if (!(P.k in c.vals)) c.vals[P.k] = v })
    }
    S.forEach((s) => { const d = parseDesig(s.desig); Object.assign(s, d); if (['pH', 'CO2', 'NH4', 'Mg'].some((q) => q in s.vals) && !('BG' in s.vals)) s.type = 'eau' })
    samples.push(...S)
  })
  return { ref, projet, samples }
}

/** « SC4_1.30-1.45 », « SC1 2.40-2.50 », « RF1 + RF2 0.00-1.00 » → sondage et profondeurs */
export function parseDesig(d: string): { sd?: string; z0?: number; z1?: number } {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:-|–|à)\s*(\d+(?:[.,]\d+)?)\s*(?:m\b)?/.exec(d)
  const z0 = m ? +m[1].replace(',', '.') : undefined, z1 = m ? +m[2].replace(',', '.') : undefined
  const rest = (m ? d.replace(m[0], ' ') : d).replace(/[_]+/g, ' ').trim()
  const nm = /^([A-Za-z]{1,6}\s*-?\s*\d{1,4}[A-Za-z]?)(?:\s|$)/.exec(rest)
  return { sd: nm && !/\+/.test(rest) ? nm[1].replace(/\s+/g, '') : undefined, z0, z1 }
}

/** Rapproche un nom lu dans le rapport des sondages du projet (casse, espaces, zéros non significatifs ignorés) */
export function matchSondage(name: string | undefined, list: { id: string; name: string }[]): string | undefined {
  if (!name) return undefined
  const k = (s: string) => norm(s).replace(/[\s_-]+/g, '').replace(/([a-z])0+(\d)/g, '$1$2')
  return list.find((s) => k(s.name) === k(name))?.id
}
