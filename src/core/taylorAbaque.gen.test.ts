import { it } from 'vitest'
import { writeFileSync } from 'fs'
import { nombreTaylor } from './taylor'
import { AB_BETA, AB_PHI } from './taylorAbaque'

/**
 * Talus raides (β ≥ 70°) : la recherche du cercle critique change de famille de cercles vers φm = 5–6°, d'où une petite
 * cassure de pente (≈ 0,001 sur N). Entre 0° et 18°, N est remplacé par un ajustement cubique (moindres carrés sur 0–22°, écart ≤ 0,0015).
 */
function lisser(beta: number, r: number[]): number[] {
  if (beta < 70) return r
  const xs = r.slice(0, 23).map((_, j) => j), n = 4, A = Array.from({ length: n }, () => new Array(n + 1).fill(0))
  xs.forEach((x) => { const p = [1, x, x * x, x ** 3]; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += p[i] * p[j]; A[i][n] += p[i] * r[x] } })
  for (let i = 0; i < n; i++) { let m = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k; [A[i], A[m]] = [A[m], A[i]]; for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let c = i; c <= n; c++) A[k][c] -= f * A[i][c] } }
  const c = A.map((row, i) => row[n] / row[i])
  return r.map((v, j) => (j <= 18 ? c[0] + c[1] * j + c[2] * j * j + c[3] * j ** 3 : v))
}

/** Régénère la table de l'abaque (≈ 1 min 30) : GEN_ABAQUE=1 npx vitest run src/core/taylorAbaque.gen.test.ts */
it.skipIf(!process.env.GEN_ABAQUE)('génère la table de l’abaque de Taylor-Biarez', () => {
  const T = AB_BETA.map((b) => lisser(b, AB_PHI.map((p) => nombreTaylor(b, p))).map((v) => Math.round(v * 1e5) / 1e5))
  writeFileSync('src/core/taylorAbaque.data.ts', `/* Table générée par taylorAbaque.gen.test.ts à partir de nombreTaylor (taylor.ts) : N(β, φm) = c_m / (γ·H).
   Lignes : β = AB_BETA (°) ; colonnes : φm = AB_PHI (°). Ne pas modifier à la main. */
export const AB_N: number[][] = ${JSON.stringify(T)}\n`)
}, 600000)
