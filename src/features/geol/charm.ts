import { unzip } from './zip'
import { readDbf, readShp } from './shp'

/** Carte géologique harmonisée au 1/50 000 (BD Charm-50, BRGM), découpée autour du chantier. Coordonnées en Lambert-93. */
export interface CharmForm { code: number; notation: string; descr: string; rgb: string }
export interface CharmPoly { f: number; bb: [number, number, number, number]; rings: number[][] }
export interface Charm { nom: string; date: string; centre: [number, number]; rayon: number; forms: CharmForm[]; polys: CharmPoly[] }

/** rayon de découpe à l'import (m) : la légende peut aller jusqu'à ce rayon */
export const RAYON_IMPORT = 3000
export const RAYONS = [250, 500, 1000, 2000, 3000]

/** CMJN en % (champs C_FOND, M_FOND, J_FOND, N_FOND) → #rrggbb, conversion utilisée par le style BRGM */
export function cmjn(c: number, m: number, j: number, n: number) {
  const k = (x: number) => Math.round(255 * (1 - Math.min(100, Math.max(0, x)) / 100) * (1 - Math.min(100, Math.max(0, n)) / 100))
  return '#' + [c, m, j].map((x) => k(x).toString(16).padStart(2, '0')).join('')
}

/** simplification Douglas-Peucker d'un anneau plat [x0,y0,x1,y1…] (tolérance en m, 1 m ≪ précision du 1/50 000) */
export function simplifie(r: number[], tol = 1): number[] {
  const n = r.length / 2
  if (n <= 4) return r
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1
  const st: [number, number][] = [[0, n - 1]]
  while (st.length) {
    const [a, b] = st.pop()!, ax = r[2 * a], ay = r[2 * a + 1], dx = r[2 * b] - ax, dy = r[2 * b + 1] - ay, l = Math.hypot(dx, dy)
    let im = -1, dm = tol
    for (let i = a + 1; i < b; i++) { const x = r[2 * i] - ax, y = r[2 * i + 1] - ay, d = l ? Math.abs(x * dy - y * dx) / l : Math.hypot(x, y); if (d > dm) { dm = d; im = i } }
    if (im >= 0) { keep[im] = 1; st.push([a, im], [im, b]) }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(r[2 * i], r[2 * i + 1])
  return out.length >= 8 ? out : r
}

const recouvre = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]

/** Lit le zip InfoTerre (GEO050K_HARM_0xx.zip) ou les fichiers *_S_FGEOL_*.shp et .dbf, et ne garde que les polygones autour de `centre` */
export async function importCharm(files: File[], centre: [number, number], rayon = RAYON_IMPORT): Promise<Charm> {
  let shp: Uint8Array | undefined, dbf: Uint8Array | undefined, nom = files[0]?.name ?? ''
  const isF = (n: string, ext: string) => /S_FGEOL/i.test(n) && n.toLowerCase().endsWith(ext)
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const m = await unzip(await f.arrayBuffer(), (n) => isF(n, '.shp') || isF(n, '.dbf'))
      for (const [n, b] of m) { if (n.toLowerCase().endsWith('.shp')) shp = b; else dbf = b }
    } else if (isF(f.name, '.shp') || (!shp && f.name.toLowerCase().endsWith('.shp'))) shp = new Uint8Array(await f.arrayBuffer())
    else if (isF(f.name, '.dbf') || (!dbf && f.name.toLowerCase().endsWith('.dbf'))) dbf = new Uint8Array(await f.arrayBuffer())
  }
  if (!shp || !dbf) throw new Error('Couche des formations introuvable : il faut le fichier *_S_FGEOL_*.shp et son .dbf (ou le zip complet d’InfoTerre).')
  const zone = [centre[0] - rayon, centre[1] - rayon, centre[0] + rayon, centre[1] + rayon]
  const polys = readShp(shp, (bb) => recouvre(bb, zone))
  const rows = readDbf(dbf, ['CODE_LEG', 'NOTATION', 'DESCR', 'C_FOND', 'M_FOND', 'J_FOND', 'N_FOND'])
  if (!rows[0] || !('NOTATION' in rows[0]) || !('DESCR' in rows[0])) throw new Error('Table attributaire inattendue : ce n’est pas une couche de formations BD Charm-50 (champs NOTATION, DESCR).')
  const forms: CharmForm[] = [], idx = new Map<string, number>(), out: CharmPoly[] = []
  const r1 = (a: number[]) => a.map((x) => Math.round(x * 2) / 2)
  polys.forEach((p, i) => {
    if (!p || !rows[i]) return
    const r = rows[i], key = `${r.CODE_LEG}|${r.NOTATION}`
    let f = idx.get(key)
    if (f === undefined) { f = forms.length; idx.set(key, f); forms.push({ code: +r.CODE_LEG || 0, notation: r.NOTATION, descr: r.DESCR, rgb: cmjn(+r.C_FOND || 0, +r.M_FOND || 0, +r.J_FOND || 0, +r.N_FOND || 0) }) }
    out.push({ f, bb: p.bb, rings: p.rings.map((q) => r1(simplifie(q))) })
  })
  if (!out.length) throw new Error('Aucune formation autour du chantier : vérifiez le département du fichier.')
  return { nom, date: new Date().toLocaleDateString('fr-FR'), centre, rayon, forms, polys: out }
}

/** point dans le polygone (pair-impair sur tous les anneaux : les trous sont exclus) */
export function dansPoly(p: CharmPoly, x: number, y: number) {
  if (x < p.bb[0] || x > p.bb[2] || y < p.bb[1] || y > p.bb[3]) return false
  let in_ = false
  for (const r of p.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_
  }
  return in_
}
function distPoly(p: CharmPoly, x: number, y: number) {
  if (dansPoly(p, x, y)) return 0
  let d = Infinity
  for (const r of p.rings) for (let i = 2; i < r.length; i += 2) {
    const ax = r[i - 2], ay = r[i - 1], bx = r[i], by = r[i + 1], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0
    d = Math.min(d, Math.hypot(ax + t * dx - x, ay + t * dy - y))
  }
  return d
}

export const formationAt = (ch: Charm, x: number, y: number): CharmForm | null => { const p = ch.polys.find((q) => dansPoly(q, x, y)); return p ? ch.forms[p.f] : null }

/** Formations à moins de `r` m du point, dans l'ordre de la légende (des plus récentes aux plus anciennes) ; d = distance (0 = au droit du point) */
export function legendeAutour(ch: Charm, x: number, y: number, r: number): { form: CharmForm; d: number }[] {
  const best = new Map<number, number>(), zone = [x - r, y - r, x + r, y + r]
  for (const p of ch.polys) {
    if (!recouvre(p.bb, zone) || (best.get(p.f) ?? Infinity) === 0) continue
    const d = distPoly(p, x, y)
    if (d <= r && d < (best.get(p.f) ?? Infinity)) best.set(p.f, d)
  }
  return [...best].map(([f, d]) => ({ form: ch.forms[f], d })).sort((a, b) => a.form.code - b.form.code || a.form.notation.localeCompare(b.form.notation))
}
