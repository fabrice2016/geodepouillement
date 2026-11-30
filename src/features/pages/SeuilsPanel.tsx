import * as React from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useUI } from '@/store/ui'
import { GD_STRIP, SEUIL_DEF, seuilGet } from '@/features/raw/seuils'
import { SEUILS_INTRO, SeuilsEditor } from '@/features/raw/SeuilsDialog'
import { fmtNum } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** Référentiel : seuils d'interprétation des paramètres (découpage en classes de compacité / consistance), tous essais confondus */
export function SeuilsPanel() {
  const prefs = useUI((s) => s.seuils)
  const kinds = Object.keys(SEUIL_DEF)
  const [k, setK] = React.useState(kinds[0])
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Card>
        <CardHeader><CardTitle className="text-base">Seuils d’interprétation des paramètres</CardTitle>
          <CardDescription>Ils découpent les profils en classes (bandes « Couches » des essais bruts, piste d’interprétation des coupes imprimables). Choisissez un essai pour le régler.</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {kinds.map((kind) => {
            const d = SEUIL_DEF[kind], g = seuilGet(prefs, kind), perso = prefs[kind]?.mode === 'perso' || !GD_STRIP[kind]
            return (
              <button key={kind} onClick={() => setK(kind)} className={cn('w-full rounded-lg border p-3 text-left transition hover:bg-accent/50', k === kind && 'border-primary/50 bg-primary/5 ring-1 ring-primary/20')}>
                <div className="flex items-center gap-2"><b className="text-sm font-medium">{d.l}</b>
                  {g.guide ? <Badge variant="secondary" className="ml-auto">Guide ISO 22476</Badge> : <Badge variant="outline" className="ml-auto">{perso && prefs[kind] ? 'Personnalisé' : 'Par défaut'}</Badge>}</div>
                <div className="mt-1 text-xs text-muted-foreground">Paramètre : <b className="font-medium text-foreground">{g.P.l}</b>{g.P.u ? ` (${g.P.u})` : ''}{g.guide ? ' · grille selon la lithologie, seuils ci-dessous hors lithologie reconnue' : ''}</div>
                <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px]">
                  {g.n.map((n, i) => (
                    <React.Fragment key={i}>
                      <span className="rounded bg-muted px-1.5 py-0.5">{n}</span>
                      {i < 3 && <span className="num text-muted-foreground">{g.t ? fmtNum(g.t[i], g.P.d) : 'auto'}</span>}
                    </React.Fragment>
                  ))}
                </div>
              </button>
            )
          })}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{SEUIL_DEF[k].l}</CardTitle><CardDescription>{SEUILS_INTRO}</CardDescription></CardHeader>
        <CardContent><SeuilsEditor key={k} kind={k} /></CardContent>
      </Card>
    </div>
  )
}
