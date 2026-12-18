/** Placement des étiquettes de valeurs sur les profils : toujours collées à leur point, seul le côté change. */
export type Pt = [number, number]

/** le segment a-b traverse-t-il le rectangle [x0,y0,x1,y1] ? (Liang-Barsky) */
export function segDansBoite(a: Pt, b: Pt, x0: number, y0: number, x1: number, y1: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  let t0 = 0, t1 = 1
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]] as Pt[]) {
    if (p === 0) { if (q < 0) return false; continue }
    const r = q / p
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r } else { if (r < t0) return false; if (r < t1) t1 = r }
  }
  return true
}

/** écart entre le bord du symbole (rayon ~4 px) et l'étiquette */
export const ECART = 3

/** les 8 positions autour du point (coin haut-gauche de la boîte), par ordre de préférence :
 *  droite, gauche, puis les diagonales, puis dessus et dessous ; toutes à la même distance du point */
export function positions(px: number, py: number, w: number, h: number): Pt[] {
  const r = 4 + ECART, d = 2 + ECART
  return [
    [px + r, py - h / 2], [px - r - w, py - h / 2],
    [px + d, py - h - d], [px + d, py + d], [px - d - w, py - h - d], [px - d - w, py + d],
    [px - w / 2, py - h - r], [px - w / 2, py + r],
  ]
}

/**
 * Place une étiquette par point, toujours juste à côté de lui (une des 8 positions de `positions`).
 * On cherche d'abord une place libre (ni étiquette, ni courbe, ni symbole), puis on tolère de croiser une courbe
 * (le liseré garde la valeur lisible), puis un symbole ; en dernier recours, la position qui recouvre le moins
 * les autres étiquettes. Les points les plus serrés sont placés en premier pour leur laisser le choix.
 */
export function placer<T extends { px: number; py: number; t: string }>(items: T[], courbes: Pt[][], cadre: [number, number, number, number], fs = 10.5): (T & { x: number; y: number })[] {
  const pris: [number, number, number, number][] = []
  const segs: [Pt, Pt][] = courbes.flatMap((c) => c.slice(1).map((q, k) => [c[k], q] as [Pt, Pt]))
  const pts = courbes.flat()
  const dim = (it: T) => ({ w: it.t.length * fs * 0.58 + 3, h: fs + 2.5 })
  // ordre : les points qui ont le plus de voisins proches d'abord
  const voisins = items.map((a) => items.filter((b) => b !== a && Math.abs(a.px - b.px) < 60 && Math.abs(a.py - b.py) < 2.5 * fs).length)
  const ordre = items.map((_, n) => n).sort((a, b) => voisins[b] - voisins[a] || items[a].py - items[b].py)
  const res = new Map<number, T & { x: number; y: number }>()
  const essai = (it: T, seuil: number, chevauche: boolean) => {
    const { w, h } = dim(it), { px, py } = it
    let best: { x: number; y: number; sc: number } | null = null
    positions(px, py, w, h).forEach(([bx, by], k) => {
      // reste dans le cadre en glissant le long de son côté (sans s'éloigner du point)
      const x0 = Math.min(Math.max(bx, cadre[0]), cadre[2] - w), y0 = Math.min(Math.max(by, cadre[1]), cadre[3] - h)
      const x1 = x0 + w, y1 = y0 + h
      if (Math.abs(x0 - bx) > w / 2 || Math.abs(y0 - by) > h) return
      // jamais sur son propre point
      if (px > x0 - 2 && px < x1 + 2 && py > y0 - 2 && py < y1 + 2) return
      const rec = pris.reduce((s, [a, b, c, d]) => s + Math.max(0, Math.min(c, x1) - Math.max(a, x0)) * Math.max(0, Math.min(d, y1) - Math.max(b, y0)), 0)
      if (rec > 0 && !chevauche) return
      let sc = k * 0.01 + rec * 1000
      segs.forEach(([a, b]) => { if (segDansBoite(a, b, x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5)) sc += 1 })
      pts.forEach(([qx, qy]) => { if ((qx !== px || qy !== py) && qx > x0 - 3 && qx < x1 + 3 && qy > y0 - 3 && qy < y1 + 3) sc += 50 })
      if (!best || sc < best.sc) best = { x: x0, y: y0, sc }
    })
    const b = best as { x: number; y: number; sc: number } | null
    if (!b || b.sc >= seuil) return null
    pris.push([b.x, b.y, b.x + w, b.y + h])
    return { ...it, x: b.x + 1.5, y: b.y + fs * 0.85 + 1 }
  }
  for (const [seuil, chev] of [[1, false], [50, false], [Infinity, false], [Infinity, true]] as [number, boolean][])
    ordre.forEach((n) => { if (!res.has(n)) { const r = essai(items[n], seuil, chev); if (r) res.set(n, r) } })
  return [...res.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])
}
