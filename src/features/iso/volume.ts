import type { Project, Sondage } from '@/core/types'
import { ok } from '@/core/geocore'

/**
 * Modèle en volume des couches (3D) : les interfaces entre couches sont interpolées entre les sondages
 * (inverse de la distance au carré) sur un bloc rectangulaire autour des sondages, puis chaque couche
 * est fermée (toit, base, parois latérales). Une couche absente d'un sondage y a une épaisseur nulle
 * (biseau) : elle s'amincit jusqu'à disparaître.
 */
export interface LayerVolume { layerId: string; color: string; name: string; pos: Float32Array }
export interface VolumeIn { project: Project; list: Sondage[]; xy: { x: number; y: number }[]; ngf: boolean; res?: number }

/** Ordre stratigraphique global : profondeur moyenne du milieu de chaque couche */
export function layerOrder(list: Sondage[]): string[] {
  const acc = new Map<string, { s: number; n: number }>()
  list.forEach((sd) => {
    const seen = new Set<string>()
    ;[...sd.strata].sort((a, b) => a.top - b.top).forEach((t) => {
      if (seen.has(t.layerId) || !ok(t.top) || !ok(t.base)) return
      seen.add(t.layerId)
      const q = acc.get(t.layerId) ?? { s: 0, n: 0 }
      q.s += (t.top + t.base) / 2; q.n++; acc.set(t.layerId, q)
    })
  })
  return [...acc.entries()].sort((a, b) => a[1].s / a[1].n - b[1].s / b[1].n).map(([k]) => k)
}

/** Profondeurs des interfaces d'un sondage : S[0] = toit de la 1re couche … S[K] = fond (monotones) */
export function interfacesOf(sd: Sondage, order: string[]): number[] {
  const st = [...sd.strata].filter((t) => ok(t.top) && ok(t.base) && t.base > t.top).sort((a, b) => a.top - b.top)
  const first = new Map<string, { top: number; base: number }>()
  st.forEach((t) => { if (!first.has(t.layerId)) first.set(t.layerId, { top: t.top, base: t.base }) })
  const bottom = st.length ? Math.max(...st.map((t) => t.base)) : 0
  const K = order.length
  const S: number[] = new Array(K + 1)
  S[K] = bottom
  // de bas en haut : une couche absente prend le toit de la couche présente suivante (épaisseur nulle)
  for (let k = K - 1; k >= 0; k--) { const q = first.get(order[k]); S[k] = q ? q.top : S[k + 1] }
  // monotonie : chaque interface est sous la précédente, et pas plus bas que le fond
  for (let k = 1; k <= K; k++) S[k] = Math.max(S[k], S[k - 1])
  for (let k = K - 1; k >= 0; k--) S[k] = Math.min(S[k], S[k + 1])
  return S
}

export interface VolGrid { x0: number; y0: number; step: number; nx: number; ny: number; S: Float32Array[]; order: string[] }
export function buildVolumes({ project, list, xy, ngf, res = 56, wallStep = 0 }: VolumeIn & { wallStep?: number }): { vols: LayerVolume[]; bbox: { x0: number; x1: number; y0: number; y1: number }; grid: VolGrid } | null {
  const idx = list.map((s, i) => i).filter((i) => list[i].strata.length > 0)
  if (!idx.length) return null
  const order = layerOrder(idx.map((i) => list[i]))
  const K = order.length
  if (!K) return null
  // altitudes des interfaces (NGF : cote de tête − profondeur ; sinon − profondeur)
  const E = idx.map((i) => { const s = list[i], z0 = ngf && ok(s.zt) ? s.zt : 0; return interfacesOf(s, order).map((d) => z0 - d) })
  const P = idx.map((i) => [xy[i].x, xy[i].y])
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1])
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 10)
  const margin = Math.max(3, span * 0.08)
  const x0 = Math.min(...xs) - margin, x1 = Math.max(...xs) + margin, y0 = Math.min(...ys) - margin, y1 = Math.max(...ys) + margin
  const step = Math.max(x1 - x0, y1 - y0) / res
  const nx = Math.max(2, Math.ceil((x1 - x0) / step)), ny = Math.max(2, Math.ceil((y1 - y0) / step))
  const N = (nx + 1) * (ny + 1)
  const inside = new Uint8Array(N)
  const S = Array.from({ length: K + 1 }, () => new Float32Array(N))
  const s2 = smoothR2(P)
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const n = j * (nx + 1) + i, x = x0 + i * step, y = y0 + j * step
    inside[n] = 1
    let sw = 0
    const acc = new Float64Array(K + 1)
    for (let b = 0; b < P.length; b++) {
      const w = 1 / ((x - P[b][0]) ** 2 + (y - P[b][1]) ** 2 + s2); sw += w
      for (let k = 0; k <= K; k++) acc[k] += w * E[b][k]
    }
    for (let k = 0; k <= K; k++) S[k][n] = acc[k] / sw
    for (let k = 1; k <= K; k++) if (S[k][n] > S[k - 1][n]) S[k][n] = S[k - 1][n]
  }
  const cellIn = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && inside[j * (nx + 1) + i] && inside[j * (nx + 1) + i + 1] && inside[(j + 1) * (nx + 1) + i] && inside[(j + 1) * (nx + 1) + i + 1]
  const vols: LayerVolume[] = []
  for (let k = 0; k < K; k++) {
    const T = S[k], B = S[k + 1], out: number[] = []
    const thick = (n: number) => T[n] - B[n]
    const v = (i: number, j: number, top: boolean) => { const n = j * (nx + 1) + i; out.push(x0 + i * step, top ? T[n] : B[n], y0 + j * step) }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!cellIn(i, j)) continue
      const n00 = j * (nx + 1) + i, n10 = n00 + 1, n01 = n00 + nx + 1, n11 = n01 + 1
      if (Math.max(thick(n00), thick(n10), thick(n01), thick(n11)) < 0.01) continue
      // toit et base
      v(i, j, true); v(i + 1, j, true); v(i + 1, j + 1, true); v(i, j, true); v(i + 1, j + 1, true); v(i, j + 1, true)
      v(i, j, false); v(i + 1, j + 1, false); v(i + 1, j, false); v(i, j, false); v(i, j + 1, false); v(i + 1, j + 1, false)
      // parois sur le bord de l'enveloppe
      // paroi découpée en bandes horizontales (wallStep) pour que les couleurs du champ varient avec la profondeur
      const wall = (a: [number, number], b: [number, number]) => {
        const na = a[1] * (nx + 1) + a[0], nb = b[1] * (nx + 1) + b[0]
        const m = wallStep > 0 ? Math.max(1, Math.ceil(Math.max(thick(na), thick(nb)) / wallStep)) : 1
        const xa = x0 + a[0] * step, ya = y0 + a[1] * step, xb = x0 + b[0] * step, yb = y0 + b[1] * step
        const ea = (t: number) => T[na] - t * (T[na] - B[na]), eb = (t: number) => T[nb] - t * (T[nb] - B[nb])
        for (let q = 0; q < m; q++) {
          const t0 = q / m, t1 = (q + 1) / m
          out.push(xa, ea(t0), ya, xb, eb(t0), yb, xb, eb(t1), yb, xa, ea(t0), ya, xb, eb(t1), yb, xa, ea(t1), ya)
        }
      }
      if (!cellIn(i, j - 1)) wall([i, j], [i + 1, j])
      if (!cellIn(i + 1, j)) wall([i + 1, j], [i + 1, j + 1])
      if (!cellIn(i, j + 1)) wall([i + 1, j + 1], [i, j + 1])
      if (!cellIn(i - 1, j)) wall([i, j + 1], [i, j])
    }
    if (!out.length) continue
    const L = project.layers.find((l) => l.id === order[k])
    vols.push({ layerId: order[k], color: L?.color ?? '#cccccc', name: L?.name ?? '?', pos: new Float32Array(out) })
  }
  return { vols, bbox: { x0, x1, y0, y1 }, grid: { x0, y0, step, nx, ny, S, order } }
}

/**
 * Rayon de lissage² : moitié de l'espacement médian entre sondages voisins. La pondération 1/(d² + r²)
 * évite les « pics » autour de chaque sondage que donne l'inverse de la distance pur.
 */
export function smoothR2(P: number[][]): number {
  if (P.length < 2) return 1
  const nn = P.map((p, i) => Math.min(...P.filter((_, j) => j !== i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))
  const m = [...nn].sort((a, b) => a - b)[Math.floor(nn.length / 2)]
  return Math.max(1, (m * 0.5) ** 2)
}
/** Interpolation IDW lissée d'une valeur par sondage sur les nœuds de la grille */
function idwGrid(g: VolGrid, P: number[][], V: number[]): Float32Array {
  const s2 = smoothR2(P)
  const out = new Float32Array((g.nx + 1) * (g.ny + 1))
  for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
    const x = g.x0 + i * g.step, y = g.y0 + j * g.step
    let sw = 0, sv = 0
    for (let b = 0; b < P.length; b++) { const w = 1 / ((x - P[b][0]) ** 2 + (y - P[b][1]) ** 2 + s2); sw += w; sv += w * V[b] }
    out[j * (g.nx + 1) + i] = sv / sw
  }
  return out
}

/**
 * Nappe : surface piézométrique interpolée (charge h par sondage), bornée par le terrain et le fond du modèle ;
 * volume saturé (m³) entre la nappe et le fond ; gradient hydraulique (plan des moindres carrés et champ local).
 */
export interface Water { surf: Float32Array; body: Float32Array; Vsat: number; H: Float32Array; plane: { i: number; az: number } | null; head: (x: number, y: number) => number; grad: (x: number, y: number) => [number, number] }
export function buildWater(g: VolGrid, P: number[][], heads: number[], disp: number[]): Water | null {
  if (P.length < 1) return null
  const NX = g.nx + 1
  const Hh = idwGrid(g, P, heads) // charges (NGF si possible) : sens d'écoulement
  const Hd = idwGrid(g, P, disp) // altitude affichée (repère de la vue)
  const top = g.S[0], bot = g.S[g.S.length - 1]
  const E = (n: number) => Math.max(bot[n], Math.min(top[n], Hd[n]))
  const surf: number[] = [], body: number[] = []
  let Vsat = 0
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const n00 = j * NX + i, n10 = n00 + 1, n01 = n00 + NX, n11 = n01 + 1
    const P3 = (n: number, e: number) => [g.x0 + (n % NX) * g.step, e, g.y0 + Math.floor(n / NX) * g.step]
    const sat = [n00, n10, n11, n01].map((n) => E(n) - bot[n])
    if (Math.max(...sat) < 0.01) continue
    Vsat += (g.step * g.step * (sat[0] + sat[1] + sat[2] + sat[3])) / 4
    const quad = (arr: number[], a: number[], b: number[], c: number[], d: number[]) => arr.push(...a, ...b, ...c, ...a, ...c, ...d)
    quad(surf, P3(n00, E(n00)), P3(n10, E(n10)), P3(n11, E(n11)), P3(n01, E(n01)))
    quad(body, P3(n00, E(n00)), P3(n10, E(n10)), P3(n11, E(n11)), P3(n01, E(n01)))
    quad(body, P3(n00, bot[n00]), P3(n11, bot[n11]), P3(n10, bot[n10]), P3(n01, bot[n01]))
    const wall = (a: number, b: number) => quad(body, P3(a, E(a)), P3(b, E(b)), P3(b, bot[b]), P3(a, bot[a]))
    if (j === 0) wall(n00, n10); if (i === g.nx - 1) wall(n10, n11); if (j === g.ny - 1) wall(n11, n01); if (i === 0) wall(n01, n00)
  }
  // plan h = a·x + b·y + c (moindres carrés) : gradient moyen et direction d'écoulement
  let plane: Water['plane'] = null
  if (P.length >= 3) {
    const m = P.length, sx = P.reduce((s, p) => s + p[0], 0) / m, sy = P.reduce((s, p) => s + p[1], 0) / m, sh = heads.reduce((s, h) => s + h, 0) / m
    let xx = 0, xy = 0, yy = 0, xh = 0, yh = 0
    P.forEach((p, k) => { const dx = p[0] - sx, dy = p[1] - sy, dh = heads[k] - sh; xx += dx * dx; xy += dx * dy; yy += dy * dy; xh += dx * dh; yh += dy * dh })
    const det = xx * yy - xy * xy
    if (Math.abs(det) > 1e-9) { const a = (xh * yy - yh * xy) / det, b = (yh * xx - xh * xy) / det; const fx = -a, fy = -b; plane = { i: Math.hypot(a, b), az: ((Math.atan2(fx, fy) * 180) / Math.PI + 360) % 360 } }
  }
  const at = (A: Float32Array, x: number, y: number) => {
    const u = Math.max(0, Math.min(g.nx - 1e-6, (x - g.x0) / g.step)), v = Math.max(0, Math.min(g.ny - 1e-6, (y - g.y0) / g.step))
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, n = j * NX + i
    return A[n] * (1 - fu) * (1 - fv) + A[n + 1] * fu * (1 - fv) + A[n + NX] * (1 - fu) * fv + A[n + NX + 1] * fu * fv
  }
  const head = (x: number, y: number) => at(Hd, x, y)
  const grad = (x: number, y: number): [number, number] => { const h = g.step * 0.5; return [(at(Hh, x + h, y) - at(Hh, x - h, y)) / (2 * h), (at(Hh, x, y + h) - at(Hh, x, y - h)) / (2 * h)] }
  return { surf: new Float32Array(surf), body: new Float32Array(body), Vsat, H: Hd, plane, head, grad }
}

/**
 * Champ volumique d'un paramètre : profils par sondage et par couche (altitude, valeur), interpolés horizontalement
 * en 1/d² ; à une altitude donnée, un sondage ne contribue que s'il a une mesure de la couche à moins de `reach` m.
 */
export function fieldSampler(P: number[][], prof: Map<string, { e: number; v: number }[]>[], reach: number, log: boolean) {
  const val = (arr: { e: number; v: number }[], e: number) => {
    if (!arr.length) return null
    let lo = 0, hi = arr.length // profils triés par altitude décroissante : premier point à l'altitude ≤ e (dichotomie)
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid].e > e) lo = mid + 1; else hi = mid }
    const k = lo
    if (k === 0) return e - arr[0].e <= reach ? arr[0].v : null
    if (k === arr.length) return arr[k - 1].e - e <= reach ? arr[k - 1].v : null
    const a = arr[k - 1], b = arr[k], t = (a.e - e) / (a.e - b.e || 1)
    return a.v + t * (b.v - a.v)
  }
  const s2 = smoothR2(P)
  return (layerId: string, x: number, y: number, e: number): number | null => {
    let sw = 0, sv = 0
    for (let b = 0; b < P.length; b++) {
      const arr = prof[b].get(layerId); if (!arr) continue
      const v = val(arr, e); if (v === null) continue
      const w = 1 / ((x - P[b][0]) ** 2 + (y - P[b][1]) ** 2 + s2)
      sw += w; sv += w * (log ? Math.log10(v) : v)
    }
    return sw ? (log ? Math.pow(10, sv / sw) : sv / sw) : null
  }
}
