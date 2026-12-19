import type { Kind } from './lithologie'

/**
 * Dessin des textures du bloc réaliste (pixels). Module pur, sans THREE ni DOM : il tourne dans un Web Worker
 * (texWorker.ts) pour ne pas bloquer l'interface, et sur le fil principal si les Workers sont indisponibles.
 */

// ---------- bruit de valeur (rapide, sans dépendance) ----------
const NN = 256
const LAT = (() => { const a = new Float32Array(NN * NN); let s = 1234567; for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s / 4294967296 } return a })()
export const sm = (t: number) => t * t * (3 - 2 * t)
export const vn = (x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi), x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255
  const a = LAT[y0 * NN + x0], b = LAT[y0 * NN + x1], c = LAT[y1 * NN + x0], d = LAT[y1 * NN + x1]
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
export const fbm = (x: number, y: number, o = 3) => { let v = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { v += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5 } return v / n }
export const hash = (i: number, j: number, k = 0) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }


const PEB_CS = 15, PEB_N = 110 // cellules de cailloux précalculées (couvre jusqu'à ~1600 px)
const PEB = (() => { const a = new Float32Array(PEB_N * PEB_N * 4); for (let j = 0; j < PEB_N; j++) for (let i = 0; i < PEB_N; i++) { const q = (j * PEB_N + i) * 4, I = i - 1, J = j - 1; a[q] = (I + 0.5 + (hash(I, J, 1) - 0.5) * 0.55) * PEB_CS; a[q + 1] = (J + 0.5 + (hash(I, J, 2) - 0.5) * 0.55) * PEB_CS; a[q + 2] = PEB_CS * (0.26 + 0.22 * hash(I, J, 3)) * 1.05; a[q + 3] = hash(I, J, 4) } return a })()
const OUT = [1, 0.5, 0] // ombrage, hauteur (bump), part de gris neutre (cailloux)
/** Aspect d'un pixel de paroi selon la lithologie : écrit dans OUT */
function sample(kind: Kind, px: number, py: number) {
  if (kind === 'sable') { const n = vn(px * 0.9, py * 0.9), m = fbm(px * 0.05, py * 0.12, 2); OUT[0] = 0.84 + 0.3 * n + 0.14 * (m - 0.5) - (hash(px, py) > 0.988 ? 0.3 : 0); OUT[1] = n; OUT[2] = 0 }
  else if (kind === 'grave') {
    const cs = PEB_CS; let s = 0.82 + 0.18 * vn(px * 0.5, py * 0.5), h = 0.1, m = 0.1
    const ci = Math.floor(px / cs), cj = Math.floor(py / cs)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const i = ci + a, j = cj + b; if (i < -1 || j < -1 || i >= PEB_N - 1 || j >= PEB_N - 1) continue
      const q = ((j + 1) * PEB_N + (i + 1)) * 4, cx = PEB[q], cy = PEB[q + 1], r = PEB[q + 2]
      const d = Math.hypot((px - cx) * 0.9, (py - cy) * 1.15)
      if (d < r) { const dome = 1 - d / r, lit = 0.8 + 0.5 * ((cx - px) * 0.5 + (cy - py) * 0.5) / r * 0.4; s = (0.75 + 0.75 * PEB[q + 3]) * lit * (0.8 + 0.25 * dome); h = 0.5 + 0.5 * dome; m = 0.55 }
      else if (d < r + 1.6) s = Math.min(s, 0.42)
    }
    OUT[0] = s; OUT[1] = h; OUT[2] = m
  } else if (kind === 'remblai') {
    const n = fbm(px * 0.045, py * 0.06, 3), q = vn(px * 0.5, py * 0.5)
    let s = 0.78 + 0.45 * n + 0.15 * (q - 0.5), m = 0
    if (hash(Math.floor(px / 3), Math.floor(py / 3)) > 0.975) { s *= 1.35; m = 0.35 }
    if (n > 0.62) s *= 0.72
    OUT[0] = s; OUT[1] = 0.3 + 0.5 * n; OUT[2] = m
  } else if (kind === 'roche') {
    const w = fbm(px * 0.012, py * 0.02, 2) * 40, j = ((py + w) % 44) / 44, row = Math.floor((py + w) / 44), vj = ((px + hash(row, 7) * 90) % 96) / 96
    let s = 0.78 + 0.32 * fbm(px * 0.07, py * 0.05, 3), h = 0.35 + 0.5 * fbm(px * 0.1, py * 0.08, 3)
    if (j < 0.07) { s *= 0.5; h = 0.1 } else if (j > 0.93) s *= 1.12
    if (vj < 0.03) { s *= 0.6; h *= 0.5 }
    OUT[0] = s; OUT[1] = h; OUT[2] = 0.15
  } else { // sols fins : lits horizontaux très étirés, grain fin
    const n = fbm(px * 0.025, py * 0.2, 3), lam = Math.sin(py * 0.55 + fbm(px * 0.02, py * 0.05, 2) * 7) * 0.035
    OUT[0] = 0.9 + 0.24 * (n - 0.5) + lam + 0.05 * (vn(px * 1.2, py * 1.2) - 0.5); OUT[1] = 0.45 + 0.25 * n; OUT[2] = 0
  }
}

/** Couleur du champ du paramètre au point (x, y) de la couche id à l'altitude e ; null = pas de valeur */

/** Figuré d'une couche en niveaux de gris (encre 0 à 255), R pixels par millimètre de motif */
export interface FigMask { w: number; h: number; R: number; a: Uint8Array }
export interface TexLayer { rgb: [number, number, number]; kind: Kind; fig?: FigMask | null }
/** Encre du figuré au point (u, v) exprimé en millimètres de motif (répété) */
const ink = (f: FigMask, u: number, v: number) => { let i = Math.floor(u * f.R) % f.w, j = Math.floor(v * f.R) % f.h; if (i < 0) i += f.w; if (j < 0) j += f.h; return f.a[j * f.w + i] / 255 }
/** Aspect d'une couche à figuré : fond calme (léger grain) et motif gravé, plus sombre et en creux */
const figSample = (f: FigMask, x: number, y: number, u: number, v: number) => { const d = ink(f, u, v); OUT[0] = (0.95 + 0.07 * (vn(x * 0.35, y * 0.35) - 0.5)) * (1 - 0.72 * d); OUT[1] = 0.55 - 0.4 * d; OUT[2] = 0 }
export interface TexOut { rgba: Uint8ClampedArray; bump: Uint8ClampedArray }
/** Grille de couleurs du champ du paramètre, par blocs de 4×4 pixels et par couche (NaN = pas de valeur) : index ((k·nby + by)·nbx + bx)·3 */
export interface FieldGrid { fg: Float32Array; nbx: number; nby: number }
export const BLK = 4
const fieldAt = (f: FieldGrid | null, x: number, y: number, k: number): [number, number, number] | null => {
  if (!f) return null
  const i = ((k * f.nby + (y >> 2)) * f.nbx + (x >> 2)) * 3, r = f.fg[i]
  return r !== r ? null : [r, f.fg[i + 1], f.fg[i + 2]]
}
const NEUTRE = (rgb: [number, number, number]): [number, number, number] => [rgb[0] * 0.45 + 126, rgb[1] * 0.45 + 126, rgb[2] * 0.45 + 126]

/** `mm` : échelle des figurés — longueur de paroi par pixel (mm de motif), altitude de référence, exagération et taille d'un mm de motif (m) */
export interface WallIn { /** bande de lignes à dessiner [y0, y1) : la texture est partagée entre plusieurs Workers */ y0?: number; y1?: number; W: number; H: number; K: number; cols: Float32Array /* W × (K+1) altitudes d'interfaces */; layers: TexLayer[]; hidden: boolean[]; turf: boolean; field: FieldGrid | null; mm?: { du: number; e0: number; ve: number; m: number } }

/** Texture d'une paroi : une colonne de pixels par abscisse, avec les altitudes des interfaces propres à cette colonne */
export function paintWallPx(o: WallIn): TexOut {
  const { W, H, K, cols, layers } = o, ya = o.y0 ?? 0, yb = o.y1 ?? H, rgba = new Uint8ClampedArray(W * (yb - ya) * 4), bump = new Uint8ClampedArray(W * (yb - ya) * 4), K1 = K + 1
  for (let x = 0; x < W; x++) {
    const b0 = x * K1, top = cols[b0], span = top - cols[b0 + K] || 1; let k = 0
    for (let y = ya; y < yb; y++) {
      const v = (y + 0.5) / H, e = top - v * span
      while (k < K - 1 && e < cols[b0 + k + 1]) k++
      const i = ((y - ya) * W + x) * 4
      bump[i + 3] = 255
      if (o.hidden[k]) continue // couche masquée : paroi transparente (alpha 0)
      const L = layers[k], dTop = ((cols[b0 + k] - e) / span) * H
      if (L.fig && o.mm) figSample(L.fig, x, y, x * o.mm.du, ((o.mm.e0 - e) * o.mm.ve) / o.mm.m); else sample(L.kind, x, y)
      let s = OUT[0], h = OUT[1]; const m = OUT[2]
      s *= 1.18 - 0.2 * v // les profondeurs sont un peu plus sombres
      if (dTop < 1.5 && k > 0) s *= 0.5; else s *= 1 - 0.2 * Math.exp(-dTop / 8) // contact : trait sombre puis ombre portée de la couche supérieure
      let r = L.rgb[0] * (1 - m) + 150 * m, g = L.rgb[1] * (1 - m) + 148 * m, b = L.rgb[2] * (1 - m) + 142 * m
      if (o.field) { const q = fieldAt(o.field, x, y, k) ?? NEUTRE(L.rgb); r = q[0]; g = q[1]; b = q[2]; s = 1 + (s - 0.9) * 0.5 } // le grain reste, mais la couleur est celle de la valeur
      if (o.turf && !o.field && y < 11 && !o.hidden[0]) { if (y < 5) { r = 78; g = 128; b = 46; h = 0.7 } else { r = 70; g = 52; b = 34; s = 0.9 } } // tranche de gazon et de terre végétale
      rgba[i] = r * s; rgba[i + 1] = g * s; rgba[i + 2] = b * s; rgba[i + 3] = 255
      const hv = Math.max(0, Math.min(1, h)) * 255; bump[i] = bump[i + 1] = bump[i + 2] = hv
    }
  }
  return { rgba, bump }
}

export interface TopIn { y0?: number; y1?: number; S: number; nx: number; ny: number; kv: Int8Array; layers: TexLayer[]; grass: boolean; field: FieldGrid | null; mm?: { du: number; dv: number } }

/** Texture du dessus : herbe et plages de terre nue (si la 1re couche est visible), sinon sol de la couche visible ; ou couleur du champ */
export function paintTopPx(o: TopIn): TexOut {
  const { S, nx, ny, kv, layers } = o, ya = o.y0 ?? 0, yb = o.y1 ?? S, rgba = new Uint8ClampedArray(S * (yb - ya) * 4), bump = new Uint8ClampedArray(S * (yb - ya) * 4)
  for (let y = ya; y < yb; y++) for (let x = 0; x < S; x++) {
    const i = ((y - ya) * S + x) * 4, ni = Math.min(nx, Math.round((x / (S - 1)) * nx)), nj = Math.min(ny, Math.round((y / (S - 1)) * ny)), k = kv[nj * (nx + 1) + ni]
    bump[i + 3] = 255
    if (k < 0) continue
    const L = layers[k]; let r: number, gg: number, b: number, h: number
    if (o.field) {
      if (L.fig && o.mm) figSample(L.fig, x, y, x * o.mm.du, y * o.mm.dv); else sample(L.kind, x * 0.5, y * 0.5); const q = fieldAt(o.field, x, y, k) ?? NEUTRE(L.rgb), s = 1 + (OUT[0] - 0.9) * 0.5
      r = q[0] * s; gg = q[1] * s; b = q[2] * s; h = OUT[1]
    } else if (o.grass && k === 0) {
      const big = fbm(x * 0.006, y * 0.006, 3), mid = fbm(x * 0.03, y * 0.03, 3), fine = vn(x * 0.8, y * 0.8), bare = fbm(x * 0.012 + 40, y * 0.012, 3)
      const t = Math.max(0, Math.min(1, 0.35 + big * 0.8 + (mid - 0.5) * 0.5))
      r = 52 + 62 * t; gg = 100 + 74 * t; b = 30 + 24 * t
      const kk = 0.78 + 0.5 * fine; r *= kk; gg *= kk; b *= kk
      if (bare > 0.64) { const u = Math.min(1, (bare - 0.64) * 7); r = r * (1 - u) + 150 * u * (0.85 + 0.3 * mid); gg = gg * (1 - u) + 120 * u * (0.85 + 0.3 * mid); b = b * (1 - u) + 78 * u * (0.85 + 0.3 * mid) }
      h = fine * (1 - 0.4 * Math.max(0, bare - 0.64) * 4) + 0.2 * mid
    } else {
      if (L.fig && o.mm) figSample(L.fig, x, y, x * o.mm.du, y * o.mm.dv)
      else if (L.kind === 'fin') { const n = fbm(x * 0.02, y * 0.02, 3); OUT[0] = 0.92 + 0.16 * (n - 0.5) + 0.05 * (vn(x * 0.9, y * 0.9) - 0.5); OUT[1] = 0.45 + 0.25 * n; OUT[2] = 0 } // sol fin vu de dessus : grain régulier, sans lits étirés
      else sample(L.kind, x * 0.5, y * 0.5); const m = OUT[2]
      r = (L.rgb[0] * (1 - m) + 150 * m) * OUT[0]; gg = (L.rgb[1] * (1 - m) + 148 * m) * OUT[0]; b = (L.rgb[2] * (1 - m) + 142 * m) * OUT[0]; h = OUT[1]
    }
    rgba[i] = r; rgba[i + 1] = gg; rgba[i + 2] = b; rgba[i + 3] = 255
    const hv = Math.max(0, Math.min(1, h)) * 255; bump[i] = bump[i + 1] = bump[i + 2] = hv
  }
  return { rgba, bump }
}
