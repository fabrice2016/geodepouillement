/** Lecture d'un relevé de nivellement / d'implantation de sondages (CSV ou Excel) : nom, X, Y, cote NGF */
export interface NivRow { raw: string; name: string; x: number | null; y: number | null; z: number | null }

export const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v ?? '').replace(/[\s ]/g, '').replace(',', '.')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** « IMPL,EM4 » → « EM4 » : on garde le dernier segment d'un nom préfixé par le topographe */
export const cleanName = (s: unknown): string => {
  const parts = String(s ?? '').split(/[,;:|]/).map((p) => p.trim()).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : ''
}

/** Clé de rapprochement des noms : sans casse, sans séparateurs ni zéros de tête (SP01 = SP1 = sp 1) */
export const nameKey = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/([A-Z])0+(\d)/g, '$1$2')

/** Découpe un texte CSV (séparateur ; tabulation ou virgule) en tableau de cellules */
export const csvRows = (text: string): string[][] => {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  const sep = lines.some((l) => l.includes(';')) ? ';' : lines.some((l) => l.includes('\t')) ? '\t' : ','
  return lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')))
}

/** Reconnaît les colonnes (en-tête libre) ou, à défaut, prend le 1er texte puis les 3 premiers nombres comme X, Y, cote */
export function parseNivellement(rows: unknown[][]): NivRow[] {
  const cells = rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : c)))
  const find = (hdr: unknown[], re: RegExp) => hdr.findIndex((c) => typeof c === 'string' && re.test(c.trim().toLowerCase()))
  let h = -1, iN = -1, iX = -1, iY = -1, iZ = -1
  for (let i = 0; i < Math.min(cells.length, 15); i++) {
    const x = find(cells[i], /^(x|abscisse|est|easting|e)\b|^x\s*[(\[]|lambert.*x/), y = find(cells[i], /^(y|ordonn|nord|northing|n)\b|^y\s*[(\[]|lambert.*y/)
    if (x >= 0 && y >= 0) { h = i; iX = x; iY = y; iZ = find(cells[i], /cote|ngf|alt|^z\b|^z\s*[(\[]|niveau|elev/); iN = find(cells[i], /sond|nom|ouvrage|point|essai|^id\b|ref|r[ée]f[ée]rence/); break }
  }
  const out: NivRow[] = []
  const start = h >= 0 ? h + 1 : 0
  for (let i = start; i < cells.length; i++) {
    const r = cells[i]
    let rawName = '', x: number | null, y: number | null, z: number | null
    if (h >= 0) {
      rawName = String(r[iN >= 0 ? iN : 0] ?? ''); x = num(r[iX]); y = num(r[iY]); z = iZ >= 0 ? num(r[iZ]) : null
    } else {
      const t = r.findIndex((c) => typeof c === 'string' && c.trim() && num(c) === null)
      if (t < 0) continue
      rawName = String(r[t]); const ns = r.map(num).filter((v): v is number => v !== null); x = ns[0] ?? null; y = ns[1] ?? null; z = ns[2] ?? null
    }
    const name = cleanName(rawName)
    if (!name || (x === null && y === null && z === null)) continue
    out.push({ raw: rawName.trim(), name, x, y, z })
  }
  return out
}

/** Lit un fichier CSV / TXT / Excel et en extrait les lignes de nivellement */
export async function readNivellement(file: File): Promise<NivRow[]> {
  if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    for (const n of wb.SheetNames) {
      const rows = parseNivellement(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, raw: true, defval: '' }))
      if (rows.length) return rows
    }
    return []
  }
  const buf = await file.arrayBuffer()
  let text: string
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { text = new TextDecoder('windows-1252').decode(buf) }
  return parseNivellement(csvRows(text))
}
