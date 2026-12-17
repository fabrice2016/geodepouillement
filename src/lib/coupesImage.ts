import type { CoupeRow } from './coupes'

/** Mot lu par l'OCR, avec sa boîte (pixels de l'image analysée) */
export interface OcrWord { t: string; x0: number; y0: number; x1: number; y1: number }
export interface OcrCoupes { rows: CoupeRow[]; notes: string[] }

const cx = (w: OcrWord) => (w.x0 + w.x1) / 2
const cy = (w: OcrWord) => (w.y0 + w.y1) / 2
const NR = /^(NR|KR|NK|IR|MR|OMR|NR\.)$/i

/** Valeurs possibles d'un nombre lu par l'OCR : la virgule est souvent perdue (« 45 » = 4,5 ; « 1113 » = 111,3) */
function options(raw: string): number[] {
  const t = raw.replace(/[()[\]|{}>≥]/g, '').trim()
  if (/^\d+[.,]\d+$/.test(t)) return [Number(t.replace(',', '.'))]
  if (!/^\d+$/.test(t)) return []
  const out: number[] = []
  for (let k = t.length - 1; k >= 1; k--) out.push(Number(t.slice(0, k) + '.' + t.slice(k)))
  out.push(Number(t))
  return out
}
const isNum = (s: string) => /^[([|>≥]*\d+(?:[.,]\d+)?[)\]|]*$/.test(s.replace(/\s/g, ''))
const cleanName = (s: string) => s.replace(/[^A-Za-z0-9]/g, '')
/** Un en-tête de colonne : « SP3 », « sP5 », « ORT2 », « SPA », « SC » (lettres, chiffre éventuellement mal lu) */
const isNameTok = (s: string) => { const c = cleanName(s); return !NR.test(c) && !/^NGF$/i.test(c) && (/^[A-Za-z]{1,3}\d$/.test(c) || /^[A-Z]{2,3}[0-9A-Z]?$/.test(c)) }

/** Nom de sondage depuis un en-tête abîmé : ORT2 → RT2, SsP5 → SP5, SPA → SP4 ; « SP » sans chiffre : complété avec la colonne voisine */
function repairNames(toks: string[]): string[] {
  const map: Record<string, string> = { A: '4', I: '1', l: '1', O: '0', B: '8', Z: '2', S: '5', G: '6', T: '7' }
  const parts = toks.map((t) => {
    const c = cleanName(t)
    let m = /([A-Za-z])([A-Za-z])(\d)$/.exec(c)
    if (m) return { pre: (m[1] + m[2]).toUpperCase(), n: Number(m[3]) }
    m = /([A-Za-z])([A-Za-z])([A-Za-z])$/.exec(c)
    if (m && map[m[3]]) return { pre: (m[1] + m[2]).toUpperCase(), n: Number(map[m[3]]) }
    m = /([A-Za-z])([A-Za-z])$/.exec(c)
    return { pre: m ? (m[1] + m[2]).toUpperCase() : c.toUpperCase().slice(0, 2), n: null as number | null }
  })
  parts.forEach((p, i) => { if (!p.pre) p.pre = parts[i - 1]?.pre || parts.slice(i + 1).find((q) => q.pre)?.pre || '' }) // en-tête illisible : préfixe du voisin
  for (let pass = 0; pass < 2; pass++) parts.forEach((p, i) => {
    if (p.n !== null) return
    const nx = parts[i + 1], pv = parts[i - 1]
    if (nx?.n != null && nx.pre === p.pre) p.n = nx.n - 1
    else if (pv?.n != null && pv.pre === p.pre) p.n = pv.n + 1
  })
  return parts.map((p) => (p.n !== null ? p.pre + p.n : p.pre))
}

/**
 * Tableau de synthèse des couches (profondeur et cote de la base par sondage), lu par OCR depuis une image collée.
 * Deux gabarits : lignes « Profondeur base » / « Cote base », ou cellule « prof. (cote) ». Comme cote de la base = cote du sondage − profondeur,
 * ce recoupement rattrape les virgules perdues par l'OCR.
 */
export function parseCoupeOcr(words: OcrWord[]): OcrCoupes {
  const notes: string[] = []
  const ws = words.filter((w) => w.t.trim())
  if (!ws.length) return { rows: [], notes: ['Aucun texte reconnu dans l\'image.'] }
  const hs = [...ws.map((w) => w.y1 - w.y0)].sort((a, b) => a - b), h = hs[Math.floor(hs.length / 2)] || 20
  // lignes
  const lines: { y: number; w: OcrWord[] }[] = []
  for (const w of [...ws].sort((a, b) => cy(a) - cy(b))) {
    const l = lines.find((q) => Math.abs(q.y - cy(w)) < h * 0.6)
    if (l) { l.w.push(w); l.y = (l.y * (l.w.length - 1) + cy(w)) / l.w.length } else lines.push({ y: cy(w), w: [w] })
  }
  lines.forEach((l) => l.w.sort((a, b) => a.x0 - b.x0))
  // en-têtes de tableaux : ligne d'au moins 3 noms de sondages
  const heads = lines.filter((l) => { const n = l.w.filter((w) => isNameTok(w.t)); return n.length >= 3 && n.filter((w) => /\d/.test(w.t)).length >= 2 }) // au moins 2 noms avec un numéro (écarte « RUE NATHALIE LE MEL »)
  if (!heads.length) return { rows: [], notes: ['Aucun tableau de sondages reconnu (en-têtes SP1, SP2… introuvables).'] }
  // motif des cotes de sondage (chiffres entiers / décimales) d'après les valeurs lues avec leur virgule
  const pat = new Map<string, number>()
  for (const hd of heads) {
    const i = lines.indexOf(hd), z = lines.slice(i + 1, i + 5).find((l) => l.w.filter((w) => isNum(w.t)).length >= 3)
    z?.w.filter((w) => /^\d+[.,]\d+$/.test(w.t)).forEach((w) => { const [a, b] = w.t.split(/[.,]/); const k = `${a.length}.${b.length}`; pat.set(k, (pat.get(k) ?? 0) + 1) })
  }
  const best = [...pat.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '2.1'
  const rows: CoupeRow[] = []
  heads.forEach((hd, hi) => {
    const names = hd.w.filter((w) => isNameTok(w.t))
    const sp0 = (cx(names[names.length - 1]) - cx(names[0])) / (names.length - 1)
    const yNext = heads[hi + 1]?.y ?? Infinity
    const body = lines.filter((l) => l.y > hd.y + h * 0.5 && l.y < yNext - h)
    // cote du sondage : première ligne avec au moins 3 nombres à droite de la colonne des libellés
    const xmin = names[0].x0 - sp0 * 0.5
    const zl = body.find((l) => l.w.filter((w) => isNum(w.t) && cx(w) > xmin).length >= Math.min(3, names.length))
    if (!zl) { notes.push('Tableau sans ligne « Cote sondage » lisible.'); return }
    // les colonnes sont celles de la ligne des cotes (plus fiable que les en-têtes, parfois illisibles) ; nom = en-tête le plus proche, sinon déduit des voisins
    const zt = zl.w.filter((w) => isNum(w.t) && cx(w) > xmin)
    const centers = zt.length > names.length ? zt.map(cx) : names.map(cx)
    const spacing = centers.length > 1 ? (centers[centers.length - 1] - centers[0]) / (centers.length - 1) : sp0
    const nm = repairNames(centers.map((c) => { const w = names.find((q) => Math.abs(cx(q) - c) < spacing * 0.5); return w ? w.t : '' }))
    const colOf = (w: OcrWord) => { let b = -1, bd = spacing * 0.5; centers.forEach((c, j) => { const d = Math.abs(cx(w) - c); if (d < bd) { bd = d; b = j } }); return b }
    const Z: (number | null)[] = centers.map(() => null)
    const [pi, pd] = best.split('.').map(Number)
    for (const w of zl.w) {
      const j = colOf(w); if (j < 0 || !isNum(w.t)) continue
      const o = options(w.t); if (!o.length) continue
      const t = w.t.replace(/[^\d,.]/g, '')
      const pick = /[.,]/.test(t) ? o[0] : (t.length === pi + pd ? Number(t.slice(0, pi) + '.' + t.slice(pi)) : o[0])
      Z[j] = pick
    }
    // couches : jetons numériques de chaque colonne, de haut en bas, sous la ligne des cotes
    const couches = body.flatMap((l) => l.w.filter((w) => /couche/i.test(w.t)))
    const yEnd = couches.length ? Math.max(...couches.map((w) => w.y1)) + h * 2.2 : Infinity
    const stream: { raw: string; y: number; plus?: boolean }[][] = centers.map(() => [])
    for (const l of body) {
      if (l.y <= zl.y + h * 0.5 || l.y > yEnd) continue
      for (const w of l.w) {
        const j = colOf(w); if (j < 0) continue
        if (NR.test(cleanName(w.t))) stream[j].push({ raw: 'NR', y: cy(w) })
        else if (isNum(w.t) && options(w.t).length) stream[j].push({ raw: w.t, y: cy(w), plus: /^[([|]*[>≥]/.test(w.t) })
      }
    }
    const perCol = stream.map((st, j) => {
      const z = Z[j], layers: ({ d: number; doubt: boolean; plus?: boolean } | 'NR')[] = []
      for (let i = 0; i < st.length;) {
        const a = st[i], b = st[i + 1]
        if (a.raw === 'NR') { layers.push('NR'); i += b?.raw === 'NR' ? 2 : 1; continue }
        const oa = options(a.raw), hasB = !!b && b.raw !== 'NR'
        if (z !== null && hasB) { // recoupement : cote de la base = cote du sondage − profondeur
          let bestP: { d: number; err: number } | null = null
          for (const da of oa) for (const cb of options(b.raw)) { const err = Math.abs(z - da - cb); if (!bestP || err < bestP.err) bestP = { d: da, err } }
          if (bestP && bestP.err <= 0.2) { layers.push({ d: bestP.d, doubt: false, plus: a.plus }); i += 2; continue }
        }
        const prev = layers.length && layers[layers.length - 1] !== 'NR' ? (layers[layers.length - 1] as { d: number }).d : 0
        const asCote = z !== null && oa.find((c) => c > z * 0.5 && c < z) // nombre proche de la cote du sondage : une cote dont la profondeur a été perdue
        if (asCote !== undefined && asCote !== false) { layers.push({ d: +(z! - asCote).toFixed(2), doubt: true, plus: a.plus }); i += 1; continue }
        const hasComma = /[.,]/.test(a.raw)
        const d = oa.find((x) => x > prev && x < 80) ?? oa[0]
        layers.push({ d, doubt: !hasComma || z === null || hasB, plus: a.plus }); i += hasB ? 2 : 1 // cote lue mais incohérente : à vérifier
      }
      return layers
    })
    const nL = Math.max(0, ...perCol.map((p) => p.length))
    // noms des couches : texte à gauche des colonnes, regroupé par « (Couche N) »
    const xLeft = Math.min(...names.map((w) => w.x0)) - spacing * 0.3
    const lab = body.filter((l) => l.y > zl.y + h).map((l) => ({ y: l.y, t: l.w.filter((w) => w.x1 < xLeft && !/profondeur|base|^cote|^\(?m\)?$|ngf|^\(?couche|^\d+\)$/i.test(w.t.replace(/\s/g, '')) && cleanName(w.t).length > 1 && !isNum(w.t)).map((w) => w.t).join(' ') })).filter((l) => l.t)
    const cy0 = couches.map(cy).sort((a, b) => a - b)
    const n0 = (() => { const f = [...couches].sort((a, b) => cy(a) - cy(b))[0]; if (!f) return 1; const t = /(\d+)\)?$/.exec(f.t) ?? (() => { const li = body.find((l) => l.w.includes(f)); const nx = li?.w[li.w.indexOf(f) + 1]; return nx ? /^(\d+)\)?$/.exec(nx.t) : null })(); return t ? Number(t[1]) : 1 })()
    const nameOf = (k: number) => {
      if (cy0.length !== nL) return ''
      const lo = k ? cy0[k - 1] : zl.y, hi2 = cy0[k]
      return lab.filter((l) => l.y > lo && l.y <= hi2 + h && l.y <= yEnd).map((l) => l.t).join(' ').replace(/\s+/g, ' ').trim()
    }
    for (let j = 0; j < nm.length; j++) {
      let top = 0
      for (let k = 0; k < perCol[j].length; k++) {
        const L = perCol[j][k]
        if (L === 'NR') break
        const label = nameOf(k)
        const litho = label.replace(/[^\p{L}\d' -]/gu, '').trim().length >= 4 ? label : `Couche ${n0 + k}`
        if (!(L.d > top)) { notes.push(`${nm[j]} : base ${k + 1} (${L.d} m) ≤ base précédente, ignorée.`); continue }
        rows.push({ sondage: nm[j], top, base: L.d, litho, couche: n0 + k, ...(litho === `Couche ${n0 + k}` ? {} : { strat: litho }), ...(Z[j] !== null ? { zt: Z[j]! } : {}), ...(L.doubt ? { doute: true } : {}) })
        if (L.doubt) notes.push(`${nm[j]} : base de la couche ${n0 + k} (${L.d} m) à vérifier.`)
        if (L.plus) notes.push(`${nm[j]} : couche ${n0 + k}, base non atteinte (> ${L.d} m).`)
        top = L.d
      }
    }
  })
  return { rows, notes }
}
