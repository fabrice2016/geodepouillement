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

export function buildVolumes({ project, list, xy, ngf, res = 56 }: VolumeIn): { vols: LayerVolume[]; bbox: { x0: number; x1: number; y0: number; y1: number } } | null {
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
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const n = j * (nx + 1) + i, x = x0 + i * step, y = y0 + j * step
    inside[n] = 1
    let sw = 0
    const acc = new Float64Array(K + 1)
    let exact = -1
    for (let b = 0; b < P.length; b++) {
      const d2 = (x - P[b][0]) ** 2 + (y - P[b][1]) ** 2
      if (d2 < 1e-8) { exact = b; break }
      const w = 1 / d2; sw += w
      for (let k = 0; k <= K; k++) acc[k] += w * E[b][k]
    }
    for (let k = 0; k <= K; k++) S[k][n] = exact >= 0 ? E[exact][k] : acc[k] / sw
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
      const wall = (a: [number, number], b: [number, number]) => { v(a[0], a[1], true); v(b[0], b[1], true); v(b[0], b[1], false); v(a[0], a[1], true); v(b[0], b[1], false); v(a[0], a[1], false) }
      if (!cellIn(i, j - 1)) wall([i, j], [i + 1, j])
      if (!cellIn(i + 1, j)) wall([i + 1, j], [i + 1, j + 1])
      if (!cellIn(i, j + 1)) wall([i + 1, j + 1], [i, j + 1])
      if (!cellIn(i - 1, j)) wall([i, j + 1], [i, j])
    }
    if (!out.length) continue
    const L = project.layers.find((l) => l.id === order[k])
    vols.push({ layerId: order[k], color: L?.color ?? '#cccccc', name: L?.name ?? '?', pos: new Float32Array(out) })
  }
  return { vols, bbox: { x0, x1, y0, y1 } }
}
