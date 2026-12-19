import { describe, expect, it } from 'vitest'
import { cmjn, dansPoly, formationAt, legendeAutour, simplifie, type Charm } from './charm'
import { readDbf, readShp } from './shp'
import { unzip } from './zip'

const carre = (x0: number, y0: number, c: number) => [x0, y0, x0, y0 + c, x0 + c, y0 + c, x0 + c, y0, x0, y0]
const ch: Charm = {
  nom: 't', date: '', centre: [0, 0], rayon: 3000,
  forms: [{ code: 16, notation: 'Fyc', descr: 'Moyenne terrasse', rgb: '#bfffbf' }, { code: 9, notation: 'Fz', descr: 'Alluvions modernes', rgb: '#e6ffff' }, { code: 30, notation: 'C4', descr: 'Coniacien', rgb: '#00ff00' }],
  polys: [
    { f: 0, bb: [-100, -100, 100, 100], rings: [carre(-100, -100, 200), carre(-10, -10, 20)] }, // trou au centre
    { f: 1, bb: [300, 0, 400, 100], rings: [carre(300, 0, 100)] },
    { f: 2, bb: [5000, 0, 5100, 100], rings: [carre(5000, 0, 100)] },
  ],
}

describe('BD Charm-50', () => {
  it('couleur CMJN du BRGM', () => { expect(cmjn(25, 0, 25, 0)).toBe('#bfffbf'); expect(cmjn(100, 0, 100, 0)).toBe('#00ff00'); expect(cmjn(0, 0, 0, 100)).toBe('#000000') })
  it('point dans un polygone à trou', () => { expect(dansPoly(ch.polys[0], 50, 50)).toBe(true); expect(dansPoly(ch.polys[0], 0, 0)).toBe(false) })
  it('formation au droit d’un point', () => { expect(formationAt(ch, 50, 50)?.notation).toBe('Fyc'); expect(formationAt(ch, 1000, 1000)).toBeNull() })
  it('légende autour : rayon et ordre de la légende', () => {
    const l = legendeAutour(ch, 50, 50, 500)
    expect(l.map((x) => x.form.notation)).toEqual(['Fz', 'Fyc'])
    expect(l.find((x) => x.form.notation === 'Fyc')!.d).toBe(0)
    expect(Math.round(l[0].d)).toBe(250)
  })
  it('simplification : les points alignés disparaissent', () => {
    const r = [0, 0, 50, 0.1, 100, 0, 100, 100, 0, 100, 0, 0]
    expect(simplifie(r, 1)).toEqual([0, 0, 100, 0, 100, 100, 0, 100, 0, 0])
  })
})

/** fabrique un .shp d'un polygone et un .dbf de deux champs */
function shpPoly(ring: number[]) {
  const np = ring.length / 2, len = 44 + 4 + 16 * np, b = new DataView(new ArrayBuffer(100 + 8 + len))
  b.setInt32(0, 9994); b.setInt32(24, (100 + 8 + len) / 2); b.setInt32(28, 1000, true); b.setInt32(32, 5, true)
  b.setInt32(100, 1); b.setInt32(104, len / 2); const c = 108
  b.setInt32(c, 5, true); [0, 0, 10, 10].forEach((v, i) => b.setFloat64(c + 4 + 8 * i, v, true)); b.setInt32(c + 36, 1, true); b.setInt32(c + 40, np, true); b.setInt32(c + 44, 0, true)
  ring.forEach((v, i) => b.setFloat64(c + 48 + 8 * i, v, true))
  return new Uint8Array(b.buffer)
}
function dbf(rows: [string, string][]) {
  const F = [['NOTATION', 6], ['DESCR', 12]] as const, hl = 32 + 32 * F.length + 1, rl = 1 + 18, b = new Uint8Array(hl + rl * rows.length + 1), v = new DataView(b.buffer)
  b[0] = 3; v.setUint32(4, rows.length, true); v.setUint16(8, hl, true); v.setUint16(10, rl, true)
  F.forEach(([n, l], i) => { const p = 32 + 32 * i; for (let k = 0; k < n.length; k++) b[p + k] = n.charCodeAt(k); b[p + 11] = 67; b[p + 16] = l })
  b[hl - 1] = 0x0d
  rows.forEach((r, i) => { const p = hl + i * rl; b[p] = 32; const s = r[0].padEnd(6) + r[1].padEnd(12); for (let k = 0; k < 18; k++) b[p + 1 + k] = s.charCodeAt(k) })
  return b
}

describe('lecteurs shapefile et zip', () => {
  it('lit un polygone et sa table (accents Windows-1252)', () => {
    const p = readShp(shpPoly(carre(0, 0, 10)))
    expect(p[0]!.rings[0]).toEqual(carre(0, 0, 10))
    expect(readShp(shpPoly(carre(0, 0, 10)), () => false)).toEqual([null])
    const t = readDbf(dbf([['Fyc', 'Alluvions é']]))
    expect(t).toEqual([{ NOTATION: 'Fyc', DESCR: 'Alluvions é' }])
  })
  it('lit une archive zip (entrée stockée)', async () => {
    const name = new TextEncoder().encode('a_S_FGEOL.dbf'), data = new TextEncoder().encode('bonjour')
    const loc = new Uint8Array(30 + name.length + data.length), lv = new DataView(loc.buffer)
    lv.setUint32(0, 0x04034b50, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); loc.set(name, 30); loc.set(data, 30 + name.length)
    const cen = new Uint8Array(46 + name.length), cv = new DataView(cen.buffer)
    cv.setUint32(0, 0x02014b50, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, 0, true); cen.set(name, 46)
    const end = new Uint8Array(22), ev = new DataView(end.buffer)
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true); ev.setUint32(12, cen.length, true); ev.setUint32(16, loc.length, true)
    const all = new Uint8Array(loc.length + cen.length + 22); all.set(loc); all.set(cen, loc.length); all.set(end, loc.length + cen.length)
    const m = await unzip(all.buffer, () => true)
    expect(new TextDecoder().decode(m.get('a_S_FGEOL.dbf'))).toBe('bonjour')
  })
})
