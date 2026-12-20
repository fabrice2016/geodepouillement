/** Profil d'alignement des coupes : direction az (degrés, 0 = nord, 90 = est), passant par le centre des sondages */
export interface PtPlan { id: string; x: number; y: number; auto?: boolean }

/** Axe principal (direction de plus grande étendue) des points, en azimut dans [0, 180) ; 90 (est) si indéterminé */
export function axePrincipal(pts: PtPlan[]): number {
  const P = pts.filter((p) => !p.auto)
  if (P.length < 2) return 90
  const mx = P.reduce((a, p) => a + p.x, 0) / P.length, my = P.reduce((a, p) => a + p.y, 0) / P.length
  let sxx = 0, syy = 0, sxy = 0
  for (const p of P) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy }
  if (sxx + syy < 1e-9) return 90
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy) // angle depuis l'axe x (est), sens trigonométrique
  return normAz(90 - (th * 180) / Math.PI, true)
}

/** Azimut ramené dans [0, 360) (ou [0, 180) si demi = true, le profil n'ayant alors pas de sens) */
export const normAz = (a: number, demi = false) => { const m = demi ? 180 : 360; return +((((a % m) + m) % m).toFixed(6)) }

/** Abscisse le long du profil (m) depuis le centre : projection sur la direction az */
export const abscisse = (p: { x: number; y: number }, c: { x: number; y: number }, az: number) => { const r = (az * Math.PI) / 180; return (p.x - c.x) * Math.sin(r) + (p.y - c.y) * Math.cos(r) }

/** Centre des points positionnés (les points en grille automatique, sans coordonnées, n'en font pas partie) */
export function centre(pts: PtPlan[]) {
  const P = pts.filter((p) => !p.auto), Q = P.length ? P : pts
  return Q.length ? { x: Q.reduce((a, p) => a + p.x, 0) / Q.length, y: Q.reduce((a, p) => a + p.y, 0) / Q.length } : { x: 0, y: 0 }
}

/** Pivot du profil : milieu de l'emprise des points positionnés (c'est autour de lui que tourne le profil et que se mesurent les longueurs A et B) */
export function pivot(pts: PtPlan[]) {
  const P = pts.filter((p) => !p.auto); if (!P.length) return centre(pts)
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}

/** Longueur du profil de part et d'autre du pivot (m) : a côté A, b côté B ; null = jusqu'au sondage extrême */
export interface LimProfil { a: number | null; b: number | null }
/** Le point d'abscisse s (depuis le pivot) est-il entre A et B ? */
export const dansProfil = (s: number, lim: LimProfil | null | undefined) => !lim || ((lim.a === null || s >= -lim.a - 1e-6) && (lim.b === null || s <= lim.b + 1e-6))

/** Ordre des sondages le long du profil (du début A vers la fin B) ; ceux sans coordonnées restent à la fin, dans leur ordre actuel */
export function ordreProfil(pts: PtPlan[], az: number): string[] {
  const c = centre(pts)
  const pos = pts.filter((p) => !p.auto).map((p, i) => ({ id: p.id, s: abscisse(p, c, az), i }))
  pos.sort((a, b) => a.s - b.s || a.i - b.i)
  return [...pos.map((p) => p.id), ...pts.filter((p) => p.auto).map((p) => p.id)]
}

/** Positions les plus proches des vraies (moindres carrés) avec un écart minimal g entre voisines : régression isotone (PAVA) sur x[k] − k·g */
export function ecarter(x: number[], g: number, min?: number): number[] {
  const blocs: { s: number; n: number }[] = []
  x.forEach((v, k) => {
    blocs.push({ s: v - k * g, n: 1 })
    while (blocs.length > 1 && blocs[blocs.length - 2].s / blocs[blocs.length - 2].n > blocs[blocs.length - 1].s / blocs[blocs.length - 1].n) {
      const b = blocs.pop()!, a = blocs[blocs.length - 1]; a.s += b.s; a.n += b.n
    }
  })
  const out: number[] = []
  blocs.forEach((b) => { for (let i = 0; i < b.n; i++) out.push(b.s / b.n + out.length * g) })
  // limite gauche (ex. axe des cotes) : les premiers sondages repoussés vers la droite, l'écart minimal conservé
  if (min !== undefined) out.forEach((v, k) => { out[k] = Math.max(v, k ? out[k - 1] + g : min) })
  return out
}
