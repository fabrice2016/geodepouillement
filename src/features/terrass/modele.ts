import type { Project } from '@/core/types'
import { TALUS, type LigneTerrass } from '@/core/terrass'
import { ok } from '@/core/geocore'
import { elevationDe, type Elevation } from '@/core/elevation'
import { aire, dansPolygone } from '@/core/emprise'
import { interfacesOf, layerOrder, smoothR2 } from '@/features/iso/volume'

/**
 * Modèle de terrain des terrassements (vue de dessus et 3D), sur une grille régulière en coordonnées du plan (m) :
 *  · terrain naturel interpolé entre les sondages (inverse de la distance au carré, lissé) ;
 *  · emprise de chaque ouvrage : celle tracée sur le plan d'implantation, sinon l'enveloppe de ses sondages élargie de 2 m ;
 *  · fond de terrassement : tout reste dans l'emprise ; la crête (ou le pied) du talus est sur son contour, puis le talus (pente du projet)
 *    rejoint le fond de forme en retrait à l'intérieur (« plein ») ; hors des emprises, le terrain naturel n'est pas touché ;
 *  · purges : épaisseur interpolée entre les sondages de l'ouvrage, sous le fond de forme (déblai) ou sous le terrain naturel (remblai) ;
 *  · couches de sol : interfaces interpolées entre sondages, comme le modèle en volume des iso-valeurs ;
 *  · fondations : un plot au droit de chaque sondage qui a une cote d'assise.
 */
export interface Emp { grp: string; pts: [number, number][]; trace: boolean; zFF: number; zFini: number | null; ep: number; nom: string; /** pente H/V du bord de fouille (talus du projet, quasi nulle pour un soutènement) */ pen: number; /** étages au-dessus du RDC (phase 7), null si non renseignés */ elev: Elevation | null }
export interface Plot { nom: string; x: number; y: number; zFF: number; z: number; zFini: number | null; b: number }
export interface Modele {
  x0: number; y0: number; step: number; nx: number; ny: number
  /** valeurs aux nœuds ((nx + 1) × (ny + 1), ligne par ligne) */
  tn: Float32Array; des: Float32Array; purge: Float32Array; emp: Int16Array
  /** nœud sur le fond de forme plein de l'emprise (hors talus) */
  plein: Uint8Array
  /** bord du fond de forme plein : distance au contour − largeur du talus (> 0 sur le plein, = 0 au pied ou en tête de talus) ; hors emprise : − distance à l'emprise la plus proche */
  bord: Float32Array
  /** distance signée aux emprises : > 0 à l'intérieur (distance au contour), < 0 à l'extérieur */
  dedans: Float32Array
  /** interfaces des couches (NGF) : S[0] = terrain naturel … S[K] = fond des sondages */
  S: Float32Array[]; order: string[]
  nappe: Float32Array | null
  emps: Emp[]; plots: Plot[]; sond: { nom: string; x: number; y: number; tn: number; fond: number }[]
  pen: number; zMin: number; zMax: number
  vol: { deb: number; rem: number; purge: number }
}

const segDist = (x: number, y: number, a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy
  const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
}
/** distance d'un point au contour d'un polygone */
export const distPoly = (x: number, y: number, P: [number, number][]) => { let d = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segDist(x, y, P[j], P[i])); return d }

/** enveloppe convexe élargie de m mètres (sommets écartés du centre) ; rectangle autour d'un ou deux points */
export function enveloppe(P: [number, number][], m = 2): [number, number][] {
  if (P.length < 3) {
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), e = m + 1
    return [[Math.min(...xs) - e, Math.min(...ys) - e], [Math.max(...xs) + e, Math.min(...ys) - e], [Math.max(...xs) + e, Math.max(...ys) + e], [Math.min(...xs) - e, Math.max(...ys) + e]]
  }
  const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: [number, number][] = [], up: [number, number][] = []
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  const h = [...lo.slice(0, -1), ...up.slice(0, -1)]
  if (h.length < 3 || aire(h) < 1) return enveloppe(h.slice(0, 2), m)
  const cx = h.reduce((s, q) => s + q[0], 0) / h.length, cy = h.reduce((s, q) => s + q[1], 0) / h.length
  return h.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / d) * m, y + ((y - cy) / d) * m] as [number, number] })
}

/** interpolation lissée (1/(d² + r²)) d'une valeur connue en quelques points */
function idw(P: number[][], V: number[], s2: number) {
  return (x: number, y: number) => {
    let sw = 0, sv = 0
    for (let b = 0; b < P.length; b++) { const w = 1 / ((x - P[b][0]) ** 2 + (y - P[b][1]) ** 2 + s2); sw += w; sv += w * V[b] }
    return sw ? sv / sw : 0
  }
}

/** pos : position d'un sondage sur le plan (posOf de la page Plan, passée en paramètre pour garder ce module indépendant de l'interface) */
/**
 * ouvr : ouvrages retenus (filtre de la page) ; seuls leurs travaux, leurs sondages et leurs emprises sont modélisés,
 * le bloc est cadré sur eux. Le terrain naturel et les couches restent interpolés avec tous les sondages fournis.
 */
export function construireModele(project: Project, lignes: LigneTerrass[], pos: (sd: LigneTerrass['sd']) => { x: number; y: number }, ouvr?: Set<string>): Modele | null {
  const L = lignes.filter((l) => l.tn !== null)
  if (!L.length) return null
  const xy = L.map((l) => pos(l.sd))
  const P = xy.map((q) => [q.x, q.y])
  const s2 = smoothR2(P)
  const pen = ok(project.terrass?.talus) ? (project.terrass!.talus as number) : TALUS
  const tnAt = L.length === 1 ? () => L[0].tn as number : idw(P, L.map((l) => l.tn as number), s2)

  // emprises des ouvrages qui ont un fond de forme
  const emps: Emp[] = []
  const parGrp = new Map<string, number[]>()
  const retenu = (i: number) => !ouvr || ouvr.has(L[i].sd.grp ?? '')
  L.forEach((l, i) => { if (l.zFF !== null && retenu(i)) { const g = l.sd.grp ?? ''; parGrp.set(g, [...(parGrp.get(g) ?? []), i]) } })
  for (const [g, idx] of parGrp) {
    const l0 = L[idx[0]], zFF = l0.zFF as number, base = { grp: g, zFF, zFini: l0.zFini, ep: l0.zFini !== null ? l0.zFini - zFF : 0, nom: l0.pl?.nom ?? '', pen: l0.paroi ? 0.0005 : pen, elev: elevationDe(l0.pl) }
    const tr = (project.emprises ?? []).filter((e) => e.grp === g && g && e.pts.length >= 3)
    if (tr.length) tr.forEach((e) => emps.push({ ...base, pts: e.pts, trace: true }))
    else emps.push({ ...base, pts: enveloppe(idx.map((i) => [xy[i].x, xy[i].y] as [number, number])), trace: false })
  }

  // grille : emprises, talus et sondages
  const reach = 4 // marge de terrain naturel autour des emprises et des sondages (m)
  const Pv = P.filter((_, i) => retenu(i)), Pc = Pv.length ? Pv : P // cadrage : sondages et emprises des ouvrages retenus
  const xs = [...Pc.map((p) => p[0]), ...emps.flatMap((e) => e.pts.map((q) => q[0]))], ys = [...Pc.map((p) => p[1]), ...emps.flatMap((e) => e.pts.map((q) => q[1]))]
  const x0 = Math.min(...xs) - reach, x1 = Math.max(...xs) + reach, y0 = Math.min(...ys) - reach, y1 = Math.max(...ys) + reach
  const step = Math.max(0.25, Math.max(x1 - x0, y1 - y0) / 110)
  const nx = Math.max(2, Math.ceil((x1 - x0) / step)), ny = Math.max(2, Math.ceil((y1 - y0) / step)), N = (nx + 1) * (ny + 1)
  const tn = new Float32Array(N), des = new Float32Array(N), purge = new Float32Array(N), emp = new Int16Array(N).fill(-1), plein = new Uint8Array(N), bord = new Float32Array(N), dedans = new Float32Array(N)
  const aires = emps.map((e) => aire(e.pts))
  // purges : interpolées entre les sondages de chaque ouvrage
  const purgeAt = emps.map((e) => {
    const idx = parGrp.get(e.grp) ?? []
    if (!idx.some((i) => (L[i].purge ?? 0) > 0)) return null
    return idw(idx.map((i) => P[i]), idx.map((i) => L[i].purge ?? 0), s2)
  })
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const n = j * (nx + 1) + i, x = x0 + i * step, y = y0 + j * step, t = tnAt(x, y)
    tn[n] = t
    let k = -1
    emps.forEach((e, q) => { if (dansPolygone(x, y, e.pts) && (k < 0 || aires[q] < aires[k])) k = q })
    if (k >= 0) {
      emp[n] = k
      const e = emps[k], dd = distPoly(x, y, e.pts)
      des[n] = t > e.zFF ? Math.max(e.zFF, t - dd / e.pen) : Math.min(e.zFF, t + dd / e.pen) // talus intérieur depuis le contour
      bord[n] = dd - Math.abs(t - e.zFF) * e.pen; dedans[n] = dd
      if (Math.abs(des[n] - e.zFF) < 1e-4) { plein[n] = 1; const pa = purgeAt[k]; if (pa) purge[n] = Math.max(0, pa(x, y)) }
    } else { des[n] = t; bord[n] = emps.length ? -Math.min(...emps.map((e) => distPoly(x, y, e.pts))) : -1; dedans[n] = bord[n] }
  }

  // couches de sol (interfaces interpolées, en NGF)
  const avec = L.map((l, i) => i).filter((i) => L[i].sd.strata.length > 0)
  const order = layerOrder(avec.map((i) => L[i].sd))
  const K = order.length
  const S = Array.from({ length: K + 1 }, () => new Float32Array(N))
  if (K) {
    const E = avec.map((i) => interfacesOf(L[i].sd, order).map((d) => (L[i].tn as number) - d))
    const PA = avec.map((i) => P[i]), s2a = smoothR2(PA)
    for (let n = 0; n < N; n++) {
      const x = x0 + (n % (nx + 1)) * step, y = y0 + Math.floor(n / (nx + 1)) * step
      let sw = 0; const acc = new Float64Array(K + 1)
      for (let b = 0; b < PA.length; b++) { const w = 1 / ((x - PA[b][0]) ** 2 + (y - PA[b][1]) ** 2 + s2a); sw += w; for (let k = 0; k <= K; k++) acc[k] += w * E[b][k] }
      // le toit du modèle est le terrain naturel ; chaque interface sous la précédente
      const d0 = tn[n] - acc[0] / sw
      for (let k = 0; k <= K; k++) S[k][n] = acc[k] / sw + d0
      for (let k = 1; k <= K; k++) if (S[k][n] > S[k - 1][n]) S[k][n] = S[k - 1][n]
    }
  } else S[0].set(tn)

  // nappe
  const np = L.map((l, i) => (l.zNappe !== null ? i : -1)).filter((i) => i >= 0)
  let nappe: Float32Array | null = null
  if (np.length) {
    const f = np.length === 1 ? () => L[np[0]].zNappe as number : idw(np.map((i) => P[i]), np.map((i) => L[i].zNappe as number), s2)
    nappe = new Float32Array(N)
    for (let n = 0; n < N; n++) nappe[n] = f(x0 + (n % (nx + 1)) * step, y0 + Math.floor(n / (nx + 1)) * step)
  }

  // fondations : seulement au droit des sondages situés dans une emprise (rien n'est creusé hors des emprises)
  const plots: Plot[] = L.flatMap((l, i) => (retenu(i) && emps.some((e) => dansPolygone(xy[i].x, xy[i].y, e.pts)) && l.zFF !== null && l.zAssise !== null && l.zFF > l.zAssise ? [{ nom: l.sd.name, x: xy[i].x, y: xy[i].y, zFF: l.zFF, z: l.zAssise, zFini: l.zFini, b: 1.2 }] : []))
  const sond = L.flatMap((l, i) => (retenu(i) ? [{ nom: l.sd.name, x: xy[i].x, y: xy[i].y, tn: l.tn as number, fond: (l.tn as number) - Math.max(0, ...l.sd.strata.map((s) => s.base)) }] : []))

  let deb = 0, rem = 0, vp = 0
  const a = step * step
  for (let n = 0; n < N; n++) { const d = tn[n] - des[n]; if (d > 0) deb += d * a; else rem -= d * a; vp += purge[n] * a }
  const zs = [...Array.from(tn), ...Array.from(des)]
  let zMin = Math.min(...zs.map((z, n) => z - (n < N ? 0 : purge[n - N]))), zMax = Math.max(...zs, ...emps.map((e) => e.zFini ?? e.zFF))
  for (const p of plots) zMin = Math.min(zMin, p.z)
  if (K) { let m = Infinity; const B = S[K]; for (let n = 0; n < N; n++) m = Math.min(m, B[n]); zMin = Math.min(zMin, m) }
  return { x0, y0, step, nx, ny, tn, des, purge, emp, plein, bord, dedans, S, order, nappe, emps, plots, sond, pen, zMin, zMax, vol: { deb, rem, purge: vp } }
}

/**
 * Surfaces à une phase donnée (0 = vue complète = dernière phase) :
 *  sol   : toit du sol en place (terrain naturel, abaissé par les déblais, les purges et les fouilles) ;
 *  sub   : toit du matériau de substitution des purges (= base du remblai / fond de forme) ou NaN ;
 *  rem   : toit du remblai (fond de forme au-dessus du terrain naturel) ou NaN.
 */
export function surfaces(m: Modele, phase: number, fosses: { x: number; y: number; b: number; z: number }[] = []) {
  const ph = phase === 0 ? 8 : phase, N = m.tn.length
  const sol = new Float32Array(N), sub = new Float32Array(N).fill(NaN), rem = new Float32Array(N).fill(NaN)
  for (let n = 0; n < N; n++) {
    const t = m.tn[n], d = m.des[n]
    let s = ph >= 2 ? Math.min(t, d) : t
    if (ph >= 3 && m.purge[n] > 0.01) { const top = Math.min(t, d); sub[n] = top; s = Math.min(s, top - m.purge[n]) }
    if (ph >= 4 && d > t + 0.01) rem[n] = d
    sol[n] = s
  }
  // fouilles des fondations (phase 5 et suivantes) : le sol est creusé jusqu'à l'assise au droit de chaque plot
  if (ph >= 5) for (const p of m.plots) {
    const h = Math.max(p.b / 2, m.step * 0.75)
    const i0 = Math.max(0, Math.ceil((p.x - h - m.x0) / m.step)), i1 = Math.min(m.nx, Math.floor((p.x + h - m.x0) / m.step))
    const j0 = Math.max(0, Math.ceil((p.y - h - m.y0) / m.step)), j1 = Math.min(m.ny, Math.floor((p.y + h - m.y0) / m.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const n = j * (m.nx + 1) + i; sol[n] = Math.min(sol[n], p.z) }
  }
  // fouilles des semelles sous l'ossature : ouvertes pendant les phases 5 (fouilles) et 6 (fondations), refermées au dallage
  if (ph === 5 || ph === 6) for (const p of fosses) {
    const h = Math.max(p.b / 2, m.step * 0.75)
    const i0 = Math.max(0, Math.ceil((p.x - h - m.x0) / m.step)), i1 = Math.min(m.nx, Math.floor((p.x + h - m.x0) / m.step))
    const j0 = Math.max(0, Math.ceil((p.y - h - m.y0) / m.step)), j1 = Math.min(m.ny, Math.floor((p.y + h - m.y0) / m.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const n = j * (m.nx + 1) + i; sol[n] = Math.min(sol[n], p.z) }
  }
  return { sol, sub, rem }
}

/** champ de bord propre à l'emprise k (négatif hors de k, y compris dans une emprise voisine) */
export function bordDe(m: Modele, k: number): Float32Array {
  const f = new Float32Array(m.bord.length)
  for (let n = 0; n < f.length; n++) f[n] = m.emp[n] === k ? m.bord[n] : -Math.abs(m.bord[n]) - 1e-3
  return f
}

/**
 * Surface plane découpée exactement sur l'isoligne 0 d'un champ (carrés marchants) : polygones par cellule,
 * en coordonnées du plan, et segments de contour. Pas de marches d'escalier : le bord est interpolé dans chaque cellule.
 */
export function decoupe(m: Modele, f: ArrayLike<number>) {
  const { x0, y0, step, nx, ny } = m, W = nx + 1
  const polys: [number, number][][] = [], bords: [[number, number], [number, number]][] = []
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const id = [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i]
    const v = id.map((n) => f[n]), P: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
    if (v.every((q) => q < 0)) continue
    const out: [number, number][] = [], cut: number[] = []
    for (let e = 0; e < 4; e++) {
      const a = v[e], b = v[(e + 1) % 4], pa = P[e], pb = P[(e + 1) % 4]
      if (a >= 0) out.push([x0 + pa[0] * step, y0 + pa[1] * step])
      if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); cut.push(out.length); out.push([x0 + (pa[0] + (pb[0] - pa[0]) * t) * step, y0 + (pa[1] + (pb[1] - pa[1]) * t) * step]) }
    }
    polys.push(out)
    // segments de bord : entre deux points interpolés consécutifs du polygone
    for (let q = 0; q + 1 < cut.length; q += 2) bords.push([out[cut[q]], out[cut[q + 1]]])
  }
  return { polys, bords }
}

/** valeur d'un champ de la grille en un point du plan (interpolation bilinéaire) */
export function echantillon(m: Modele, f: ArrayLike<number>, x: number, y: number): number {
  const u = Math.max(0, Math.min(m.nx - 1e-6, (x - m.x0) / m.step)), v = Math.max(0, Math.min(m.ny - 1e-6, (y - m.y0) / m.step))
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, W = m.nx + 1, n = j * W + i
  return (f[n] * (1 - a) + f[n + 1] * a) * (1 - b) + (f[n + W] * (1 - a) + f[n + W + 1] * a) * b
}
