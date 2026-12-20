/**
 * Abaque de Taylor-Biarez : talus homogène de hauteur H et d'angle β, sol (γ, c, φ).
 * Point figuratif A = (c / (γ·H) ; tan φ). Le point B où la droite OA recoupe la courbe de l'angle β donne Fs = OA / OB
 * (même coefficient sur c et sur tan φ). Inversement, pour un Fs visé, B = A / Fs et la courbe qui passe par B donne la
 * pente admissible. Les courbes sont celles du nombre de stabilité de Taylor (taylor.ts), tabulées (taylorAbaque.data.ts).
 */
import { AB_N } from './taylorAbaque.data'

export const AB_BETA: number[] = Array.from({ length: 35 }, (_, i) => 5 + i * 2.5)   // 5° … 90°
export const AB_PHI: number[] = Array.from({ length: 47 }, (_, i) => i)                          // 0° … 46°
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI

const pos = (t: number[], v: number) => { if (v <= t[0]) return [0, 0] as const; const n = t.length - 1; if (v >= t[n]) return [n - 1, 1] as const; let i = 0; while (t[i + 1] < v) i++; return [i, (v - t[i]) / (t[i + 1] - t[i])] as const }

/** Nombre de stabilité N(β, φm), interpolé dans la table (β en °, φm en °) */
export function nAbaque(beta: number, phim: number): number {
  if (!AB_N.length) return NaN
  if (phim >= beta) return 0
  const [i, u] = pos(AB_BETA, beta), [j, v] = pos(AB_PHI, Math.max(0, phim))
  const g = (a: number, b: number) => AB_N[a][b]
  const n = (1 - u) * ((1 - v) * g(i, j) + v * g(i, j + 1)) + u * ((1 - v) * g(i + 1, j) + v * g(i + 1, j + 1))
  return Math.max(0, n)
}

/** Courbe de l'abaque pour l'angle β : points (x = c/(γH), y = tan φ) de y = 0 jusqu'à tan φ = min(tan β, yMax) */
export function courbeBeta(beta: number, yMax = 1): [number, number][] {
  const pts: [number, number][] = []
  const top = Math.min(beta, deg(Math.atan(yMax)))
  for (let k = 0; k <= 60; k++) { const p = (top * k) / 60; pts.push([nAbaque(beta, p), Math.tan(rad(p))]) }
  return pts
}

/** Angle β de la courbe qui passe par le point (x, y) ; null au-delà de la courbe β = 90° (talus vertical stable) */
export function betaPassant(x: number, y: number): number | null {
  if (!(x >= 0) || !(y >= 0)) return null
  const phi = deg(Math.atan(y))
  if (x <= 0) return Math.max(phi, 0)
  if (nAbaque(90, phi) < x) return null
  let lo = Math.max(phi, AB_BETA[0]), hi = 90
  if (nAbaque(lo, phi) >= x) return lo
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (nAbaque(m, phi) < x) lo = m; else hi = m }
  return (lo + hi) / 2
}

export interface Talus { gam: number; c: number; phi: number; H: number }
/** Point figuratif A = (c / (γH) ; tan φ) */
export const pointA = (s: Talus): [number, number] => [s.c / (s.gam * s.H), Math.tan(rad(s.phi))]

/** Coefficient de sécurité Fs = OA / OB du talus d'angle β ; Infinity si la droite OA ne recoupe pas la courbe */
export function fsTalus(s: Talus, beta: number): number {
  const [xa, ya] = pointA(s)
  if (xa <= 0) return ya / Math.tan(rad(beta))                   // sans cohésion : Fs = tan φ / tan β
  const g = (F: number) => xa / F - nAbaque(beta, deg(Math.atan(ya / F)))   // décroît avec F
  let lo = 0.05, hi = 50
  if (g(hi) > 0) return Infinity
  if (g(lo) < 0) return lo
  for (let i = 0; i < 60; i++) { const m = Math.sqrt(lo * hi); if (g(m) > 0) lo = m; else hi = m }
  return Math.sqrt(lo * hi)
}

/** Pente admissible pour le coefficient Fs visé : β de la courbe qui passe par B = A / Fs (null : talus vertical admissible) */
export function betaAdmissible(s: Talus, Fs: number): number | null {
  const [xa, ya] = pointA(s)
  return betaPassant(xa / Fs, ya / Fs)
}

/** Hauteur maximale du talus d'angle β pour le coefficient Fs visé : c / (γ·Fs·N(β, φm)), tan φm = tan φ / Fs */
export function hMax(s: Omit<Talus, 'H'>, beta: number, Fs: number): number {
  const n = nAbaque(beta, deg(Math.atan(Math.tan(rad(s.phi)) / Fs)))
  return n > 0 ? s.c / (s.gam * Fs * n) : Infinity
}

/** Pente « x H pour 1 V » de l'angle β */
export const hPourV = (beta: number) => 1 / Math.tan(rad(beta))
