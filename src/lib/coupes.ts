import { csvRows, num } from './niveau'

/** Une strate lue dans un fichier : sondage, toit, mur (m/TN) et nom de la lithologie */
export interface CoupeRow { sondage: string; top: number; base: number; litho: string; nappe?: number | null; x?: number; y?: number; zt?: number; doute?: boolean
  /** n° de la couche (colonne stratigraphique) dans le tableau d'origine, lu sur une image */
  couche?: number
  /** unité stratigraphique (colonne stratigraphique) */
  strat?: string
  /** outil de forage du sondage (clé d'OUTILS, diamètre en mm) ; `txt` : libellé d'origine quand l'outil n'est pas reconnu */
  outil?: { k: string; d: string; txt?: string }
  /** figuré d'origine (nom du motif Jean Lutz, ex. « Sables graveleux ») et sa couleur (#rrggbb) */
  fig?: string; rgb?: string
  /** date du relevé de la nappe (AAAA-MM-JJ) ; `sec` : le fichier indique l'absence d'eau (« Néant », « Sec ») */
  nappeDate?: string; sec?: boolean
  /** tous les niveaux d'eau du fichier (m/TN), pour l'aperçu : le niveau retenu est dans `nappe` */
  eaux?: { z: number; date?: string; txt: string }[]
  /** autres niveaux d'eau relevés (hors niveau retenu), pour l'équipement du forage */
  autres?: { z: number; date?: string }[] }

/** Outil de forage reconnu dans un libellé libre (« Tarière ∅ 63 mm ») : clé d'OUTILS ou '' ; diamètre en mm (nombre seul) */
export function outilOf(txt: string): { k: string; d: string } {
  const t = txt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const k = /tari/.test(t) ? 'tariere' : /tricone/.test(t) ? 'tricone' : /carot/.test(t) ? 'carottier' : /fond de trou|\bmft\b|marteau/.test(t) ? 'mft'
    : /trepan|lame|pdc/.test(t) ? 'lames' : /battage|pointe/.test(t) ? 'battage' : /pelle|tranch/.test(t) ? 'pelle' : /manuel|pioche|beche/.test(t) ? 'manuel' : ''
  const d = /(\d+(?:[.,]\d+)?)\s*mm\b/.exec(t)?.[1] ?? /[∅øØ]\s*(\d+(?:[.,]\d+)?)/.exec(txt)?.[1] ?? ''
  return { k, d: d.replace('.', ',') }
}

/** Reconnaît les colonnes (en-tête libre) : sondage, de/début/toit, à/fin/mur, lithologie/description ; sinon 1er texte, 2 nombres, 2ᵉ texte */
export function parseCoupes(rows: unknown[][]): CoupeRow[] {
  const find = (hdr: unknown[], re: RegExp) => hdr.findIndex((c) => typeof c === 'string' && re.test(c.trim().toLowerCase()))
  let h = -1, iS = -1, iT = -1, iB = -1, iL = -1, iN = -1
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const t = find(rows[i], /^(de|d[ée]but|toit|top|prof(ondeur)?\.? ?(d[ée]but|haut)|z ?(haut|d[ée]but)|from)\b/), b = find(rows[i], /^(à|a|fin|mur|base|prof(ondeur)?\.? ?(fin|bas)|z ?(bas|fin)|to)\b/)
    if (t >= 0 && b >= 0 && t !== b) {
      h = i; iT = t; iB = b
      iS = find(rows[i], /sond|ouvrage|forage|essai|point|^id\b|ref/); iL = find(rows[i], /litho|nature|description|formation|couche|facies|faciès|sol|terrain|d[ée]signation/); iN = find(rows[i], /nappe|eau/)
      break
    }
  }
  const out: CoupeRow[] = []
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i]
    let s = '', top: number | null, base: number | null, litho = '', nappe: number | null = null
    if (h >= 0) {
      s = String(r[iS >= 0 ? iS : 0] ?? '').trim(); top = num(r[iT]); base = num(r[iB])
      litho = String(r[iL >= 0 ? iL : r.findIndex((c, k) => k !== iS && k !== iT && k !== iB && typeof c === 'string' && c.trim() && num(c) === null)] ?? '').trim()
      if (iN >= 0) nappe = num(r[iN])
    } else {
      const txt = r.map((c, k) => ({ c: String(c ?? '').trim(), k })).filter((x) => x.c && num(x.c) === null)
      const ns = r.map(num).filter((v): v is number => v !== null)
      if (txt.length < 2 || ns.length < 2) continue
      s = txt[0].c; litho = txt[1].c; top = ns[0]; base = ns[1]
    }
    if (!s || top === null || base === null || !(base > top)) continue
    out.push({ sondage: s.split(/[,;:|]/).map((p) => p.trim()).filter(Boolean).pop() ?? s, top, base, litho: litho || 'Non défini', nappe })
  }
  return out
}

/** Élément de texte positionné d'une page PDF (origine en bas à gauche) */
export interface PdfTxt { s: string; x: number; y: number }

/**
 * Coupe schématique d'un forage au format Jean Lutz (EXGTE) : une page par forage. L'en-tête donne « Forage : », X, Y, Z ;
 * la colonne de gauche donne, à chaque base de strate, la cote puis la profondeur (2 décimales) ; la lithologie est écrite dans la colonne centrale,
 * rattachée à la strate par sa position verticale (étalonnée sur les bases de strates).
 */
export function parseCoupePdfPages(pages: PdfTxt[][]): CoupeRow[] {
  const nm = (t: string) => { const n = Number(t.replace(/[^\d,.\-]/g, '').replace(',', '.')); return t.trim() && Number.isFinite(n) ? n : null }
  interface Fo { name: string; x: number | null; y: number | null; z: number | null; bases: number[]; labels: { d: number; s: string; x: number }[] }
  const forages = new Map<string, Fo>()
  for (const items of pages) {
    const at = (re: RegExp) => items.find((i) => re.test(i.s))
    const after = (re: RegExp) => { const l = at(re); if (!l) return undefined; return items.filter((i) => Math.abs(i.y - l.y) <= 3 && i.x > l.x + 5).sort((a, b) => a.x - b.x)[0]?.s }
    const name = after(/^Forage\s*:$/)
    if (!name) continue
    // bases de strates : deux nombres à 2 décimales dans la marge gauche, sur la même ligne (cote puis profondeur)
    const dec2 = items.filter((i) => /^\d+,\d{2}$/.test(i.s) && i.x < 90)
    const bases: { d: number; y: number }[] = []
    for (const a of dec2) {
      const row = dec2.filter((b) => Math.abs(b.y - a.y) <= 2.6)
      const xs = [...new Set(row.map((r) => Math.round(r.x)))].sort((p, q) => p - q)
      // la profondeur est le nombre le plus à droite ; s'il est seul (cote entière non imprimée en 2 décimales), il doit être dans la colonne « Profondeur » (x ≥ 34)
      if (xs.length < 2 && xs[0] < 34) continue
      const dep = row.find((r) => Math.round(r.x) === xs[xs.length - 1])!
      const d = nm(dep.s)!
      if (!bases.some((b) => Math.abs(b.d - d) < 1e-6)) bases.push({ d, y: dep.y })
    }
    // autre gabarit : base écrite « 4,80 m » à gauche de la colonne lithologie (sans cote)
    for (const it of items) {
      const m = /^(\d+(?:[,.]\d+)?)\s*m$/.exec(it.s)
      if (!m || it.x < 80 || it.x > 100) continue
      const d = nm(m[1])!
      if (!bases.some((b) => Math.abs(b.d - d) < 1e-6)) bases.push({ d, y: it.y })
    }
    // étalonnage y = a + b·profondeur : de préférence sur les graduations entières de l'axe « Profondeur » (propres à chaque page), sinon sur les bases
    const hy = Math.min(...['Profondeur', 'Cote (m)'].map((h) => at(new RegExp('^' + h.replace(/[()]/g, '\\$&')))?.y ?? 1e9))
    const xp = at(/^Profondeur$/)?.x ?? 48
    const ticks = items.filter((i) => /^\d{1,2}$/.test(i.s) && Math.abs(i.x - xp) < 12 && i.y < hy - 2).map((i) => ({ d: Number(i.s), y: i.y }))
    const cal = ticks.length >= 3 ? ticks : bases
    if (cal.length < 2) continue
    const n = cal.length, sd = cal.reduce((t, b) => t + b.d, 0), sy = cal.reduce((t, b) => t + b.y, 0)
    const sdd = cal.reduce((t, b) => t + b.d * b.d, 0), sdy = cal.reduce((t, b) => t + b.d * b.y, 0)
    const den = n * sdd - sd * sd
    if (den < 1e-9) continue
    const slope = (n * sdy - sd * sy) / den, icpt = (sy - slope * sd) / n
    const yMin = Math.min(...cal.map((c) => c.y)) - 20 // en dessous de la dernière graduation : pied de page
    let f = forages.get(name)
    if (!f) { f = { name, x: null, y: null, z: null, bases: [], labels: [] }; forages.set(name, f) }
    f.x ??= nm(after(/^X\s*:$/) ?? ''); f.y ??= nm(after(/^Y\s*:$/) ?? ''); f.z ??= nm(after(/^Z\s*:$/) ?? '')
    for (const b of bases) if (!f.bases.some((q) => Math.abs(q - b.d) < 1e-6)) f.bases.push(b.d)
    // colonne lithologie : sous l'en-tête, à gauche de la colonne « Outil »
    const xo = at(/^Outil$/)?.x ?? 356
    for (const it of items) {
      if (it.x < 75 || it.x >= xo - 2 || it.y >= hy - 6 || it.y < yMin || /^[\d\s,.\-]+$/.test(it.s) || /mm$|^∅$|^Eau$|^\d+(?:[,.]\d+)?\s*m$|^\d{1,2}\/\d{1,2}\/\d{2,4}$|^EI\s*n°\s*\d+$|m\/TN\b|^\[\.+\/\.+\]$/i.test(it.s)) continue // hors lithologie : diamètre, niveau d'eau, date, n° d'échantillon
      f.labels.push({ d: (it.y - icpt) / slope, s: it.s, x: it.x })
    }
  }
  const out: CoupeRow[] = []
  for (const f of forages.values()) {
    const bases = [...f.bases].sort((p, q) => p - q)
    if (!bases.length) continue
    const last = bases[bases.length - 1]
    const strata = bases.map((b, i) => ({ top: i ? bases[i - 1] : 0, base: b, txt: [] as string[] }))
    for (const l of [...f.labels].filter((q) => q.d >= -1 && q.d <= last + 0.5).sort((p, q) => p.d - q.d || p.x - q.x)) {
      const k = strata.findIndex((t) => l.d < t.base)
      const t = strata[k < 0 ? strata.length - 1 : k]
      if (!t.txt.includes(l.s)) t.txt.push(l.s) // un libellé répété d'une page à l'autre n'est gardé qu'une fois
    }
    for (const t of strata) out.push({ sondage: f.name, top: t.top, base: t.base, litho: t.txt.join(' ') || 'Non défini', ...(f.x !== null ? { x: f.x } : {}), ...(f.y !== null ? { y: f.y } : {}), ...(f.z !== null ? { zt: f.z } : {}) })
  }
  return out
}

/** Décode un fichier texte : UTF-16 (BOM), UTF-8, sinon Windows-1252 */
export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2))
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}

/**
 * Export texte « ComplexExport_GTE » de Jean Lutz (un forage par fichier) : [ENTETE] (Sondage, X, Y, Cote_NGF) puis [LITHOLOGIE]
 * avec des triplets Prof1 / Prof2 / Texte="…". Les autres sections (outil, mesures) sont ignorées.
 */
export function parseCoupeGte(text: string): CoupeRow[] {
  const nm = (t: string | undefined) => { const n = Number((t ?? '').replace(/[^\d,.\-]/g, '').replace(',', '.')); return t && t.trim() && Number.isFinite(n) ? n : null }
  const sec = (name: string) => { const m = new RegExp('^\\[' + name + '\\][^\\n]*\\n([\\s\\S]*?)(?=^\\[[A-Z_]+\\]|$(?![\\s\\S]))', 'm').exec(text); return m ? m[1] : '' }
  const head = sec('ENTETE'), val = (k: string) => new RegExp('^' + k + '=(.*)$', 'm').exec(head)?.[1].trim()
  const sondage = val('Sondage')
  if (!sondage) return []
  const x = nm(val('X')), y = nm(val('Y')), z = nm(val('Cote_NGF'))
  const out: CoupeRow[] = []
  let top: number | null = null, base: number | null = null
  for (const line of sec('LITHOLOGIE').split(/\r?\n/)) {
    const m = /^(Prof1|Prof2|Texte)=(.*)$/.exec(line.trim())
    if (!m) continue
    if (m[1] === 'Prof1') top = nm(m[2])
    else if (m[1] === 'Prof2') base = nm(m[2])
    else if (top !== null && base !== null && base > top) {
      out.push({ sondage, top, base, litho: m[2].trim().replace(/^"|"$/g, '').trim() || 'Non défini', ...(x !== null ? { x } : {}), ...(y !== null ? { y } : {}), ...(z !== null ? { zt: z } : {}) })
      top = base = null
    }
  }
  return out
}

/**
 * Export XML « .epf.xml » de Jean Lutz : l'élément « Lithologie » liste les strates (Text, DepthInit, DepthEnd en mm). Le fichier ne donne ni nom de sondage ni coordonnées :
 * le nom vient du fichier (« ASP1.epf.xml » → SP1 : le « A » de tête du préfixe Lutz est retiré). Sont aussi lus le figuré de chaque strate (nom du motif
 * et couleur), l'outil de forage (élément « Outil ») et le niveau d'eau (élément « NiveauEau »).
 */
export function parseCoupeXml(text: string, fileName: string): CoupeRow[] {
  const sondage = fileName.replace(/^.*[\\/]/, '').replace(/(\.epf)?\.xml$/i, '').trim().replace(/^A(?=[A-Za-z]{2}\d)/, '')
  const blk = /<Element\s+name="Lithologie"[^>]*>([\s\S]*?)<\/Element>/.exec(text)?.[1]
  if (!sondage || !blk) return []
  const un = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim()
  const items = (b: string) => [...b.matchAll(/<Item\b[^>]*>([\s\S]*?)<\/Item>/g)].map((m) => (k: string) => new RegExp('<' + k + '>([\\s\\S]*?)</' + k + '>', 'i').exec(m[1])?.[1])
  const hex = (c?: string) => { const v = ['red', 'green', 'blue'].map((k) => Number(new RegExp('<' + k + '>(\\d+)</' + k + '>').exec(c ?? '')?.[1])); return v.every((x) => Number.isFinite(x) && x >= 0 && x <= 255) ? '#' + v.map((x) => x.toString(16).padStart(2, '0')).join('') : undefined }
  // outil : l'élément « Outil » (texte libre, ex. « Tarière ∅ 63 mm ») ; s'il y en a plusieurs, celui qui couvre la plus grande hauteur
  const ob = /<Element\s+name="Outil"[^>]*>([\s\S]*?)<\/Element>/.exec(text)?.[1]
  const outils = items(ob ?? '').map((g) => ({ txt: un(g('Text') ?? ''), h: (Number(g('DepthEnd')) || 0) - (Number(g('DepthInit')) || 0) })).filter((o) => o.txt).sort((a, b) => b.h - a.h)
  const outil = outils[0] ? { ...outilOf(outils[0].txt), txt: outils[0].txt } : undefined
  // niveaux d'eau (élément « NiveauEau ») : Depth en mm, Date du dessin, Text libre (« Remontée d'eau stabilisée », « -5.60m/TN le 09/02/2026 », « Néant »)
  const iso = (t?: string) => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t ?? ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : undefined }
  const nb = /<Element\s+name="NiveauEau"[^>]*>([\s\S]*?)<\/Element>/.exec(text)?.[1]
  const eaux = items(nb ?? '').map((g) => { const txt = un(g('Text') ?? ''); return { z: Number(g('Depth')) / 1000, date: iso(txt) ?? iso(g('Date')), txt } }).filter((e) => Number.isFinite(e.z))
  const sec = eaux.length > 0 && eaux.every((e) => /n[ée]ant|\bsec\b|pas d.eau|absence|aucune? (eau|venue|arriv)/i.test(e.txt))
  const mouill = sec ? [] : eaux.filter((e) => !/n[ée]ant|\bsec\b|pas d.eau|absence/i.test(e.txt) && (e.z > 0 || e.txt))
  // niveau retenu : le niveau stabilisé s'il est indiqué, sinon le premier qui n'est pas une simple arrivée d'eau
  const nap = mouill.find((e) => /stabilis/i.test(e.txt)) ?? mouill.find((e) => !/arriv|venue/i.test(e.txt)) ?? mouill[0]
  const eau: Partial<CoupeRow> = { ...(eaux.length ? { eaux } : {}), ...(nap ? { nappe: nap.z, ...(nap.date ? { nappeDate: nap.date } : {}) } : {}), ...(sec ? { sec } : {}), ...(eaux.length ? { autres: mouill.filter((e) => e !== nap).map((e) => ({ z: e.z, ...(e.date ? { date: e.date } : {}) })) } : {}) }
  const out: CoupeRow[] = []
  for (const g of items(blk)) {
    const top = Number(g('DepthInit')) / 1000, base = Number(g('DepthEnd')) / 1000
    if (!Number.isFinite(top) || !Number.isFinite(base) || !(base > top)) continue
    const fb = g('Figures'), fig = un(/<name\b[^>]*>([\s\S]*?)<\/name>/.exec(fb ?? '')?.[1] ?? ''), rgb = hex(/<color>([\s\S]*?)<\/color>/.exec(fb ?? '')?.[1])
    out.push({ sondage, top, base, litho: un(g('Text') ?? '') || 'Non défini', ...(outil ? { outil } : {}), ...(fig ? { fig } : {}), ...(fb && rgb ? { rgb } : {}), ...eau })
  }
  return out
}

export async function readCoupes(file: File): Promise<CoupeRow[]> {
  if (/\.pdf$/i.test(file.name)) {
    const { pdfPages } = await import('./pdfText')
    return parseCoupePdfPages((await pdfPages(await file.arrayBuffer())).map((pg) => pg.flatMap((l) => l.items.map((i) => ({ s: i.s, x: i.x, y: i.y })))))
  }
  if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    for (const n of wb.SheetNames) {
      const r = parseCoupes(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, raw: true, defval: '' }))
      if (r.length) return r
    }
    return []
  }
  const text = decodeText(await file.arrayBuffer())
  if (/\.xml$/i.test(file.name) || /^\s*<\?xml/.test(text)) return parseCoupeXml(text, file.name)
  if (/^\[LITHOLOGIE\]/m.test(text)) return parseCoupeGte(text)
  return parseCoupes(csvRows(text))
}

/** Plusieurs fichiers à la fois (ex. un export texte par forage) : strates réunies */
export async function readCoupesFiles(files: File[]): Promise<CoupeRow[]> {
  const out: CoupeRow[] = []
  for (const f of files) out.push(...await readCoupes(f))
  return out
}
