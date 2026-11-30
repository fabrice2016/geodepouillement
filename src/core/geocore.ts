import type { CalcPar, Layer, Project, Sondage } from './types'

export const ok = (v: unknown): v is number => typeof v === 'number' && isFinite(v)

export const PARD: CalcPar = { gw: 9.81, gam: 19, k0: 0.5, a: 0.8, er: 60, nkt: 15, M: 63.5, H: 0.75, A: 20, Mp: 8 }

export const par = (proj: Project | null | undefined, k: keyof CalcPar): number => {
  const v = proj?.par?.[k]
  return ok(v) ? v : PARD[k]
}

export const layerOf = (proj: Project, id: string): Layer | undefined => proj.layers.find((l) => l.id === id)

/** σv0, u0, σ'v0 (kPa) à la profondeur d (m/TN) : poids volumique de la couche (19 par défaut), eau sous la nappe */
export function stress(proj: Project, sd: Sondage, d: number) {
  if (!ok(d) || d < 0) return null
  const gamOf = (id: string) => {
    const l = layerOf(proj, id)
    return l && ok(l.gam) ? l.gam : par(proj, 'gam')
  }
  const st = sd.strata
  const bp = [0, d]
  st.forEach((a) => {
    if (a.top > 0 && a.top < d) bp.push(a.top)
    if (a.base > 0 && a.base < d) bp.push(a.base)
  })
  bp.sort((a, b) => a - b)
  let sv = 0
  for (let i = 0; i + 1 < bp.length; i++) {
    const m = (bp[i] + bp[i + 1]) / 2
    const a = st.find((t) => m >= t.top && m <= t.base)
    sv += (a ? gamOf(a.layerId) : par(proj, 'gam')) * (bp[i + 1] - bp[i])
  }
  const u = ok(sd.nappe) && d > sd.nappe ? par(proj, 'gw') * (d - sd.nappe) : 0
  return { sv, u, eff: sv - u }
}

export const layerAt = (proj: Project, sd: Sondage, z: number) => {
  const a = sd.strata.find((t) => z >= t.top && z <= t.base)
  return a ? layerOf(proj, a.layerId) ?? null : null
}

export const k0At = (proj: Project, sd: Sondage, z: number) => {
  const l = layerAt(proj, sd, z)
  return l && ok(l.k0) ? l.k0 : par(proj, 'k0')
}

/** p0 = K0·σ'v0 + u0 (MPa) ; null si non calculable */
export function p0Auto(proj: Project, sd: Sondage, z: number) {
  const s = stress(proj, sd, z)
  if (!s) return null
  return (k0At(proj, sd, z) * s.eff + s.u) / 1000
}

/** N60 = N·(ER/60)·CB·CS·CR */
export const n60 = (N: number | null, ER: number, fc: number) => (ok(N) ? (N * ER) / 60 * fc : null)
/** qt = qc + u2·(1 − a), MPa */
export const qt = (qc: number, u2: number, a: number) => qc + (u2 / 1000) * (1 - a)

/* ---- Guide d'interprétation : familles de terrain et grilles de classement ---- */
export const GD_FAM = { argile: 'Argiles et limons', sable: 'Sables et graves', craie: 'Craies', marne: 'Marnes et roches altérées' }
export const gdNorm = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1)
export const median = (a: number[]) => {
  const s = a.slice().sort((p, q) => p - q)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export const uid = (p: string) => p + Math.random().toString(36).slice(2, 9)
