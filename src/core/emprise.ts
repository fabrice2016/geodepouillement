import type { Emprise, Project } from './types'

/** Point (x, y) dans un polygone (règle pair-impair) ; coordonnées du plan, en mètres */
export function dansPolygone(x: number, y: number, pts: [number, number][]): boolean {
  let dedans = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans
  }
  return dedans
}

/** Aire du polygone (m², valeur absolue) */
export function aire(pts: [number, number][]): number {
  let a = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1])
  return Math.abs(a) / 2
}

/** Centre (moyenne des sommets) pour poser l'étiquette */
export const centre = (pts: [number, number][]): [number, number] => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]

/** Emprise qui contient le point (la plus petite si plusieurs se chevauchent) */
export function empriseDe(p: Project, x: number, y: number): Emprise | null {
  const c = (p.emprises ?? []).filter((e) => e.pts.length >= 3 && dansPolygone(x, y, e.pts))
  return c.length ? c.reduce((a, b) => (aire(b.pts) < aire(a.pts) ? b : a)) : null
}

/** Identifiants des sondages à rattacher à l'ouvrage de chaque emprise : { sondage : ouvrage }, seulement ceux qui changent */
export function rattachements(p: Project, pos: (id: string) => { x: number; y: number }): Record<string, string> {
  const r: Record<string, string> = {}
  for (const s of p.sondages) {
    const q = pos(s.id), e = empriseDe(p, q.x, q.y)
    if (e && e.grp && s.grp !== e.grp) r[s.id] = e.grp
  }
  return r
}
