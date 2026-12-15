import { groupsOf } from './calc'
import { ok } from './geocore'
import { fromLonLat, isGeoref } from '@/lib/geo'
import type { Project, Sondage } from './types'

/** Grille d'implantation automatique (m) : un ouvrage par rangée, 6 sondages par ligne, ceux sans groupe à la suite */
export function gridPos(p: Project, sd: Sondage) {
  const grps = groupsOf(p)
  const gi = sd.grp ? grps.indexOf(sd.grp) : grps.length
  const k = p.sondages.filter((s) => (s.grp ? grps.indexOf(s.grp) : grps.length) === gi).indexOf(sd)
  return { x: (k % 6) * 25, y: gi * 30 + Math.floor(k / 6) * 20 }
}

export interface Placement { n: number; crs?: string; erreur?: string }

/**
 * Place les sondages sans coordonnées autour d'un point (longitude, latitude WGS84) : la grille automatique est recentrée sur le point.
 * Les sondages déjà coordonnés ne bougent pas. Sans repère géoréférencé, passe en Lambert-93 (seulement si aucun sondage n'a de coordonnée).
 */
export function placerAutour(d: Project, lon: number, lat: number): Placement {
  const sans = d.sondages.filter((s) => !(ok(s.x) && ok(s.y)))
  if (!sans.length) return { n: 0 }
  let crsChange: string | undefined
  if (!isGeoref(d.crs)) {
    if (d.sondages.some((s) => ok(s.x) || ok(s.y))) return { n: 0, erreur: 'Des sondages ont des coordonnées en repère local : choisissez d’abord un repère géoréférencé (Lambert-93, CC…) avec conversion.' }
    d.crs = crsChange = 'lambert93'
  }
  const c = fromLonLat(d.crs, lon, lat)
  if (!c) return { n: 0, erreur: 'Repère de coordonnées non géoréférençable.' }
  const g = sans.map((s) => gridPos(d, s))
  const mx = g.reduce((a, q) => a + q.x, 0) / g.length, my = g.reduce((a, q) => a + q.y, 0) / g.length
  sans.forEach((s, i) => {
    const dx = g[i].x - mx, dy = g[i].y - my
    if (d.crs === 'wgs84') { s.x = +(lon + dx / (111320 * Math.cos((lat * Math.PI) / 180))).toFixed(7); s.y = +(lat + dy / 110540).toFixed(7) }
    else { s.x = +(c[0] + dx).toFixed(2); s.y = +(c[1] + dy).toFixed(2) }
  })
  return { n: sans.length, crs: crsChange }
}
