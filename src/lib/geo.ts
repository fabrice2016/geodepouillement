/** Repères de coordonnées (France métropolitaine) et projection Web Mercator des fonds de carte. */
export interface CrsDef { id: string; label: string; unit: 'm' | '°'; group: string }
export const CRS_LIST: CrsDef[] = [
  { id: 'local', label: 'Repère local (m)', unit: 'm', group: 'Sans géoréférencement' },
  { id: 'lambert93', label: 'Lambert-93 (RGF93, EPSG:2154)', unit: 'm', group: 'France métropolitaine' },
  { id: 'wgs84', label: 'WGS84 longitude / latitude (°)', unit: '°', group: 'France métropolitaine' },
  ...Array.from({ length: 9 }, (_, i) => ({ id: `cc${42 + i}`, label: `Conique Conforme CC${42 + i} (RGF93, EPSG:${3942 + i})`, unit: 'm' as const, group: 'Coniques conformes (zones de latitude)' })),
]
export const crsLabel = (id: string) => CRS_LIST.find((c) => c.id === id)?.label ?? (id === 'local' ? 'Repère local (m)' : id)
/** Le repère permet-il de situer les sondages sur une carte ? */
export const isGeoref = (id: string) => CRS_LIST.some((c) => c.id === id && c.id !== 'local')

const A = 6378137, E2 = 0.00669438002290, E = Math.sqrt(E2), RAD = Math.PI / 180

interface Lcc { phi0: number; lam0: number; x0: number; y0: number; n: number; F: number; r0: number }
const m = (phi: number) => Math.cos(phi) / Math.sqrt(1 - E2 * Math.sin(phi) ** 2)
const t = (phi: number) => Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2)
function lcc(phi1d: number, phi2d: number, phi0d: number, lam0d: number, x0: number, y0: number): Lcc {
  const p1 = phi1d * RAD, p2 = phi2d * RAD, p0 = phi0d * RAD
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2)))
  const F = m(p1) / (n * Math.pow(t(p1), n))
  return { phi0: p0, lam0: lam0d * RAD, x0, y0, n, F, r0: A * F * Math.pow(t(p0), n) }
}
const L93 = lcc(44, 49, 46.5, 3, 700000, 6600000)
const CC = (z: number) => lcc(z - 0.75, z + 0.75, z, 3, 1700000, (z - 41) * 1000000 + 200000)
const ccCache: Record<string, Lcc> = {}
const projOf = (id: string): Lcc | null => {
  if (id === 'lambert93') return L93
  const mm = /^cc(4[2-9]|50)$/.exec(id)
  return mm ? (ccCache[id] ??= CC(+mm[1])) : null
}

const fwd = (P: Lcc, lonDeg: number, latDeg: number): [number, number] => {
  const phi = latDeg * RAD, lam = lonDeg * RAD
  const r = A * P.F * Math.pow(t(phi), P.n), th = P.n * (lam - P.lam0)
  return [P.x0 + r * Math.sin(th), P.y0 + P.r0 - r * Math.cos(th)]
}
const inv = (P: Lcc, x: number, y: number): [number, number] => {
  const dx = x - P.x0, dy = P.r0 - (y - P.y0)
  const r = Math.sign(P.n) * Math.hypot(dx, dy), th = Math.atan2(dx / r, dy / r)
  const tt = Math.pow(r / (A * P.F), 1 / P.n)
  let phi = Math.PI / 2 - 2 * Math.atan(tt)
  for (let i = 0; i < 8; i++) phi = Math.PI / 2 - 2 * Math.atan(tt * Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2))
  return [(th / P.n + P.lam0) / RAD, phi / RAD]
}

/** Coordonnées du repère → [longitude, latitude] en degrés (RGF93 ≈ WGS84) */
export function toLonLat(crs: string, x: number, y: number): [number, number] | null {
  if (crs === 'wgs84') return [x, y]
  const P = projOf(crs)
  return P ? inv(P, x, y) : null
}
/** [longitude, latitude] → coordonnées du repère */
export function fromLonLat(crs: string, lon: number, lat: number): [number, number] | null {
  if (crs === 'wgs84') return [lon, lat]
  const P = projOf(crs)
  return P ? fwd(P, lon, lat) : null
}
/** Conversion d'un repère à l'autre (null si l'un des deux n'est pas géoréférencé) */
export function convertCrs(from: string, to: string, x: number, y: number): [number, number] | null {
  if (from === to) return [x, y]
  const ll = toLonLat(from, x, y)
  return ll ? fromLonLat(to, ll[0], ll[1]) : null
}
/** Repère métrique dans lequel le plan est dessiné (le WGS84 est tracé en Lambert-93) */
export const planCrs = (crs: string) => (crs === 'wgs84' ? 'lambert93' : crs)

/* ---- Web Mercator (EPSG:3857) et tuiles ---- */
const R = 6378137, ORIGIN = Math.PI * R
export const lonLatToMerc = (lon: number, lat: number): [number, number] => [R * lon * RAD, R * Math.log(Math.tan(Math.PI / 4 + (Math.max(-85.05, Math.min(85.05, lat)) * RAD) / 2))]
export const mercToLonLat = (x: number, y: number): [number, number] => [(x / R) / RAD, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD]
/** Emprise Web Mercator d'une tuile z/x/y : [xmin, ymin, xmax, ymax] */
export function tileBounds(z: number, x: number, y: number): [number, number, number, number] {
  const s = (2 * ORIGIN) / 2 ** z
  return [-ORIGIN + x * s, ORIGIN - (y + 1) * s, -ORIGIN + (x + 1) * s, ORIGIN - y * s]
}
export const tileRange = (z: number, xmin: number, ymin: number, xmax: number, ymax: number) => {
  const s = (2 * ORIGIN) / 2 ** z, n = 2 ** z
  const c = (v: number) => Math.max(0, Math.min(n - 1, v))
  return { x0: c(Math.floor((xmin + ORIGIN) / s)), x1: c(Math.floor((xmax + ORIGIN) / s)), y0: c(Math.floor((ORIGIN - ymax) / s)), y1: c(Math.floor((ORIGIN - ymin) / s)) }
}

/** Coordonnées saisies → mètres du plan (le WGS84 est tracé en Lambert-93) */
export const toPlanXY = (crs: string, x: number, y: number): [number, number] | null => (crs === 'wgs84' ? fromLonLat('lambert93', x, y) : [x, y])
/** Mètres du plan → coordonnées dans le repère du projet */
export const fromPlanXY = (crs: string, x: number, y: number): [number, number] | null => (crs === 'wgs84' ? toLonLat('lambert93', x, y) : [x, y])
