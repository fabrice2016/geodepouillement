/** Lecture minimale des shapefiles : polygones (.shp, types 5/15/25) et table attributaire (.dbf) */
export interface ShpPoly { bb: [number, number, number, number]; rings: number[][] }

/** Polygones dans l'ordre des enregistrements ; `keep(bb)` évite de décoder ceux qui sont hors zone (null à leur place) */
export function readShp(b: Uint8Array, keep: (bb: [number, number, number, number]) => boolean = () => true): (ShpPoly | null)[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), end = v.getInt32(24) * 2, out: (ShpPoly | null)[] = []
  let p = 100
  while (p + 8 <= Math.min(end, b.byteLength)) {
    const len = v.getInt32(p + 4) * 2, c = p + 8, t = v.getInt32(c, true)
    p = c + len
    if (t !== 5 && t !== 15 && t !== 25) { out.push(null); continue }
    const bb: [number, number, number, number] = [v.getFloat64(c + 4, true), v.getFloat64(c + 12, true), v.getFloat64(c + 20, true), v.getFloat64(c + 28, true)]
    if (!keep(bb)) { out.push(null); continue }
    const np = v.getInt32(c + 36, true), nPt = v.getInt32(c + 40, true), pts = c + 44 + 4 * np
    const parts = Array.from({ length: np }, (_, i) => v.getInt32(c + 44 + 4 * i, true))
    const rings = parts.map((s, i) => {
      const e = i + 1 < np ? parts[i + 1] : nPt, r = new Array<number>((e - s) * 2)
      for (let j = s; j < e; j++) { r[2 * (j - s)] = v.getFloat64(pts + 16 * j, true); r[2 * (j - s) + 1] = v.getFloat64(pts + 16 * j + 8, true) }
      return r
    })
    out.push({ bb, rings })
  }
  return out
}

/** Table .dbf : un objet par enregistrement (champs texte, numériques en chaîne), encodage Windows-1252 par défaut */
export function readDbf(b: Uint8Array, fields?: string[], enc = 'windows-1252'): Record<string, string>[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(4, true), hl = v.getUint16(8, true), rl = v.getUint16(10, true)
  const dec = new TextDecoder(enc), F: { nm: string; o: number; l: number }[] = []
  for (let p = 32, o = 1; p < hl - 1 && b[p] !== 0x0d; p += 32) {
    const nm = dec.decode(b.subarray(p, p + 11)).replace(/\0.*$/, ''), l = b[p + 16]
    if (!fields || fields.includes(nm)) F.push({ nm, o, l })
    o += l
  }
  const out: Record<string, string>[] = []
  for (let i = 0; i < n; i++) {
    const r = hl + i * rl, row: Record<string, string> = {}
    for (const f of F) row[f.nm] = dec.decode(b.subarray(r + f.o, r + f.o + f.l)).trim()
    out.push(row)
  }
  return out
}
