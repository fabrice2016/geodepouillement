/**
 * Surface lisse passant (presque) par des valeurs ponctuelles : spline « plaque mince » (r²·ln r) avec tendance plane.
 * Contrairement à l'interpolation en 1/d², elle ne crée pas de cercles concentriques autour de chaque point : les isolignes
 * restent lisses et le gradient (sens d'écoulement) est défini partout.
 */
export interface Pt { x: number; y: number; v: number }

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-14) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k] }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r] }
  return x
}

/** Renvoie une fonction (x, y) → valeur, ou null s'il y a moins de 3 points ou si le système est singulier (points alignés) */
export function thinPlate(P: Pt[], smooth = 1e-4): ((x: number, y: number) => number) | null {
  const n = P.length; if (n < 3) return null
  const mx = P.reduce((a, p) => a + p.x, 0) / n, my = P.reduce((a, p) => a + p.y, 0) / n
  const sc = Math.max(1e-9, ...P.map((p) => Math.hypot(p.x - mx, p.y - my))) // coordonnées normalisées : conditionnement stable
  const Q = P.map((p) => ({ x: (p.x - mx) / sc, y: (p.y - my) / sc, v: p.v }))
  const phi = (r2: number) => (r2 < 1e-18 ? 0 : 0.5 * r2 * Math.log(r2))
  const N = n + 3, A = Array.from({ length: N }, () => new Array<number>(N).fill(0)), b = new Array<number>(N).fill(0)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = phi((Q[i].x - Q[j].x) ** 2 + (Q[i].y - Q[j].y) ** 2) + (i === j ? smooth : 0)
    A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = Q[i].x; A[i][n + 2] = A[n + 2][i] = Q[i].y; b[i] = Q[i].v
  }
  const s = solve(A, b); if (!s) return null
  return (x, y) => {
    const X = (x - mx) / sc, Y = (y - my) / sc
    let v = s[n] + s[n + 1] * X + s[n + 2] * Y
    for (let i = 0; i < n; i++) v += s[i] * phi((X - Q[i].x) ** 2 + (Y - Q[i].y) ** 2)
    return v
  }
}

/** Enveloppe convexe (chaîne monotone d'Andrew) */
export function hull(P: { x: number; y: number }[]): { x: number; y: number }[] {
  const q = [...P].sort((a, b) => a.x - b.x || a.y - b.y); if (q.length < 3) return q
  const cr = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lo: typeof q = [], up: typeof q = []
  for (const p of q) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p) }
  for (const p of [...q].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p) }
  return [...lo.slice(0, -1), ...up.slice(0, -1)]
}

/** Vrai si (x, y) est dans l'enveloppe ou à moins de `margin` de son contour */
export function nearHull(H: { x: number; y: number }[], x: number, y: number, margin: number): boolean {
  const n = H.length; if (!n) return false
  let inside = n >= 3
  for (let i = 0; i < n && (inside || margin > 0); i++) {
    const a = H[i], b = H[(i + 1) % n], ex = b.x - a.x, ey = b.y - a.y
    if (n >= 3 && ex * (y - a.y) - ey * (x - a.x) < 0) inside = false // à droite d'une arête (enveloppe orientée anti-horaire)
    const l2 = ex * ex + ey * ey, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / l2)) : 0
    if (Math.hypot(x - (a.x + t * ex), y - (a.y + t * ey)) <= margin) return true
  }
  return inside
}
