/**
 * Stabilité d'un talus homogène par la méthode de Taylor (abaques de Taylor, reprises par Biarez).
 *
 * Nombre de stabilité N = c_m / (γ·H) : cohésion mobilisée nécessaire à l'équilibre limite d'un talus de hauteur H et
 * d'angle β, pour un angle de frottement mobilisé φ_m. Il est recalculé ici comme pour le tracé des abaques : recherche
 * du cercle de rupture critique (cercles de pied et cercles profonds, profondeur limitée à 3 H sous le pied), équilibre
 * des moments par tranches (Bishop simplifié, sans pression interstitielle).
 * Le coefficient de sécurité F vérifie c / (F·γ·H) = N(β, φ_m) avec tan φ_m = tan φ / F (même F sur c et tan φ).
 */

const rad = (d: number) => (d * Math.PI) / 180

/**
 * Cohésion mobilisée (rapportée à γH, H = 1) nécessaire à l'équilibre sur un cercle de centre (xc, yc) sortant au point
 * d'abscisse xe de la surface (sur le talus, au pied ou sur le terrain aval) ; null si le cercle n'est pas admissible.
 * Talus : plateau y = 1 pour x ≤ 0, face de (0, 1) à (L, 0), terrain y = 0 au-delà ; la masse glisse vers +x.
 */
export function cmCercle(L: number, tb: number, xc: number, yc: number, xe: number, tf: number, prof = 3): number | null {
  const surf = (x: number) => (x <= 0 ? 1 : x >= L ? 0 : 1 - x * tb)
  const ye = surf(xe), R = Math.hypot(xc - xe, yc - ye)
  if (!(R > 0) || ye > yc) return null // la sortie doit être sur l'arc inférieur
  const x0 = xc - R, arc = (x: number) => yc - Math.sqrt(Math.max(0, R * R - (x - xc) ** 2)), g = (x: number) => surf(x) - arc(x)
  // entrée : en remontant depuis la sortie, premier point où l'arc rejoint la surface
  const NQ = 400, st = (xe - x0) / NQ
  let a: number | null = null
  for (let k = 1; k <= NQ; k++) { const x = xe - k * st; if (g(x) <= 1e-9) { let lo = x, hi = x + st; for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (g(m) > 1e-9) hi = m; else lo = m } a = hi; break } }
  if (a === null || xe - a < 1e-3) return null // l'arc ne remonte pas jusqu'à la surface : cercle en surplomb
  if (xc > a && xc < xe && yc - R < -prof) return null // plus profond que le substratum
  const NS = 72, w = (xe - a) / NS
  let D = 0, Sb = 0, Sw = 0, W0 = 0
  for (let i = 0; i < NS; i++) {
    const x = a + (i + 0.5) * w, dy = Math.sqrt(Math.max(0, R * R - (x - xc) ** 2)), h = surf(x) - (yc - dy)
    if (h <= 0) return null // l'arc ressort de la masse
    const W = h * w, sa = (xc - x) / R, ca = dy / R, m = ca + sa * tf
    const as = (u: number) => Math.asin(Math.max(-1, Math.min(1, (u - xc) / R))), l = R * Math.abs(as(x + w / 2) - as(x - w / 2)) // longueur de l'arc sous la tranche
    if (sa < 0 ? m < 0.2 : m < 1e-3) return null // base trop raide vers l'aval : cercle non admissible (critère usuel de Bishop)
    D += W * sa; Sb += (l * ca) / m; Sw += (W * tf) / m; W0 += W
  }
  if (W0 < 1e-4 || Sb <= 0) return null
  return (D - Sw) / Sb
}

/** Nombre de stabilité de Taylor N(β, φ_m) : maximum de la cohésion mobilisée sur les cercles (recherche puis affinage) */
function nombreCalc(beta: number, phim: number): number {
  const tb = Math.tan(rad(beta)), L = 1 / tb, tf = Math.tan(rad(phim))
  let best = 0, bx = 0, by = 0, be = L
  const essai = (xc: number, yc: number, xe: number) => {
    const v = cmCercle(L, tb, xc, yc, Math.max(L * 0.3, xe), tf)
    if (v !== null && v > best) { best = v; bx = xc; by = yc; be = xe }
  }
  // sorties : sur la face, au pied, puis sur le terrain aval (cercles de base)
  const XE = [L * 0.6, L * 0.85, L, L + 0.25, L + 0.5, L + 1, L + 1.5, L + 2.5, L + 4]
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 20; j++) for (const xe of XE) essai(-2 + ((L + 5) * i) / 24, (5 * j) / 20, xe)
  // affinage autour du meilleur cercle
  let sx = (L + 5) / 24, sy = 5 / 20, se = 0.25
  for (let it = 0; it < 40; it++) {
    const x = bx, y = by, e0 = be
    for (const [ux, uy, ue] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) essai(x + ux * sx, y + uy * sy, e0 + ue * se)
    if (bx === x && by === y && be === e0) { sx /= 2; sy /= 2; se /= 2 }
  }
  return Math.max(0, best)
}

const cache = new Map<string, number>()
/** Nombre de stabilité de Taylor (mémorisé, interpolé tous les 0,5° de φ_m) */
export function nombreTaylor(beta: number, phim: number): number {
  const b = Math.round(Math.min(89.9, Math.max(1, beta)) * 10) / 10
  const p0 = Math.floor(Math.max(0, phim) * 2) / 2, u = (Math.max(0, phim) - p0) * 2
  const at = (p: number) => { const k = b + '|' + p; let v = cache.get(k); if (v === undefined) { v = p >= b ? 0 : nombreCalc(b, p); cache.set(k, v) } return v }
  return at(p0) * (1 - u) + at(p0 + 0.5) * u
}

export interface StabTalus { F: number; N: number; phim: number }
/**
 * Coefficient de sécurité d'un talus homogène : c (kPa), φ (°), γ (kN/m³), hauteur H (m), angle β (°).
 * F est cherché par dichotomie : c / (F·γ·H) − N(β, atan(tan φ / F)) décroît avec F.
 */
export function stabTaylor(c: number, phi: number, gam: number, H: number, beta: number): StabTalus | null {
  if (!(H > 0) || !(gam > 0) || !(beta > 0) || c < 0 || phi < 0) return null
  const tf = Math.tan(rad(phi)), pm = (F: number) => (Math.atan(tf / F) * 180) / Math.PI
  if (c <= 0) { if (tf <= 0) return { F: 0, N: nombreTaylor(beta, 0), phim: 0 }; const F = tf / Math.tan(rad(beta)); return { F, N: 0, phim: beta } } // sol sans cohésion : pente infinie
  const g = (F: number) => c / (F * gam * H) - nombreTaylor(beta, pm(F))
  let lo = 0.02, hi = 50
  if (g(hi) > 0) return { F: hi, N: nombreTaylor(beta, pm(hi)), phim: pm(hi) }
  for (let i = 0; i < 50; i++) { const m = Math.sqrt(lo * hi); if (g(m) > 0) lo = m; else hi = m }
  const F = Math.sqrt(lo * hi)
  return { F, N: nombreTaylor(beta, pm(F)), phim: pm(F) }
}
