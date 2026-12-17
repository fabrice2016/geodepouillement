import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ETAT, GTR_NOM, gtrHasIc, gtrOf } from './gtr'
import { useProject } from '@/store/project'
import { depOf } from '@/core/raw/api'
import { cn, fmtNum } from '@/lib/utils'
import { AlertTriangle } from 'lucide-react'

const LV = { ok: ['Possible', 'text-success border-success/40 bg-success/10'], cond: ['Sous conditions', 'text-warning border-warning/40 bg-warning/10'], no: ['Déconseillé', 'text-destructive border-destructive/40 bg-destructive/10'], na: ['Non précisé', 'text-muted-foreground bg-muted'] } as const

/** Classification GTR 2024 d'un essai de granulométrie : classe de nature, état hydrique, usages, couche de forme et plate-forme */
export function GtrCard({ id }: { id: string }) {
  const project = useProject((s) => s.project)
  const e = depOf(project).essais.find((x) => x.id === id)
  const G = e ? gtrOf(project, e) : null
  if (!G) return null
  const { K } = G
  const inputs: [string, string][] = [
    ['< 63 µm', G.p63 != null ? fmtNum(G.p63, 0) + ' %' : '—'], ['< 2 mm', G.p2m != null ? fmtNum(G.p2m, 0) + ' %' : '—'],
    ['Dmax', G.dmax != null ? fmtNum(G.dmax, G.dmax < 10 ? 1 : 0) + ' mm' : '—'], ['Cu', G.cu != null ? fmtNum(G.cu, 1) : '—'],
    ['IP', G.ip != null ? `${fmtNum(G.ip, 1)} (à ${fmtNum(G.ipZ, 2)} m)` : '—'], ['VBS', G.vbs != null ? fmtNum(G.vbs, 2) : '—'],
  ]
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">Classification GTR 2024 <span className="font-normal text-muted-foreground">· fascicule 2, annexe 1</span></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-20 min-w-24 items-center justify-center rounded-xl border-2 border-primary/50 bg-primary/10 px-4 text-3xl font-bold">{K.cls === 'VC' && K.sub?.startsWith('VC') ? K.sub : <>{K.cls ?? '?'}{K.sub ? ` · ${K.sub}` : ''}</>}</div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="font-medium">{GTR_NOM[K.cls ?? ''] ?? K.other ?? 'Classe à préciser'}</div>
            {e && typeof e.par.clsPv === 'string' && e.par.clsPv && <p className="text-xs text-muted-foreground">Classe indiquée sur le PV du laboratoire : <b className="text-foreground">{e.par.clsPv}</b></p>}
            <div className="flex flex-wrap gap-1.5">{inputs.map(([l, v]) => <Badge key={l} variant="outline" className="gap-1 font-normal">{l} <b>{v}</b></Badge>)}</div>
            {K.miss && <div className="flex items-start gap-2 text-sm font-medium text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />À renseigner : {K.miss.join(', ')}{/VBS/.test(K.miss[0]) ? ' (champ « VBS » dans les paramètres de l’essai)' : ''}</div>}
            {G.layer && <p className="text-xs text-muted-foreground">Couche : {G.layer.name}, de {fmtNum(G.layer.top)} à {fmtNum(G.layer.base)} m ({fmtNum(G.layer.base - G.layer.top)} m d’épaisseur)</p>}
          </div>
        </div>
        {G.use && (
          <>
            <p className="text-sm">{G.etat ? <>État hydrique indicatif : <b>{ETAT[G.etat]}</b> <span className="text-muted-foreground">(Ic = {fmtNum(G.ic, 2)}, w mesurée à {fmtNum(G.wZ, 2)} m)</span></> : <span className="text-muted-foreground">{gtrHasIc(K.cls ?? '') ? 'État hydrique : ajouter un Atterberg et une teneur en eau proches (±1,5 m), ou IPI / w sur wOPN.' : 'État hydrique : IPI ou w sur wOPN requis (Ic non défini pour cette classe).'}</span>}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {([['Remblai', G.use.rem], ['Couche de forme (CDF)', G.use.cdf]] as const).map(([n, v]) => <div key={n} className="rounded-lg border p-3"><div className="mb-1 flex items-center gap-2 text-sm font-semibold">{n}<span className={cn('rounded-full border px-2 py-0.5 text-xs font-medium', LV[v[0]][1])}>{LV[v[0]][0]}</span></div><p className="text-xs text-muted-foreground">{v[1]}</p></div>)}
            </div>
            {G.meteo && (
              <div>
                <div className="mb-1.5 text-sm font-semibold">Couche de forme selon la météo <span className="font-normal text-muted-foreground">(annexe 3 · code GWTS)</span></div>
                <div className="grid gap-2 sm:grid-cols-3">{['Pluie forte (++)', 'Pluie faible (+)', 'Pas de pluie (= ou −)'].map((h, i) => { const c = G.meteo!.cells[i]; return <div key={h} className={cn('rounded-lg border p-3', LV[c.v][1])}><div className="text-xs font-medium text-foreground/80">{h}</div><div className="mt-1 font-semibold text-foreground">{c.t}</div>{c.c && <div className="num mt-0.5 text-xs text-muted-foreground">code {c.c}</div>}</div> })}</div>
                {G.meteo.note && <p className="mt-1.5 text-xs text-muted-foreground">{G.meteo.note}</p>}
              </div>
            )}
          </>
        )}
        {G.plat && (
          <div>
            <div className="mb-1 text-sm font-semibold">Plate-forme : PST, arase et épaisseur <span className="font-normal text-muted-foreground">(fascicule 1, § 4.3)</span></div>
            <p className="mb-2 text-sm">{G.plat.why}</p>
            {G.plat.rows.length > 0 && <div className="overflow-hidden rounded-lg border"><Table><TableHeader><TableRow><TableHead>Cas de PST</TableHead><TableHead>Classe d’arase</TableHead><TableHead>PF2</TableHead><TableHead>PF2qs</TableHead></TableRow></TableHeader><TableBody>{G.plat.rows.map((r, i) => <TableRow key={i}>{r.map((c, j) => <TableCell key={j} className={j === 0 ? 'font-medium' : ''}>{c}</TableCell>)}</TableRow>)}</TableBody></Table></div>}
            <p className="mt-2 text-xs text-muted-foreground">Traité (chaux, liants) : au moins PST3, arase ≥ 35 MPa à court terme. * si le sol de la PST a les caractéristiques d’un matériau de couche de forme (étude). Trafic de chantier élevé : majorer de 10 à 20 cm. Contexte, drainage et nappe à confirmer.</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
