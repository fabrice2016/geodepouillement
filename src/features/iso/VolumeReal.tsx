import * as React from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { buildVolumes, fieldSampler, type VolGrid } from './volume'
import { colorOf, pointsOf, type ParamOpt, type Pt } from './field'
import { Legend } from './shared'
import { kindOf, type Kind } from './lithologie'
import type { SceneApi } from './Scene3D'
import type { IsoCfg } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

/**
 * Bloc-diagramme « réaliste » : les interfaces entre couches viennent du modèle de volume (interpolation entre sondages),
 * mais le bloc est habillé : strates texturées selon la lithologie (sable, argile, grave, remblai, roche), terrain en surface,
 * parois à bords légèrement irréguliers, base en roche déchiquetée, éclairage et ombres douces sur un sol de studio.
 * Tout est procédural (aucune image à charger) ; la géologie reste celle du dépouillement.
 */

// ---------- bruit de valeur (rapide, sans dépendance) ----------
const NN = 256
const LAT = (() => { const a = new Float32Array(NN * NN); let s = 1234567; for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s / 4294967296 } return a })()
const sm = (t: number) => t * t * (3 - 2 * t)
const vn = (x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi), x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255
  const a = LAT[y0 * NN + x0], b = LAT[y0 * NN + x1], c = LAT[y1 * NN + x0], d = LAT[y1 * NN + x1]
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
const fbm = (x: number, y: number, o = 3) => { let v = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { v += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5 } return v / n }
const hash = (i: number, j: number, k = 0) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }

const rgbOf = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r * 255, c.g * 255, c.b * 255] }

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
type FieldFn = (id: string, x: number, y: number, e: number) => [number, number, number] | null
interface LayerSpec { rgb: [number, number, number]; kind: Kind; name: string }
const TEXW = 768, TEXH = 384

function canvasPair(W: number, H: number) {
  const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = b.width = W; a.height = b.height = H
  const ga = a.getContext('2d')!, gb = b.getContext('2d')!
  return { a, b, ga, gb, ia: ga.createImageData(W, H), ib: gb.createImageData(W, H) }
}
function toTex(c: ReturnType<typeof canvasPair>) {
  c.ga.putImageData(c.ia, 0, 0); c.gb.putImageData(c.ib, 0, 0)
  const map = new THREE.CanvasTexture(c.a), bump = new THREE.CanvasTexture(c.b)
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; bump.anisotropy = 8
  return { map, bump }
}

/** Texture d'une paroi : une colonne de pixels par abscisse, avec les altitudes des interfaces propres à cette colonne */
function paintWall(cols: Float32Array[], xy: [number, number][], K: number, layers: LayerSpec[], o: { turf: boolean; hidden: boolean[]; ids: string[]; field: FieldFn | null }) {
  const W = cols.length, H = TEXH, c = canvasPair(W, H), cache = new Map<number, [number, number, number] | null>(), B = 4
  const fieldAt = (x: number, y: number, k: number) => { // couleur du champ, calculée par blocs de 4×4 pixels (sinon trop lent)
    const bx = x >> 2, by = y >> 2, key = (bx * 512 + by) * 32 + k
    if (!cache.has(key)) { const xc = Math.min(W - 1, bx * B + 2), E = cols[xc], sp = E[0] - E[K] || 1, e = E[0] - ((by * B + 2.5) / H) * sp; cache.set(key, o.field!(o.ids[k], xy[xc][0], xy[xc][1], e)) }
    return cache.get(key)!
  }
  for (let x = 0; x < W; x++) {
    const E = cols[x], span = E[0] - E[K] || 1; let k = 0
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / H, e = E[0] - v * span
      while (k < K - 1 && e < E[k + 1]) k++
      const i = (y * W + x) * 4
      if (o.hidden[k]) { c.ia.data[i + 3] = 0; c.ib.data[i] = c.ib.data[i + 1] = c.ib.data[i + 2] = 0; c.ib.data[i + 3] = 255; continue } // couche masquée : paroi transparente
      const L = layers[k], dTop = ((E[k] - e) / span) * H
      sample(L.kind, x, y)
      let s = OUT[0], h = OUT[1]; const m = OUT[2]
      s *= 1.18 - 0.2 * v // les profondeurs sont un peu plus sombres
      if (dTop < 1.5 && k > 0) s *= 0.5; else s *= 1 - 0.2 * Math.exp(-dTop / 8) // contact : trait sombre puis ombre portée de la couche supérieure
      let r = L.rgb[0] * (1 - m) + 150 * m, g = L.rgb[1] * (1 - m) + 148 * m, b = L.rgb[2] * (1 - m) + 142 * m
      if (o.field) { const f = fieldAt(x, y, k), base = L.rgb; const q = f ?? [base[0] * 0.45 + 126, base[1] * 0.45 + 126, base[2] * 0.45 + 126]; r = q[0]; g = q[1]; b = q[2]; s = 1 + (s - 0.9) * 0.5 } // le grain reste, mais la couleur est celle de la valeur
      if (o.turf && !o.field && y < 11 && !o.hidden[0]) { if (y < 5) { r = 78; g = 128; b = 46; h = 0.7 } else { r = 70; g = 52; b = 34; s = 0.9 } } // tranche de gazon et de terre végétale
      c.ia.data[i] = r * s; c.ia.data[i + 1] = g * s; c.ia.data[i + 2] = b * s; c.ia.data[i + 3] = 255
      const hv = Math.max(0, Math.min(1, h)) * 255; c.ib.data[i] = c.ib.data[i + 1] = c.ib.data[i + 2] = hv; c.ib.data[i + 3] = 255
    }
  }
  return toTex(c)
}

/** Texture du dessus : herbe et plages de terre nue (si la 1re couche est visible), sinon sol de la couche visible ; ou couleur du champ */
function paintTop(o: { grass: boolean; layers: LayerSpec[]; ids: string[]; g: VolGrid; kv: Int8Array; topN: Float32Array; field: FieldFn | null }) {
  const S = 768, c = canvasPair(S, S), { g, kv, layers } = o, cache = new Map<number, [number, number, number] | null>()
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, ni = Math.min(g.nx, Math.round((x / (S - 1)) * g.nx)), nj = Math.min(g.ny, Math.round((y / (S - 1)) * g.ny)), n = nj * (g.nx + 1) + ni, k = kv[n]
    if (k < 0) { c.ia.data[i + 3] = 0; c.ib.data[i + 3] = 255; continue }
    const L = layers[k]; let r: number, gg: number, b: number, h: number
    let f: [number, number, number] | null = null
    if (o.field) { const key = ((x >> 2) * 512 + (y >> 2)) * 32 + k; if (!cache.has(key)) cache.set(key, o.field(o.ids[k], g.x0 + ((x >> 2) * 4 + 2) / (S - 1) * g.nx * g.step, g.y0 + ((y >> 2) * 4 + 2) / (S - 1) * g.ny * g.step, o.topN[n])); f = cache.get(key)! }
    if (o.field) {
      sample(L.kind, x * 0.5, y * 0.5); const q = f ?? [L.rgb[0] * 0.45 + 126, L.rgb[1] * 0.45 + 126, L.rgb[2] * 0.45 + 126], s = 1 + (OUT[0] - 0.9) * 0.5
      r = q[0] * s; gg = q[1] * s; b = q[2] * s; h = OUT[1]
    } else if (o.grass && k === 0) {
      const big = fbm(x * 0.006, y * 0.006, 3), mid = fbm(x * 0.03, y * 0.03, 3), fine = vn(x * 0.8, y * 0.8), bare = fbm(x * 0.012 + 40, y * 0.012, 3)
      const t = Math.max(0, Math.min(1, 0.35 + big * 0.8 + (mid - 0.5) * 0.5))
      r = 52 + 62 * t; gg = 100 + 74 * t; b = 30 + 24 * t
      const kk = 0.78 + 0.5 * fine; r *= kk; gg *= kk; b *= kk
      if (bare > 0.64) { const u = Math.min(1, (bare - 0.64) * 7); r = r * (1 - u) + 150 * u * (0.85 + 0.3 * mid); gg = gg * (1 - u) + 120 * u * (0.85 + 0.3 * mid); b = b * (1 - u) + 78 * u * (0.85 + 0.3 * mid) }
      h = fine * (1 - 0.4 * Math.max(0, bare - 0.64) * 4) + 0.2 * mid
    } else {
      sample(L.kind, x * 0.5, y * 0.5); const m = OUT[2]
      r = (L.rgb[0] * (1 - m) + 150 * m) * OUT[0]; gg = (L.rgb[1] * (1 - m) + 148 * m) * OUT[0]; b = (L.rgb[2] * (1 - m) + 142 * m) * OUT[0]; h = OUT[1]
    }
    c.ia.data[i] = r; c.ia.data[i + 1] = gg; c.ia.data[i + 2] = b; c.ia.data[i + 3] = 255
    const hv = Math.max(0, Math.min(1, h)) * 255; c.ib.data[i] = c.ib.data[i + 1] = c.ib.data[i + 2] = hv; c.ib.data[i + 3] = 255
  }
  return toTex(c)
}

// ---------- bloc ----------
const idxAt = (g: VolGrid, i: number, j: number) => j * (g.nx + 1) + i
function topElev(g: VolGrid, T: Float32Array, X: number, Y: number) { // altitude du toit visible (bilinéaire)
  const fx = Math.max(0, Math.min(g.nx - 1e-6, (X - g.x0) / g.step)), fy = Math.max(0, Math.min(g.ny - 1e-6, (Y - g.y0) / g.step)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j
  return T[idxAt(g, i, j)] * (1 - u) * (1 - v) + T[idxAt(g, i + 1, j)] * u * (1 - v) + T[idxAt(g, i, j + 1)] * (1 - u) * v + T[idxAt(g, i + 1, j + 1)] * u * v
}

type Tex = { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }
interface Job { mesh: THREE.Mesh; key: string; make: () => Tex }
interface Built { jobs: Job[]; group: THREE.Group; size: number; height: number; yFloor: number; yTop: number; labels: { name: string; v: THREE.Vector3 }[]; dispose: () => void }

function buildBlock(g: VolGrid, project: Project, pos: { s: Sondage; x: number; y: number }[], o: { ve: number; grass: boolean; water: boolean; ngf: boolean; hidden: Set<string>; field: FieldFn | null }): Built {
  const K = g.order.length, W_ = g.nx * g.step, D_ = g.ny * g.step, size = Math.max(W_, D_), x0 = g.x0, y0 = g.y0, cx = x0 + W_ / 2, cy = y0 + D_ / 2
  // altitudes de référence
  let eMax = -1e9, eMin = 1e9; for (let n = 0; n < g.S[0].length; n++) { eMax = Math.max(eMax, g.S[0][n]); eMin = Math.min(eMin, g.S[K][n]) }
  const span = Math.max(1, eMax - eMin), zbase = eMin - 0.05 * span, jag = (X: number, Y: number) => zbase - span * (0.05 * fbm(X * 7 / size, Y * 7 / size, 3) + 0.015 * fbm(X * 25 / size, Y * 25 / size, 2))
  const V = (X: number, Y: number, e: number) => new THREE.Vector3(X - cx, (e - eMax) * o.ve, -(Y - cy))
  const layers: LayerSpec[] = g.order.map((id) => { const L = project.layers.find((l) => l.id === id); return { rgb: rgbOf(L?.color ?? '#b8a98a'), kind: kindOf(L?.name ?? ''), name: L?.name ?? '' } })
  const kLast = layers[K - 1]?.kind, hid = g.order.map((id) => o.hidden.has(id))
  // toit visible : première couche visible présente en chaque noeud (le bloc « descend » sous les couches masquées)
  const NN_ = (g.nx + 1) * (g.ny + 1), kv = new Int8Array(NN_), topN = new Float32Array(NN_)
  for (let n = 0; n < NN_; n++) { kv[n] = -1; for (let k = 0; k < K; k++) if (!hid[k] && g.S[k][n] - g.S[k + 1][n] > 0.02) { kv[n] = k; break } topN[n] = kv[n] >= 0 ? g.S[kv[n]][n] : g.S[K][n] }
  const allHidden = kv.every((q) => q < 0)
  const jobs: Job[] = [], group = new THREE.Group(), disposables: { dispose: () => void }[] = []
  const track = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x }

  // quatre parois : noeuds de la grille le long de l'arête, direction vers l'extérieur
  const edges: { n: [number, number][]; out: [number, number] }[] = [
    { n: Array.from({ length: g.nx + 1 }, (_, i) => [i, 0] as [number, number]), out: [0, -1] },
    { n: Array.from({ length: g.ny + 1 }, (_, j) => [g.nx, j] as [number, number]), out: [1, 0] },
    { n: Array.from({ length: g.nx + 1 }, (_, i) => [g.nx - i, g.ny] as [number, number]), out: [0, 1] },
    { n: Array.from({ length: g.ny + 1 }, (_, j) => [0, g.ny - j] as [number, number]), out: [-1, 0] },
  ]
  const wallFns = (e: typeof edges[number]) => {
    const m = e.n.length - 1, len = m * g.step
    const at = (t: number) => { const f = Math.max(0, Math.min(m - 1e-9, t * m)), a = Math.floor(f), u = f - a, [i0, j0] = e.n[a], [i1, j1] = e.n[a + 1]; return { a: idxAt(g, i0, j0), b: idxAt(g, i1, j1), u, X: x0 + (i0 + (i1 - i0) * u) * g.step, Y: y0 + (j0 + (j1 - j0) * u) * g.step } }
    const elev = (t: number) => { const p = at(t), E = new Float32Array(K + 1); for (let k = 0; k < K; k++) E[k] = g.S[k][p.a] * (1 - p.u) + g.S[k][p.b] * p.u; E[K] = jag(p.X, p.Y); for (let k = K - 1; k >= 1; k--) E[k] = Math.max(E[k], E[K] + (K - k) * 1e-4 * span); for (let k = 1; k < K; k++) E[k] = Math.min(E[k], E[k - 1]); return E }
    return { at, elev, len }
  }
  const RR = 110
  edges.forEach((e, wi) => {
    const { at, elev, len } = wallFns(e), Mc = Math.min(420, (e.n.length - 1) * 5)
    const make = () => { const cols: Float32Array[] = [], xy: [number, number][] = []; for (let c = 0; c < TEXW; c++) { const t = c / (TEXW - 1), p = at(t); cols.push(elev(t)); xy.push([p.X, p.Y]) } return paintWall(cols, xy, K, layers, { turf: o.grass, hidden: hid, ids: g.order, field: o.field }) }
    const pos3 = new Float32Array((Mc + 1) * (RR + 1) * 3), uv = new Float32Array((Mc + 1) * (RR + 1) * 2), idx: number[] = []
    for (let c = 0; c <= Mc; c++) {
      const t = c / Mc, E = elev(t), p = at(t), wnd = sm(Math.min(1, t / 0.035)) * sm(Math.min(1, (1 - t) / 0.035)), sp = E[0] - E[K]
      for (let r = 0; r <= RR; r++) {
        const v = r / RR, ev = E[0] - v * sp
        const deep = ev < E[K - 1] ? 1 + (kLast === 'roche' ? 6 : 2.2) * Math.min(1, (E[K - 1] - ev) / (0.25 * span)) : 1
        const d = (fbm(t * len * 14 / size + wi * 9, (ev - eMax) * 8 / span, 3) - 0.5) * 2 * 0.004 * size * deep * wnd
        const q = V(p.X + e.out[0] * d, p.Y + e.out[1] * d, ev), n = (r * (Mc + 1) + c) * 3
        pos3[n] = q.x; pos3[n + 1] = q.y; pos3[n + 2] = q.z
        uv[(r * (Mc + 1) + c) * 2] = t; uv[(r * (Mc + 1) + c) * 2 + 1] = 1 - v
        if (c < Mc && r < RR) { const a = r * (Mc + 1) + c, b = a + 1, cc = a + Mc + 1, dd = cc + 1; idx.push(a, cc, b, b, cc, dd) }
      }
    }
    const geo = track(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(pos3, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
    const mat = track(new THREE.MeshStandardMaterial({ color: 0xd9d2c3, bumpScale: 2.2, roughness: 0.96, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 }))
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); jobs.push({ mesh, key: 'w' + wi, make })
  })

  // dessus : relief doux, estompé près des bords pour rester collé aux parois
  const RT = Math.min(220, Math.max(g.nx, g.ny) * 3), nxT = Math.round(RT * W_ / size), nyT = Math.round(RT * D_ / size)
  const tp = new Float32Array((nxT + 1) * (nyT + 1) * 3), tu = new Float32Array((nxT + 1) * (nyT + 1) * 2), ti: number[] = []
  for (let j = 0; j <= nyT; j++) for (let i = 0; i <= nxT; i++) {
    const X = x0 + (i / nxT) * W_, Y = y0 + (j / nyT) * D_, bx = Math.min(i, nxT - i) / nxT, by = Math.min(j, nyT - j) / nyT, wnd = sm(Math.min(1, Math.min(bx, by) / 0.03))
    const relief = ((fbm(X * 9 / size, Y * 9 / size, 4) - 0.5) * 0.9 + (vn(X * 60 / size, Y * 60 / size) - 0.5) * 0.12) * span * 0.035 * wnd
    const q = V(X, Y, topElev(g, topN, X, Y) + relief), n = (j * (nxT + 1) + i) * 3
    tp[n] = q.x; tp[n + 1] = q.y; tp[n + 2] = q.z; tu[(j * (nxT + 1) + i) * 2] = i / nxT; tu[(j * (nxT + 1) + i) * 2 + 1] = j / nyT
    if (i < nxT && j < nyT) { const a = j * (nxT + 1) + i, b = a + 1, c = a + nxT + 1, d = c + 1; ti.push(a, c, b, b, c, d) }
  }
  const tg = track(new THREE.BufferGeometry()); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(tu, 2)); tg.setIndex(ti); tg.computeVertexNormals()
  const tm = track(new THREE.MeshStandardMaterial({ color: 0xcfd6c0, bumpScale: 3, roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 }))
  const top = new THREE.Mesh(tg, tm); top.castShadow = true; top.receiveShadow = true; if (!allHidden) { group.add(top); jobs.unshift({ mesh: top, key: 't', make: () => paintTop({ grass: o.grass, layers, ids: g.order, g, kv, topN, field: o.field }) }) } // le dessus d'abord : c'est le plus visible

  // fond du bloc (jamais vu d'en dessous, mais ferme le volume)
  const bg = track(new THREE.PlaneGeometry(W_, D_)); bg.rotateX(Math.PI / 2)
  const bot = new THREE.Mesh(bg, track(new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 1 }))); bot.position.set(0, (zbase - 0.03 * span - eMax) * o.ve, 0); group.add(bot)

  // nappe : plan translucide à l'altitude moyenne
  if (o.water) {
    const hs = pos.filter((p) => ok(p.s.nappe)).map((p) => (o.ngf && ok(p.s.zt) ? (p.s.zt as number) : 0) - (p.s.nappe as number))
    if (hs.length) { const h = hs.reduce((a, b) => a + b, 0) / hs.length, wg = track(new THREE.PlaneGeometry(W_ * 1.002, D_ * 1.002)); wg.rotateX(-Math.PI / 2); const wm = new THREE.Mesh(wg, track(new THREE.MeshStandardMaterial({ color: 0x3b82c4, transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0.1, depthWrite: false }))); wm.position.set(0, (h - eMax) * o.ve, 0); group.add(wm) }
  }

  // sondages : tubes blancs dépassant du sol
  const labels: { name: string; v: THREE.Vector3 }[] = []
  const hp = size * 0.05
  pos.forEach((p) => {
    const e0 = topElev(g, topN, p.x, p.y), base = V(p.x, p.y, e0), pz = ok(p.s.nappe) && (p.s.equip?.tubes.length ?? 0) > 0
    const cg = track(new THREE.CylinderGeometry(size * 0.0045, size * 0.0045, hp, 14)), cm = track(new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.5 }))
    const m = new THREE.Mesh(cg, cm); m.position.set(base.x, base.y + hp / 2 - size * 0.003, base.z); m.castShadow = true; group.add(m)
    const kg = track(new THREE.CylinderGeometry(size * 0.0055, size * 0.0055, size * 0.007, 14)), km = track(new THREE.MeshStandardMaterial({ color: pz ? 0x2563eb : 0x6b7280, roughness: 0.6 }))
    const cap = new THREE.Mesh(kg, km); cap.position.set(base.x, base.y + hp - size * 0.001, base.z); cap.castShadow = true; group.add(cap)
    labels.push({ name: p.s.name, v: new THREE.Vector3(base.x, base.y + hp + size * 0.012, base.z) })
  })
  const yFloor = (zbase - 0.03 * span - eMax) * o.ve - size * 0.002
  return { jobs, group, size, height: (eMax - zbase) * o.ve, yFloor, yTop: 0, labels, dispose: () => disposables.forEach((d) => d.dispose()) }
}

// identifiants stables d'objets (clé du cache de textures)
const ids = new WeakMap<object, number>(); let idn = 0
const idOf = (o: object | null) => (o ? ids.get(o) ?? (ids.set(o, ++idn), idn) : 0)

export default function VolumeReal({ project, list, opt, cfg, api }: { project: Project; list: Sondage[]; opt?: ParamOpt; cfg: IsoCfg; api: React.MutableRefObject<SceneApi | null> }) {
  const mount = React.useRef<HTMLDivElement>(null), labelBox = React.useRef<HTMLDivElement>(null)
  const st = React.useRef<{ renderer?: THREE.WebGLRenderer; scene?: THREE.Scene; cam?: THREE.PerspectiveCamera; ctl?: OrbitControls; sun?: THREE.DirectionalLight; floor?: THREE.Mesh; built?: Built; render?: () => void; placed?: boolean; els?: HTMLElement[]; lastView?: 'iso' | 'front' | 'side' | 'top'; touched?: boolean }>({})
  const pos = React.useMemo(() => list.map((s) => ({ s, ...posOf(project, s) })), [project, list])
  const vol = React.useMemo(() => buildVolumes({ project, list, xy: pos, ngf: cfg.ngf, res: 64 }), [project.sondages, project.layers, list, pos, cfg.ngf]) // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = React.useState(true)
  const texCache = React.useRef<{ key: string; m: Map<string, Tex> }>({ key: '', m: new Map() })
  // champ du paramètre : même échantillonneur et même palette que la 3D WebGL existante
  const log = !!opt?.param.log, bands = cfg.fmode === 'bands', nl = Math.max(3, cfg.nlev)
  const filt = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const range = React.useMemo(() => { if (!opt || cfg.vcol !== 'param') return null; const v = list.flatMap((s) => pointsOf(project, s, opt, 0.5, filt)).map((p: Pt) => p.v); return v.length ? { lo: Math.min(...v), hi: Math.max(...v) } : null }, [project, list, opt, filt, cfg.vcol])
  const field = React.useMemo<FieldFn | null>(() => {
    if (!vol || !opt || cfg.vcol !== 'param' || !range) return null
    const byLayer = cfg.vfield === 'layer', allPts = list.map((s) => pointsOf(project, s, opt, 0.5))
    const prof = list.map((s, i) => {
      const z0 = cfg.ngf && ok(s.zt) ? (s.zt as number) : 0, m = new Map<string, { e: number; v: number }[]>(), st = [...s.strata].sort((a, b) => a.top - b.top)
      allPts[i].forEach((p) => { const t = byLayer ? st.find((q) => p.z >= q.top && p.z <= q.base) : null; if (byLayer && !t) return; const k = t ? t.layerId : '*'; const arr = m.get(k) ?? []; arr.push({ e: z0 - p.z, v: p.v }); m.set(k, arr) })
      m.forEach((arr) => arr.sort((a, b) => b.e - a.e)); return m
    })
    const f = fieldSampler(pos.map((p) => [p.x, p.y]), prof, byLayer ? Math.max(0.5, cfg.fdist) : Infinity, log)
    return (id, x, y, e) => { const v = f(byLayer ? id : '*', x, y, e); return v === null ? null : colorOf(v, range.lo, range.hi, log, bands, nl) }
  }, [vol, opt, cfg.vcol, cfg.vfield, cfg.ngf, cfg.fdist, list, project, pos, log, range, bands, nl, cfg.pal, cfg.palRev])
  const hiddenKey = cfg.volHide.join('|')

  // scène, caméra, lumières, sol : créés une fois
  React.useEffect(() => {
    const el = mount.current!, w = el.clientWidth, h = el.clientHeight
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(w, h)
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15
    el.appendChild(renderer.domElement)
    const BG = new THREE.Color('#e9edf2'), scene = new THREE.Scene(); scene.background = BG
    const cam = new THREE.PerspectiveCamera(32, w / h, 0.1, 5000)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d0da, 1.7))
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5
    scene.add(sun, sun.target)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({ color: 0xeceff3, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)
    const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = false; ctl.maxPolarAngle = Math.PI / 2 - 0.02
    const render = () => {
      renderer.render(scene, cam)
      const box = labelBox.current, S = st.current
      if (box && S.built && S.els) { const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight; S.built.labels.forEach((l, i) => { const e = S.els![i]; if (!e) return; const p = l.v.clone().project(cam); const vis = p.z < 1; e.style.display = vis ? '' : 'none'; e.style.transform = `translate(${((p.x + 1) / 2) * W}px,${((1 - p.y) / 2) * H}px) translate(-50%,-100%)` }) }
    }
    ctl.addEventListener('change', render); ctl.addEventListener('start', () => { st.current.touched = true })
    const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); if (!st.current.touched && st.current.lastView && api.current) api.current.view(st.current.lastView); else render() }); ro.observe(el)
    st.current = { renderer, scene, cam, ctl, sun, floor, render }
    api.current = {
      view: (k) => {
        const S = st.current, b = S.built; if (!S.cam || !S.ctl || !b) return
        S.lastView = k
        const cam = S.cam, h = b.size / 2, y0 = b.yTop - b.height, y1 = b.yTop + b.size * 0.12 // sous la base, au-dessus des tubes et de leurs noms
        const pts: THREE.Vector3[] = []; for (const x of [-h, h]) for (const y of [y0, y1]) for (const z of [-h, h]) pts.push(new THREE.Vector3(x, y, z))
        const dir = new THREE.Vector3(...({ iso: [0.78, 0.62, 1.0], front: [0, 0.2, 1], side: [-1, 0.2, 0], top: [0, 1, 0.001] } as const)[k]).normalize()
        const ext = (tgt: THREE.Vector3, d: number) => { cam.position.copy(tgt).addScaledVector(dir, d); cam.lookAt(tgt); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let x0 = 9, x1 = -9, ya = 9, yb = -9; pts.forEach((p) => { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); ya = Math.min(ya, q.y); yb = Math.max(yb, q.y) }); return { x0, x1, ya, yb } }
        const tgt = new THREE.Vector3(0, (y0 + y1) / 2, 0)
        for (let pass = 0; pass < 2; pass++) { // distance qui remplit 92 % de la vue, puis recentrage du point visé
          let lo = b.size * 0.4, hi = b.size * 14
          for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2, e = ext(tgt, mid); if (Math.max(Math.abs(e.x0), Math.abs(e.x1), Math.abs(e.ya), Math.abs(e.yb)) > 0.92) lo = mid; else hi = mid }
          const d = hi, e = ext(tgt, d), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), th = Math.tan((cam.fov * Math.PI) / 360) * d
          tgt.addScaledVector(right, ((e.x0 + e.x1) / 2) * th * cam.aspect).addScaledVector(up, ((e.ya + e.yb) / 2) * th)
          if (pass === 1) ext(tgt, d)
        }
        S.ctl.target.copy(tgt); S.ctl.update(); S.render?.()
      },
      png: () => { st.current.render?.(); return st.current.renderer?.domElement.toDataURL('image/png') ?? null },
    }
    return () => { texCache.current.m.forEach((t) => { t.map.dispose(); t.bump.dispose() }); texCache.current.m = new Map(); ro.disconnect(); ctl.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); st.current = {}; api.current = null }
  }, [])

  // bloc : reconstruit quand les données ou les réglages changent
  React.useEffect(() => {
    const S = st.current
    if (!S.scene || !vol) return
    setBusy(true); let dead = false
    const id = window.setTimeout(() => { // laisse l'écran se peindre avant le calcul des textures
      S.built?.dispose(); if (S.built) S.scene!.remove(S.built.group)
      const b = buildBlock(vol.grid, project, pos, { ve: cfg.ve, grass: cfg.vgrass, water: cfg.wSurf, ngf: cfg.ngf, hidden: new Set(cfg.volHide), field })
      S.scene!.add(b.group); S.built = b
      // sol et lumière à la taille du bloc
      S.floor!.scale.setScalar(b.size * 7); S.floor!.position.y = b.yFloor
      S.scene!.fog = new THREE.Fog('#e9edf2', b.size * 5, b.size * 8)
      const f = b.size * 1.5; S.sun!.position.set(-b.size * 1.0, b.size * 2.0, b.size * 1.1); const cm = S.sun!.shadow.camera; cm.left = -f; cm.right = f; cm.top = f; cm.bottom = -f; cm.near = 0.1; cm.far = b.size * 8; cm.updateProjectionMatrix()
      S.cam!.far = b.size * 40; S.cam!.updateProjectionMatrix()
      // étiquettes
      const box = labelBox.current; if (box) { box.innerHTML = ''; S.els = []; if (cfg.names) b.labels.forEach((l) => { const d = document.createElement('div'); d.textContent = l.name; d.style.cssText = 'position:absolute;left:0;top:0;font:600 11px Inter,system-ui,sans-serif;color:#111827;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff;white-space:nowrap'; box.appendChild(d); S.els!.push(d) }) }
      if (!S.placed) { S.placed = true; api.current?.view('iso') } else S.render?.()
      // textures : réutilisées tant que les données, les couches visibles, le champ et le terrain ne changent pas ; sinon dessinées pièce par pièce
      const key = `${idOf(vol)}|${idOf(field)}|${hiddenKey}|${cfg.vgrass}|${cfg.ngf}`, C = texCache.current
      C.key = key
      void (async () => {
        for (const j of b.jobs) {
          if (dead) return
          const ck = key + '#' + j.key; let t = C.m.get(ck)
          if (t) { C.m.delete(ck); C.m.set(ck, t) } // plus récent
          else {
            await new Promise((r) => setTimeout(r, 16)); if (dead) return; t = j.make(); C.m.set(ck, t)
            while (C.m.size > 24) { const o = C.m.keys().next().value as string, v = C.m.get(o)!; if (v === t) break; v.map.dispose(); v.bump.dispose(); C.m.delete(o) } // on garde les 24 textures les plus récentes (≈ 4 combinaisons de couches)
          }
          const mat = j.mesh.material as THREE.MeshStandardMaterial; mat.map = t.map; mat.bumpMap = t.bump; mat.color.set(0xffffff); mat.needsUpdate = true; S.render?.()
        }
        if (!dead) setBusy(false)
      })()
    }, 30)
    return () => { dead = true; window.clearTimeout(id) }
  }, [vol, project.layers, cfg.ve, cfg.vgrass, cfg.wSurf, cfg.names, cfg.ngf, pos, field, hiddenKey]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-[calc(100%-1.75rem)] min-h-[460px] w-full overflow-hidden rounded-xl border bg-[#e9edf2]">
      <div ref={mount} className="absolute inset-0" />
      <div ref={labelBox} className="pointer-events-none absolute inset-0 overflow-hidden" />
      {!vol && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Pas assez de couches pour construire le bloc.</div>}
      {field && opt && range && <div className="absolute bottom-3 right-3 rounded-lg border bg-card/90 p-2 shadow-sm backdrop-blur"><Legend opt={opt} lo={range.lo} hi={range.hi} log={log} bands={bands} n={nl} /></div>}
      {busy && vol && <div className="absolute left-3 top-3 rounded-md bg-background/85 px-2 py-1 text-xs text-muted-foreground shadow-sm" role="status">Texturage du bloc…</div>}
      <div className="pointer-events-none absolute right-3 top-2 text-[10px] text-muted-foreground">Rendu réaliste · exagération ×{cfg.ve} · glisser : tourner · Maj+glisser : déplacer · molette : zoom</div>
    </div>
  )
}
