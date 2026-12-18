/**
 * Lecteurs de relevés d'appareils (portés à l'identique de l'ancien moteur) :
 *  - pressiomètre : .txt (essais + étalonnages), .lim / .bor (zip + NetCDF PRESSIOLIM), CSV de relevés (sondage ; prof. ; paliers) ;
 *  - enregistreur de paramètres de forage : .txt et CSV (en-tête Sondage / Date / GPS / Machine…), étalonnages TC / TF ;
 *  - archives .zip dépliées en fichiers.
 * Aucune dépendance au DOM : tout fonctionne sur des octets (testable sous Node).
 */
import { ok } from '../geocore'
import { decodeAuto, isGte, parseGte, type GteBilan, type GtePdg } from './gte'

export const num = (s: unknown): number | null => {
  if (s == null) return null
  const t = String(s).trim().replace(/^"|"$/g, '').replace(/[\s ]/g, '').replace(',', '.')
  if (t === '' || t === '-' || t === '–') return null
  const v = Number(t)
  return isFinite(v) ? v : null
}
export const fx = (v: unknown, d = 2) => (ok(v) ? v.toFixed(d).replace('.', ',') : '–')
/** Tabulation, point-virgule, virgule (CSV international) ou espaces ; guillemets retirés */
export function splitCells(line: string): string[] {
  const c = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : line.includes(',') && /\d\.\d/.test(line) ? line.split(',') : line.trim().split(/\s+/)
  return c.map((x) => x.trim().replace(/^"|"$/g, ''))
}

/* ---------- relevés CSV du pressiomètre (cellules : sondage ; profondeur ; paliers) ---------- */
export type RowP = { pr1?: number | null; pr15?: number | null; pr30?: number | null; p: number | null; v1?: number | null; v15: number | null; v30: number | null; v60: number | null }
/** Cellules collées : 3, 4 ou 8 colonnes */
export function rowFromVals(v: (number | null)[]): RowP | null {
  const n = v.length
  if (n >= 8) return v[3] !== null && v[7] !== null ? { pr1: v[0], pr15: v[1], pr30: v[2], p: v[3], v1: v[4], v15: v[5], v30: v[6], v60: v[7] } : null
  if (n === 4 || n === 5 || n === 6 || n === 7) return v[0] !== null && v[2] !== null && v[3] !== null ? { p: v[0], v15: v[1], v30: v[2], v60: v[3] } : null
  if (n === 3) return v.every((x) => x !== null) ? { p: v[0], v15: null, v30: v[1], v60: v[2] } : null
  return null
}
export interface RelevesGroup { name: string; z: number; rows: RowP[] }
export function parseReleves(text: string): { n: number; skipped: number; groups: RelevesGroup[] } {
  const g = new Map<string, RelevesGroup>(), res = { n: 0, skipped: 0, groups: [] as RelevesGroup[] }
  text.split(/\r?\n/).forEach((raw) => {
    if (!raw.trim()) return
    const c = splitCells(raw), z = num(c[1]), r = ok(z) && c[0] && num(c[0]) === null ? rowFromVals(c.slice(2).map(num)) : null
    if (!r) { res.skipped++; return }
    const k = c[0] + '\u0001' + z
    if (!g.has(k)) g.set(k, { name: c[0], z: z as number, rows: [] })
    g.get(k)!.rows.push(r); res.n++
  })
  res.groups = [...g.values()]
  return res
}

/* ---------- .lim / .bor : zip (description.xml + data.nc NetCDF) ---------- */
export async function unzipLim(u8: Uint8Array): Promise<Record<string, Uint8Array>> {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  let e = -1
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('archive illisible')
  const n = dv.getUint16(e + 10, true)
  let p = dv.getUint32(e + 16, true)
  const out: Record<string, Uint8Array> = {}
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const meth = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true)
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))
    p += 46 + nl + xl + cl
    const ln = dv.getUint16(lo + 26, true), lx = dv.getUint16(lo + 28, true), d0 = lo + 30 + ln + lx, raw = u8.subarray(d0, d0 + cs)
    if (meth === 0) out[name] = raw.slice()
    else if (meth === 8) {
      const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter()
      w.write(raw as unknown as BufferSource); w.close()
      out[name] = new Uint8Array(await new Response(ds.readable).arrayBuffer())
    }
  }
  return out
}

/** NetCDF classique (versions 1 et 2), variables d'enregistrement comprises */
export function readNc(u8: Uint8Array): Record<string, number[]> {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  let p = 0
  const u32 = () => { const v = dv.getUint32(p); p += 4; return v }
  const str = () => { const n = u32(), s = new TextDecoder().decode(u8.subarray(p, p + n)); p += (n + 3) & ~3; return s }
  if (String.fromCharCode(u8[0], u8[1], u8[2]) !== 'CDF') throw new Error('fichier de mesures NetCDF attendu')
  const ver = u8[3]
  p = 4
  let nrec = u32()
  const SZ: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8 }
  const rd = (t: number, n: number, off: number) => {
    const a: number[] = []
    for (let i = 0; i < n; i++) { const o = off + i * SZ[t]; a.push(t === 1 ? dv.getInt8(o) : t === 3 ? dv.getInt16(o) : t === 4 ? dv.getInt32(o) : t === 5 ? dv.getFloat32(o) : t === 6 ? dv.getFloat64(o) : u8[o]) }
    return a
  }
  const attrs = () => { u32(); const n = u32(); for (let i = 0; i < n; i++) { str(); const t = u32(), c = u32(); p += (SZ[t] * c + 3) & ~3 } }
  u32()
  const nd = u32(), dims: { n: string; len: number }[] = []
  for (let i = 0; i < nd; i++) dims.push({ n: str(), len: u32() })
  attrs(); u32()
  const nv = u32(), vars: { nm: string; ids: number[]; t: number; vs: number; beg: number }[] = []
  for (let i = 0; i < nv; i++) {
    const nm = str(), k = u32(), ids: number[] = []
    for (let j = 0; j < k; j++) ids.push(u32())
    attrs()
    const t = u32(), vs = u32()
    let beg: number
    if (ver === 2) { beg = Number(dv.getBigUint64(p)); p += 8 } else beg = u32()
    vars.push({ nm, ids, t, vs, beg })
  }
  const rdim = dims.findIndex((d) => d.len === 0), isR = (v: { ids: number[] }) => rdim >= 0 && v.ids[0] === rdim, recV = vars.filter(isR), recsz = recV.reduce((s, v) => s + v.vs, 0)
  if (nrec === 0xFFFFFFFF && recV.length) nrec = Math.floor((u8.length - Math.min(...recV.map((v) => v.beg))) / recsz)
  const out: Record<string, number[]> = {}
  vars.forEach((v) => {
    const per = v.ids.slice(isR(v) ? 1 : 0).reduce((s, i) => s * dims[i].len, 1)
    if (!isR(v)) { out[v.nm] = rd(v.t, per, v.beg); return }
    const a: number[] = []
    for (let r = 0; r < nrec; r++) a.push(...rd(v.t, per, v.beg + r * recsz))
    out[v.nm] = a
  })
  return out
}

/* ---------- pressiomètre .txt ---------- */
export interface PressioTest { n: number; date: string; time: string; serial: string; z: number | null; hc: number | null; label: string; type: string; dci: number | null; tubeCode: string; lc: number | null; vcNom: number | null; di: number | null; rows: { pr: number | null; pg: number | null; v15: number; v30: number; v60: number; pr60: number | null; pg60: number | null }[]; fendu?: boolean | null; tube?: any; air?: any }
export interface PressioFile { kind: 'pressio'; fname: string; sd: string; proj: string; tests: PressioTest[]; cals: PressioTest[]; lim?: boolean }
export function parsePressioTxt(text: string, fname: string): PressioFile {
  const res: PressioFile = { kind: 'pressio', fname, sd: '', proj: '', tests: [], cals: [] }
  let cur: PressioTest | null = null
  text.split(/\r?\n/).forEach((raw) => {
    const c = raw.split('\t').map((x) => x.trim())
    if (c[0] === 'S') { res.sd = c[1] || ''; res.proj = c[2] || '' }
    else if (c[0] === 'E') {
      const d = c[2] || '', date = /^\d{6}$/.test(d) ? d.slice(0, 2) + '/' + d.slice(2, 4) + '/20' + d.slice(4) : d
      cur = { n: +c[1], date, time: c[3] || '', serial: c[5] || '', z: num(c[10]), hc: num(c[11]), label: c[13] || '', type: (c[19] || 'E').toUpperCase(), dci: num(c[20]), tubeCode: c[21] || '', lc: num(c[22]), vcNom: num(c[23]), di: num(c[24]), rows: [] };
      (cur.type === 'E' ? res.tests : res.cals).push(cur)
    } else if (c[0] === 'P' && cur) {
      const a = c.slice(2, 9).map(num)
      if (a[0] !== null && a[2] !== null && a[3] !== null && a[4] !== null) cur.rows.push({ pr: a[0], pg: a[1], v15: a[2], v30: a[3], v60: a[4], pr60: a[5], pg60: a[6] })
    }
  })
  return res
}

/* ---------- enregistreur de paramètres de forage ---------- */
export interface ForageRow { z: number; VIA: number | null; PI: number | null; PO: number | null; CR: number | null; PR?: number | null }
export interface ForageInfo { machine: string; debut: string; fin: string; contrat: string; chantier: string; longueur: number | null }
export interface ForageFile { kind: 'forage'; fname: string; proj: string; sd: string; date: string; ts: number; rows: ForageRow[]; info?: ForageInfo;
  /** export Jean Lutz ComplexExport_GTE : texte de l'outil, ajouts de tiges (m), bilan pressiométrique (MPa), pénétromètre dynamique (Nd10) */
  outil?: string; tiges?: number[]; bilan?: GteBilan[]; pdg?: GtePdg[]; lat?: number | null; lon?: number | null; alt?: number | null; cal?: string; main?: boolean; csv?: boolean; parts?: string[] }
export function parseForageTxt(text: string, fname: string): ForageFile {
  const L = text.split(/\r?\n/), res: ForageFile = { kind: 'forage', fname, proj: (L[0] || '').trim(), sd: (L[1] || '').trim(), date: '', ts: 0, rows: [] }
  /* étalonnage à vide : le nom du sondage est suivi de « TC AT » (début) ou « TC ST » (fin), avec ou sans espace ; le sondage est le nom qui précède */
  { const m = /^(.+?)\s*TC\s*(AT|ST)$/i.exec(res.sd); if (m) { res.sd = m[1].trim(); res.cal = m[2].toUpperCase() === 'AT' ? 'd' : 'f' } }
  const m = /Date\s*:\s*(.+)/.exec(text)
  if (m) res.date = m[1].trim()
  { const d = /(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d)\s*h\s*(\d\d)/.exec(res.date || ''); res.ts = d ? +(d[3] + d[2] + d[1] + d[4] + d[5]) : 0 }
  L.forEach((raw) => { const c = raw.split('\t'); if (c.length < 6 || !/^\s*-?\d/.test(c[0])) return; const z = num(c[0]); if (z === null) return; res.rows.push({ z, VIA: num(c[1]), PO: num(c[3]), CR: num(c[5]), PI: num(c[4]) }) })
  return res
}

/** Position GPS (WGS84, RGF93 ≈ WGS84) → repère du projet : Lambert-93, coniques conformes CC42 à CC50, WGS84 ; repère local : non converti */
export function lonLatToCrs(crs: string, lon: number, lat: number): [number, number] | null {
  if (crs === 'wgs84') return [lon, lat]
  const A = 6378137, E2 = 0.00669438002290, E = Math.sqrt(E2), R = Math.PI / 180
  const m = (p: number) => Math.cos(p) / Math.sqrt(1 - E2 * Math.sin(p) ** 2), t = (p: number) => Math.tan(Math.PI / 4 - p / 2) / Math.pow((1 - E * Math.sin(p)) / (1 + E * Math.sin(p)), E / 2)
  let p1: number, p2: number, p0: number, x0: number, y0: number
  const l0 = 3, c = /^cc(4[2-9]|50)$/.exec(crs)
  if (crs === 'lambert93') { p1 = 44; p2 = 49; p0 = 46.5; x0 = 700000; y0 = 6600000 } else if (c) { const z = +c[1]; p1 = z - 0.75; p2 = z + 0.75; p0 = z; x0 = 1700000; y0 = (z - 41) * 1000000 + 200000 } else return null
  p1 *= R; p2 *= R; p0 *= R
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2))), F = m(p1) / (n * Math.pow(t(p1), n)), r0 = A * F * Math.pow(t(p0), n)
  const r = A * F * Math.pow(t(lat * R), n), th = n * (lon * R - l0 * R)
  return [x0 + r * Math.sin(th), y0 + r0 - r * Math.cos(th)]
}

/** Enregistreur de paramètres de forage au format CSV (« Profondeur (m);Vitesse déplacement… », en-tête Sondage / Date / Longueur dans les premières colonnes).
 *  Les fichiers suffixés TC (début) et TF ou TCF (fin) sont les étalonnages à vide du sondage : éléments joints à l'enregistrement principal. */
export function parseForageCsv(text: string, fname: string): ForageFile {
  const meta: Record<string, string> = {}, rows: ForageRow[] = []
  let H: string[] | null = null
  const find = (re: RegExp, d: number) => { const k = H ? H.findIndex((h) => re.test(h)) : -1; return k >= 0 ? k : d }
  let ix: { z: number; VIA: number; PI: number; PO: number; PR: number; CR: number } | null = null
  text.replace(/^﻿/, '').split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return
    const c = raw.split(';')
    if (i === 0) { // colonnes lues d'après l'en-tête (l'ordre varie selon l'enregistreur) ; à défaut, ordre historique
      H = c.map((h) => h.trim().toLowerCase())
      ix = { z: find(/^profondeur/, 3), VIA: find(/^vitesse d[ée]placement|^vitesse d.avancement/, 4), PI: find(/injection|^pression \(bar\)/, 5), PO: find(/outil/, 6), PR: find(/retenue/, 7), CR: find(/couple|rotation \(bar\)/, 8) }
      return
    }
    if (c[0] && c[0].trim() && c[1] && c[1].trim()) meta[c[0].trim()] = c[1].trim()
    const X = ix!
    if (!/\d/.test(c[X.z] || '')) return
    const z = num(c[X.z])
    if (z === null) return
    rows.push({ z, VIA: num(c[X.VIA]), PI: num(c[X.PI]), PO: num(c[X.PO]), CR: num(c[X.CR]), PR: num(c[X.PR]) })
  })
  const full = meta['Sondage'] || meta['Nom'] || (/ - ([\w+]+)\.csv$/i.exec(fname) || [])[1] || '', m = /^(.+?)(TCF|TC|TF)$/i.exec(full)
  const dd = (/^(\d\d)\/(\d\d)\/(\d{4})[ T](\d\d):(\d\d)/.exec(meta['Date début'] || '') as string[] | null) || (() => { const q = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(meta['Date début'] || ''); return q ? ['', q[3], q[2], q[1], q[4], q[5]] : null })()
  const dms = (v: unknown) => {
    const t = String(v || ''), q = /(-?)\s*(\d+)\s*°\s*(\d+)\s*['′’]\s*([\d.,]+)\s*(?:["″”]|['′’]{1,2})?\s*([NSEWO])?/i.exec(t)
    if (!q) return num(v)
    const x = +q[2] + +q[3] / 60 + +String(q[4]).replace(',', '.') / 3600, h = (q[5] || '').toUpperCase()
    return h === 'S' || h === 'W' || h === 'O' || q[1] === '-' ? -x : x
  }
  const iso = (v: string) => { const q = (/^(\d\d)\/(\d\d)\/(\d{4})[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(v || '') as string[] | null) || (() => { const w = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(v || ''); return w ? ['', w[3], w[2], w[1], w[4], w[5], w[6]] : null })(); return q ? `${q[3]}-${q[2]}-${q[1]}T${q[4]}:${q[5]}:${q[6] || '00'}` : '' }
  const info: ForageInfo = { machine: meta['Machine'] || '', debut: iso(meta['Date début']), fin: iso(meta['Date fin']), contrat: meta['Contrat'] || '', chantier: meta['Chantier'] || '', longueur: num(meta['Longueur (m)']) }
  const lat = dms(meta['Latitude']), lon = dms(meta['Longitude']), alt = num(meta['Altitude (m)'])
  return { kind: 'forage', fname, info, lat: ok(lat) ? lat : null, lon: ok(lon) ? lon : null, alt: ok(alt) && alt !== 0 ? alt : null, proj: meta['Contrat'] || '', sd: m ? m[1] : full, date: dd ? `${dd[1]}/${dd[2]}/${dd[3]} ${dd[4]}:${dd[5]}` : '', ts: dd ? +(dd[3] + dd[2] + dd[1] + dd[4] + dd[5]) : 0, rows, cal: m ? (m[2].toUpperCase() === 'TC' ? 'd' : 'f') : '', main: !m, csv: true }
}

/* ---------- fichier .lim / .bor ---------- */
export interface LimFile {
  kind: 'lim'; sect: string; plRef: string; vlRef: string; hcu: number | null; zt: number | null; fname: string; ref: string; proj: string; op: string; serial: string; date: string; time: string; uid: string; cu: string; fendu: boolean
  fiche: { lc: number | null; dc: number | null; dci: number | null; di: number | null; pmBar: number | null }
  rows: { pr1: number | null; pr15: number | null; pr30: number | null; p: number | null; v1: number | null; v15: number | null; v30: number | null; v60: number | null }[]
}
export interface CsvFile { kind: 'csv'; fname: string; text: string }
export type DeviceItem = PressioFile | ForageFile | LimFile | CsvFile

const xmlDecode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&')
/** Texte du premier élément portant ce nom (équivalent de getElementsByTagName(tag)[0].textContent pour les éléments feuilles du descriptif) */
const xmlTag = (xml: string, tag: string) => { const m = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '\\s*>').exec(xml); return m ? xmlDecode(m[1].replace(/<!\[CDATA\[|\]\]>/g, '')).trim() : '' }
const xmlHas = (xml: string, tag: string) => new RegExp('<' + tag + '[\\s>/]').test(xml)

/** Lit un fichier d'appareil : renvoie null si le format n'est pas reconnu */
/** Export Jean Lutz « ComplexExport_GTE » : paramètres de forage (colonnes lues par leur nom), en-tête, outil, ajouts de tiges et bilan pressiométrique */
export function parseForageGte(text: string, fname: string): ForageFile {
  const g = parseGte(text)
  const fr = (iso: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}` : '' }
  const date = fr(g.debut), d = /^(\d\d)\/(\d\d)\/(\d{4})(?: (\d\d):(\d\d))?/.exec(date)
  const nom = g.sondage || fname.replace(/^.*[\\/]/, '').replace(/\.\w+$/, '').replace(/^A(?=[A-Za-z]{2}\d)/, '')
  /* étalonnage à vide : nom du sondage suivi de TD / TC (début) ou TF / TCF (fin), ex. SP2TD, SP2TF */
  const et = /^(.*\d)[\s_-]*(TCD|TCF|TD|TC|TF)$/i.exec(nom.trim()), cal = et ? (/F$/i.test(et[2]) ? 'f' : 'd') : undefined
  return {
    kind: 'forage', fname, proj: g.contrat, sd: et ? et[1].trim() : nom, date, ts: d ? +(d[3] + d[2] + d[1] + (d[4] ?? '00') + (d[5] ?? '00')) : 0,
    rows: g.rows.map((r) => ({ z: r.z, VIA: r.VIA, PO: r.PO, PI: r.PI, CR: r.CR, PR: r.PR })), main: !cal, ...(cal ? { cal } : {}),
    lat: g.lat, lon: g.lon, alt: g.lat !== null && g.zt !== null && g.zt !== 0 ? g.zt : null,
    info: { machine: g.machine, debut: g.debut, fin: g.fin, contrat: g.contrat, chantier: g.chantier, longueur: g.zfin },
    outil: g.outil, tiges: g.tiges, bilan: g.bilan, pdg: g.pdg,
  }
}

export async function readDeviceBytes(u8: Uint8Array, fname: string): Promise<DeviceItem | null> {
  if (u8[0] === 0x50 && u8[1] === 0x4b) { // .lim / .bor : zip (description.xml + data.nc)
    const z = await unzipLim(u8)
    if (!z['data.nc']) throw new Error('data.nc absent')
    const nc = readNc(z['data.nc']), xml = new TextDecoder().decode(z['description.xml'] || new Uint8Array())
    const t = (tag: string) => xmlTag(xml, tag), nz = (tag: string) => num(t(tag))
    const n = (nc.STEP || nc.PR60 || []).length, g = (k: string, i: number) => (nc[k] && ok(nc[k][i]) ? +nc[k][i] : null), rows: LimFile['rows'] = []
    for (let i = 0; i < n; i++) rows.push({ pr1: g('PR1', i), pr15: g('PR15', i), pr30: g('PR30', i), p: g('PR60', i), v1: g('V1', i), v15: g('V15', i), v30: g('V30', i), v60: g('V60', i) })
    const sect = xmlHas(xml, 'ground') ? 'ground' : xmlHas(xml, 'pressure_loss') ? 'pressure_loss' : 'volume_loss'
    return {
      kind: 'lim', sect, plRef: t('pressure_loss_filename'), vlRef: t('volume_loss_filename'), hcu: nz('cu_height'), zt: nz('test_depth'), fname, ref: t('borehole_ref'), proj: t('project_ref'), op: t('operator'), serial: t('serial'),
      date: (t('creation') || '').slice(0, 10), time: (t('creation') || '').slice(11, 16), uid: t('filename'), cu: t('cu_ref'), fendu: t('slotted_tube') === 'true',
      fiche: { lc: nz('central_cell_length'), dc: nz('central_cell_diameter'), dci: nz('central_cell_diameter_inside_slotted_tube'), di: nz('calibration_cylinder_diameter'), pmBar: nz('membrane_pressure_loss') }, rows,
    }
  }
  const text = decodeAuto(u8)
  if (isGte(text)) return parseForageGte(text, fname)
  if (/^S\t/m.test(text) && /^E\t/m.test(text) && /^P\t/m.test(text)) return parsePressioTxt(text, fname)
  if (/Profondeur\s+Vitesse/i.test(text)) return parseForageTxt(text, fname)
  if (/Profondeur \(m\);\s*Vitesse/i.test(text.slice(0, 600))) return parseForageCsv(text, fname)
  if (parseReleves(text).n) return { kind: 'csv', fname, text }
  return null
}

/** Fichier à importer : nom + octets (indépendant de `File`, utilisable sous Node) */
export interface RawFile { name: string; bytes: Uint8Array }

/** Archives .zip (hors .lim/.bor, qui sont eux-mêmes des zip d'appareil) : leurs fichiers sont importés comme s'ils avaient été déposés un à un ;
 *  les .lsv (enregistrements bruts de l'appareil) sont ignorés, leurs mesures étant dans les rapports CSV ; doublons de nom et de taille écartés. */
export async function expandArchives(fl: RawFile[]): Promise<{ files: RawFile[]; nz: number; lsv: number; dup: number }> {
  const out: RawFile[] = [], seen = new Set<string>()
  let nz = 0, lsv = 0, dup = 0
  const add = (f: RawFile) => { const k = f.name + '|' + f.bytes.length; if (seen.has(k)) { dup++; return } seen.add(k); if (/\.lsv$/i.test(f.name)) { lsv++; return } out.push(f) }
  for (const f of fl) {
    if (!/\.zip$/i.test(f.name)) { add(f); continue }
    try {
      const z = await unzipLim(f.bytes)
      nz++
      for (const [nm, u8] of Object.entries(z)) { if (!nm || nm.endsWith('/')) continue; add({ name: nm.split('/').pop()!, bytes: u8 }) }
    } catch { out.push(f) }
  }
  return { files: out, nz, lsv, dup }
}
