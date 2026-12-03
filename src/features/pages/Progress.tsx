import { ArrowRight, Check, CircleDashed, CircleDot } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ok } from '@/core/geocore'
import { countRows } from '@/core/calc'
import { depOf } from '@/core/raw/api'
import type { Project } from '@/core/types'
import type { QcItem } from '@/core/qc'
import type { Page } from '@/store/ui'
import { useUI } from '@/store/ui'
import { cn } from '@/lib/utils'

type State = 'done' | 'partial' | 'todo'
interface Step { n: number; title: string; page: Page; state: State; detail: string; todo?: string; ratio?: number }

const st = (done: number, total: number): State => (total > 0 && done >= total ? 'done' : done > 0 ? 'partial' : 'todo')

/** Étapes de la démarche, calculées à partir du projet */
export function stepsOf(p: Project, qc: QcItem[]): Step[] {
  const sds = p.sondages, N = sds.length
  const nXY = sds.filter((s) => ok(s.x) && ok(s.y)).length
  const nZt = sds.filter((s) => ok(s.zt)).length
  const nStr = sds.filter((s) => s.strata.length > 0).length
  const nNap = sds.filter((s) => ok(s.nappe)).length
  const es = depOf(p).essais
  const nRet = es.filter((e) => e.statut === 'retenu').length
  const nRev = es.filter((e) => e.statut === 'revoir').length
  const nRows = sds.reduce((n, s) => n + countRows(s), 0)
  const withRows = sds.filter((s) => countRows(s) > 0).length
  const nErr = qc.filter((q) => q.sev === 'err').length, nWarn = qc.filter((q) => q.sev === 'warn').length
  return [
    { n: 1, title: 'Référentiel', page: 'referentiel', state: p.layers.length ? 'done' : 'todo', detail: `${p.layers.length} couche(s)`, todo: p.layers.length ? undefined : 'Définir les lithologies' },
    { n: 2, title: 'Sondages & strates', page: 'sondages', state: N ? st(nStr, N) : 'todo', ratio: N ? nStr / N : 0, detail: N ? `${nStr}/${N} avec strates · nappe ${nNap}/${N}` : 'aucun sondage', todo: !N ? 'Créer les sondages' : nStr < N ? `${N - nStr} sondage(s) sans strate` : undefined },
    { n: 3, title: 'Implantation', page: 'plan', state: N ? st(Math.min(nXY, nZt), N) : 'todo', ratio: N ? Math.min(nXY, nZt) / N : 0, detail: `X/Y ${nXY}/${N} · cote de tête ${nZt}/${N}`, todo: N && nXY < N ? `${N - nXY} sondage(s) en position automatique` : N && nZt < N ? `${N - nZt} cote(s) de tête manquante(s)` : undefined },
    { n: 4, title: 'Essais', page: es.length ? 'bruts' : 'mesures', state: !nRows && !es.length ? 'todo' : nRev ? 'partial' : st(withRows, N), ratio: N ? withRows / N : 0, detail: es.length ? `${nRet}/${es.length} essai(s) brut(s) retenu(s) · ${nRows.toLocaleString('fr-FR')} mesures` : `${nRows.toLocaleString('fr-FR')} mesures`, todo: nRev ? `${nRev} essai(s) à revoir` : N && withRows < N ? `${N - withRows} sondage(s) sans mesure` : undefined },
    { n: 5, title: 'Contrôles', page: 'apercu', state: !N ? 'todo' : nErr ? 'todo' : nWarn ? 'partial' : 'done', detail: nErr + nWarn ? `${nErr} erreur(s) · ${nWarn} avertissement(s)` : 'aucun point bloquant', todo: nErr ? 'Corriger les erreurs ci-dessous' : nWarn ? 'Vérifier les avertissements' : undefined },
    { n: 6, title: 'Analyse & synthèse', page: 'synthese', state: nRows && nStr ? 'done' : 'todo', detail: 'coupe, profils, iso-valeurs, statistiques par couche' },
    { n: 7, title: 'Livrables', page: 'print', state: nRows && nStr ? 'partial' : 'todo', detail: 'coupes imprimables PDF/SVG, Excel, CSV' },
  ]
}

const ICON = { done: Check, partial: CircleDot, todo: CircleDashed }

export function ProgressCard({ project, qc }: { project: Project; qc: QcItem[] }) {
  const setPage = useUI((s) => s.setPage)
  const steps = stepsOf(project, qc)
  const next = steps.find((s) => s.todo && s.state !== 'done') ?? steps.find((s) => s.state !== 'done')
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0 pb-3">
        <div><CardTitle className="text-base">Avancement du dépouillement</CardTitle><CardDescription>La démarche, dans l’ordre du menu. Cliquez une étape pour l’ouvrir.</CardDescription></div>
        {next && <button onClick={() => setPage(next.page === 'apercu' ? 'sondages' : next.page)} className="flex shrink-0 items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-left text-xs hover:bg-primary/10">
          <span><span className="block text-muted-foreground">Étape suivante</span><b className="font-medium text-primary">{next.n}. {next.title}{next.todo ? ` — ${next.todo}` : ''}</b></span><ArrowRight className="h-3.5 w-3.5 text-primary" /></button>}
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
          {steps.map((s) => {
            const I = ICON[s.state]
            return (
              <li key={s.n}>
                <button onClick={() => setPage(s.page)} className={cn('group flex h-full w-full flex-col gap-1 rounded-lg border p-3 text-left transition hover:border-primary/40 hover:bg-accent/50', next?.n === s.n && 'border-primary/40 ring-1 ring-primary/20')}>
                  <span className="flex items-center gap-2">
                    <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', s.state === 'done' ? 'bg-success text-success-foreground' : s.state === 'partial' ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground')}>
                      {s.state === 'done' ? <Check className="h-3 w-3" /> : s.n}
                    </span>
                    <span className="truncate text-sm font-medium">{s.title}</span>
                    <I className={cn('ml-auto h-3.5 w-3.5 shrink-0', s.state === 'done' ? 'text-success' : s.state === 'partial' ? 'text-warning' : 'text-muted-foreground/50')} />
                  </span>
                  <span className="text-xs text-muted-foreground">{s.detail}</span>
                  {s.ratio !== undefined && <span className="mt-auto h-1 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full', s.state === 'done' ? 'bg-success' : 'bg-warning')} style={{ width: `${Math.round(s.ratio * 100)}%` }} /></span>}
                  {s.todo && <span className="text-xs font-medium text-warning">{s.todo}</span>}
                </button>
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
