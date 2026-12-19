import * as React from 'react'
import { engine } from '@/core/raw/api'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'

interface Fig { l: string; w?: number; h?: number; d?: string }
const api = () => engine.coupeApi as { CP_FIGS: Record<string, Fig>; cpAutoFig: (n: string) => string | null }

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
  const key = [...new Set(layerIds)].sort().join('|')
  return React.useMemo(() => {
    const { CP_FIGS, cpAutoFig } = api(), of: Record<string, string> = {}
    for (const id of key ? key.split('|') : []) {
      const lc = lit?.[id]
      let f = lc?.fig
      if (f === 'none') continue
      if (!f) f = cpAutoFig(lc?.name || layers.find((l) => l.id === id)?.name || '') ?? ''
      if (f && CP_FIGS[f]?.d) of[id] = f
    }
    const pid = (id: string) => `fg${uid}-${id.replace(/[^\w-]/g, '_')}`
    const defs = (
      <defs>
        {Object.entries(of).map(([id, f]) => { const F = CP_FIGS[f]
          return <pattern key={id} id={pid(id)} width={F.w} height={F.h} patternUnits="userSpaceOnUse" patternTransform={`scale(${k})`} dangerouslySetInnerHTML={{ __html: F.d! }} /> })}
      </defs>
    )
    return { defs, fill: (id: string) => (of[id] ? `url(#${pid(id)})` : undefined), has: (id: string) => !!of[id] }
  }, [key, lit, layers, k, uid])
}
