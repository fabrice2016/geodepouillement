import * as React from 'react'
import { ArrowRight, FlaskConical, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common'
import { CAT, STATUTS, depOf, headline, rowsFor, type Essai } from '@/core/raw/api'
import { SingleView } from '@/features/pages/Coupe'
import { useProject } from '@/store/project'
import { cn, fmtNum } from '@/lib/utils'
import type { Project, Row } from '@/core/types'

const DOT = { retenu: 'bg-success', ecarte: 'bg-muted-foreground/40', revoir: 'bg-warning' } as const

/** Coupe d'un sondage avec TOUS ses essais bruts dépouillés (retenus et à revoir ; les écartés sont exclus) */
export function RawCoupe({ sdId, onOpen, onNew }: { sdId: string; onOpen: (id: string) => void; onNew: () => void }) {
  const project = useProject((s) => s.project)
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [hoverZ, setHoverZ] = React.useState<number | null>(null)
  const [selId, setSelId] = React.useState<string | null>(null)
  const sd = project.sondages.find((s) => s.id === sdId)
  const essais = depOf(project).essais.filter((e) => e.sd === sdId).sort((a, b) => a.z - b.z)

  const view = React.useMemo(() => {
    if (!sd) return null
    const data: Record<string, Row[]> = {}
    essais.filter((e) => e.statut !== 'ecarte').forEach((e) => {
      const dest = e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key
      try { (data[dest] ||= []).push(...(rowsFor(project, e) as Row[])) } catch { /* essai incomplet */ }
    })
    Object.values(data).forEach((r) => r.sort((a, b) => a.z - b.z))
    return { ...sd, data } as typeof sd
  }, [project, sd]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!sd || !view) return null
  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-lg font-semibold tracking-tight">Coupe des essais · {sd.name}</h1>
          <p className="text-sm text-muted-foreground">Lithologie, nappe et résultats dépouillés de chaque essai, par profondeur. Les essais écartés ne sont pas tracés.</p></div>
        <Button size="sm" onClick={onNew}><Plus /> Nouvel essai</Button>
      </div>
      {!essais.length ? (
        <EmptyState icon={<FlaskConical />} title="Aucun essai brut dans ce sondage" description="Créez un essai (bouton ci-dessus), collez vos relevés dans l’onglet Relevés, puis retenez-le. Pour les fichiers d’appareil et les PV PDF : menu Fichier → Importer des relevés.">
          <Button onClick={onNew}><Plus /> Nouvel essai</Button></EmptyState>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="overflow-auto rounded-xl border bg-background scroll-thin" style={{ maxHeight: '75vh' }}>
            <SingleView project={project as Project} sd={view} svgRef={svgRef} hoverZ={hoverZ} setHoverZ={setHoverZ} selId={selId} setSelId={setSelId} />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">Essais du sondage — cliquez pour dépouiller</div>
            {essais.map((e: Essai) => (
              <button key={e.id} onClick={() => onOpen(e.id)} className="flex w-full items-center gap-2.5 rounded-lg border bg-card px-3 py-2 text-left transition hover:border-primary/40 hover:bg-accent/50">
                <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT[e.statut])} title={STATUTS[e.statut]} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{CAT[e.key].short || CAT[e.key].label} <span className="font-normal text-muted-foreground">· {fmtNum(e.z)} m</span></span>
                  <span className="block truncate text-xs text-muted-foreground">{headline(project, e) || 'à dépouiller'}</span></span>
                {e.statut === 'revoir' && <Badge variant="warning" className="px-1.5 py-0">à revoir</Badge>}
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
