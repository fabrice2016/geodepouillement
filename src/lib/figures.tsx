import * as React from 'react'
import { engine } from '@/core/raw/api'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cleFormation } from '@/core/affichage'

interface Fig { l: string; w?: number; h?: number; d?: string }
const api = () => engine.coupeApi as { CP_FIGS: Record<string, Fig>; cpAutoFig: (n: string) => string | null }

/** Clé du figuré d'une lithologie : choisi dans les coupes imprimables, sinon déduit du nom ; '' = aucun */
export function figKeyOf(lit: Record<string, { name?: string; fig?: string }> | undefined, layers: { id: string; name: string }[], id: string): string {
  const { CP_FIGS, cpAutoFig } = api(), lc = lit?.[id]
  let f = lc?.fig
  if (f === 'none') return ''
  if (!f) f = cpAutoFig(lc?.name || layers.find((l) => l.id === id)?.name || '') ?? ''
  return f && CP_FIGS[f]?.d ? f : ''
}

/** Couche dont le figuré s'applique : en mode Stratigraphie, la première couche de la formation (une formation = un figuré) */
export function figRepId(layers: { id: string; name: string; form?: string }[], id: string, strat: boolean): string {
  if (!strat) return id
  const l = layers.find((x) => x.id === id); if (!l) return id
  const k = cleFormation(l); return layers.find((x) => cleFormation(x) === k)?.id ?? id
}

/** Clé du figuré d'une couche telle qu'affichée (couches du projet, jamais les couches renommées pour l'affichage) */
export function useFigKey(): (id: string) => string {
  const lit = useUI((s) => s.cp.lit)
  const layers = useProject((s) => s.project.layers)
  const strat = useUI((s) => (s.nomCouche ?? 'strat') === 'strat')
  return React.useCallback((id: string) => figKeyOf(lit, layers, figRepId(layers, id, strat)), [lit, layers, strat])
}

/** Motif d'un figuré en niveaux de gris pour la 3D : `a` = encre (0 à 255) sur w × h pixels, R pixels par millimètre de motif */
export interface FigMask { w: number; h: number; R: number; a: Uint8Array }
const maskCache = new Map<string, Promise<FigMask | null>>()
export function figMask(key: string, R = 12): Promise<FigMask | null> {
  const ck = key + '@' + R
  let p = maskCache.get(ck)
  if (!p) {
    p = (async () => {
      const F = api().CP_FIGS[key]
      if (!F?.d || typeof document === 'undefined') return null
      const w = Math.max(2, Math.round(F.w! * R)), h = Math.max(2, Math.round(F.h! * R))
      const body = F.d.replace(/stroke-width="([\d.]+)"/g, (_m, v) => `stroke-width="${Math.max(0.3, Number(v) * 1.8)}"`) // traits épaissis : la paroi 3D est vue de loin
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${F.w} ${F.h}"><rect width="${F.w}" height="${F.h}" fill="#fff"/>${body}</svg>`
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      try { await img.decode() } catch { return null }
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const g = c.getContext('2d'); if (!g) return null
      g.drawImage(img, 0, 0, w, h)
      const px = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h)
      for (let i = 0; i < w * h; i++) a[i] = 255 - Math.round(px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11)
      return { w, h, R, a }
    })()
    maskCache.set(ck, p)
  }
  return p
}

/**
 * Figurés géologiques des vues à l'écran (coupes entre sondages, coupe de terrassement, profils).
 * Le figuré d'une lithologie est celui choisi dans les coupes imprimables, sinon celui déduit de son nom.
 * Renvoie les motifs à poser dans le SVG (`defs`) et `fill(layerId)` : le remplissage du motif seul (fond transparent),
 * à dessiner par-dessus la forme colorée ; `undefined` quand la lithologie n'a pas de figuré.
 * `k` : pixels par millimètre du motif.
 */
export function useFigs(layerIds: Iterable<string>, k = 2.4) {
  const uid = React.useId().replace(/[^\w-]/g, '')
  const lit = useUI((s) => s.cp.lit)
  const layers = useProject((s) => s.project.layers)
  const strat = useUI((s) => (s.nomCouche ?? 'strat') === 'strat')
  const key = [...new Set(layerIds)].sort().join('|')
  return React.useMemo(() => {
    const { CP_FIGS } = api(), of: Record<string, string> = {}
    // mode Stratigraphie : toutes les couches d'une formation prennent le figuré de sa première couche
    for (const id of key ? key.split('|') : []) { const f = figKeyOf(lit, layers, figRepId(layers, id, strat)); if (f) of[id] = f }
    const pid = (id: string) => `fg${uid}-${id.replace(/[^\w-]/g, '_')}`
    const defs = (
      <defs>
        {Object.entries(of).map(([id, f]) => { const F = CP_FIGS[f]
          return <pattern key={id} id={pid(id)} width={F.w} height={F.h} patternUnits="userSpaceOnUse" patternTransform={`scale(${k})`} dangerouslySetInnerHTML={{ __html: F.d! }} /> })}
      </defs>
    )
    return { defs, fill: (id: string) => (of[id] ? `url(#${pid(id)})` : undefined), has: (id: string) => !!of[id] }
  }, [key, lit, layers, k, uid, strat])
}
