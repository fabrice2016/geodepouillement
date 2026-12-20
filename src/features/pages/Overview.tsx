import * as React from 'react'
import { AlertTriangle, ArrowRight, CircleAlert, Database, FileUp, FlaskConical, Info, Layers, Ruler, SquarePlus, Table2, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Kpi, TextInput } from '@/components/common'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TRACKS, TEST } from '@/core/catalog'
import { countRows, groupsOf, depthMax } from '@/core/calc'
import { loadDemo, loadDemoCavites, newProject, openProjectFile } from '@/lib/actions'
import { qcOf, useQc } from '@/lib/useQc'
import { RefPlanButton } from './RefPlanDialog'
import { GeorisquesButton } from '@/features/georisques/GeorisquesReport'
import { actions, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { QcItem } from '@/core/qc'
import { ProgressCard } from './Progress'

export function Overview() {
  const project = useProject((s) => s.project)
  const setPage = useUI((s) => s.setPage)
  const fileRef = React.useRef<HTMLInputElement>(null)

  if (!project.sondages.length) {
    return (
      <div className="mx-auto max-w-4xl space-y-8 p-6 md:p-10">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bienvenue dans GéoDépouillement</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">Dépouillez vos essais géotechniques, construisez la coupe lithologique et obtenez la synthèse par couche. Le projet est conservé dans ce navigateur ; exportez-le en <b>.json</b> pour le sauvegarder.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <StartCard icon={<FlaskConical />} title="Explorer avec la démonstration" desc="20 sondages, 5 ouvrages, pressiomètre, CPT, SPT, laboratoire…" action="Charger l’exemple" onClick={loadDemo} primary />
          <StartCard icon={<FileUp />} title="Ouvrir un projet" desc="Reprenez un fichier .json exporté depuis GéoDépouillement." action="Choisir un fichier" onClick={() => fileRef.current?.click()} />
          <StartCard icon={<SquarePlus />} title="Partir de zéro" desc="Créez vos sondages et strates, ou importez des relevés CSV." action="Nouveau projet" onClick={() => { newProject() }} />
        </div>
        <p className="-mt-4 text-sm text-muted-foreground">Pour tester la détection de cavités sur les paramètres de forage : <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={loadDemoCavites}>charger 5 forages MWD synthétiques avec vides</button>.</p>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) openProjectFile(f); e.target.value = '' }} />
        <Card>
          <CardHeader><CardTitle className="text-base">La démarche en 4 étapes</CardTitle><CardDescription>Le menu de gauche suit le même ordre.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-4">
            {[
              ['1', 'Sondages & strates', 'Couches du projet, implantation, nappe et stratigraphie de chaque sondage.', 'sondages'],
              ['2', 'Essais', 'Dépouillez les courbes (pressiomètre, CPT, SPT, MWD, labo) ou saisissez les mesures.', 'bruts'],
              ['3', 'Analyse', 'Coupe lithologique, profils, iso-valeurs et synthèse par couche.', 'coupe'],
              ['4', 'Livrables', 'Coupes imprimables PDF/SVG, classeur Excel, CSV.', 'print'],
            ].map(([n, t, d, p]) => (
              <button key={n} onClick={() => setPage(p as any)} className="group flex h-full flex-col items-start justify-start rounded-lg border p-4 text-left transition hover:border-primary/40 hover:bg-accent/50">
                <div className="mb-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{n}</div>
                <div className="font-medium">{t}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{d}</div>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
    )
  }
  return <Dashboard />
}

function StartCard({ icon, title, desc, action, onClick, primary }: { icon: React.ReactNode; title: string; desc: string; action: string; onClick: () => void; primary?: boolean }) {
  return (
    <Card className={cn('flex flex-col', primary && 'border-primary/40 ring-1 ring-primary/20')}>
      <CardHeader className="pb-2"><div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-4.5">{icon}</div><CardTitle className="text-base">{title}</CardTitle><CardDescription>{desc}</CardDescription></CardHeader>
      <CardContent className="mt-auto pt-2"><Button variant={primary ? 'default' : 'outline'} onClick={onClick} className="w-full">{action}</Button></CardContent>
    </Card>
  )
}

const SEV = {
  err: { icon: CircleAlert, label: 'Erreur', cls: 'text-destructive', badge: 'destructive' as const },
  warn: { icon: AlertTriangle, label: 'Avertissement', cls: 'text-warning', badge: 'warning' as const },
  info: { icon: Info, label: 'Information', cls: 'text-muted-foreground', badge: 'secondary' as const },
}

function Dashboard() {
  const project = useProject((s) => s.project)
  const setPage = useUI((s) => s.setPage)
  const qc = useQc()
  const [sev, setSev] = React.useState<'all' | 'err' | 'warn' | 'info'>(() => (qcOf(useProject.getState().project).some((q) => q.sev !== 'info') ? 'all' : 'info'))
  const nb = { err: qc.filter((q) => q.sev === 'err').length, warn: qc.filter((q) => q.sev === 'warn').length, info: qc.filter((q) => q.sev === 'info').length }
  const nRows = project.sondages.reduce((n, s) => n + countRows(s), 0)
  const nTests = new Set(project.sondages.flatMap((s) => Object.keys(s.data))).size
  const shown = qc.filter((q) => sev === 'all' || q.sev === sev)
  const open = (q: QcItem) => { if (q.sdId) useProject.getState().setActive(q.sdId); if (q.test) useUI.getState().set({ mesuresTest: q.test }); setPage(q.go) }

  return (
    <div className="space-y-6 p-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1 max-w-xl"><label className="mb-1 block text-xs font-medium text-muted-foreground">Nom du projet</label>
          <TextInput className="h-10 border-input bg-card text-lg font-semibold" value={project.name} onCommit={(v) => actions.setName(v || 'Projet')} ariaLabel="Nom du projet" /></div>
        <div className="flex flex-wrap items-center gap-2"><GeorisquesButton /><Button variant="outline" onClick={() => setPage('synthese')}>Voir la synthèse <ArrowRight /></Button></div>
      </div>

      <ProgressCard project={project} qc={qc} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Sondages" value={project.sondages.length} hint={`${groupsOf(project).length} groupe(s) / ouvrage(s)`} icon={<Ruler />} />
        <Kpi label="Couches" value={project.layers.length} hint={`${project.sondages.reduce((n, s) => n + s.strata.length, 0)} strates`} icon={<Layers />} />
        <Kpi label="Mesures" value={nRows.toLocaleString('fr-FR')} hint={`${nTests} types d’essais`} icon={<Table2 />} />
        <Kpi label="Profondeur max." value={`${Math.max(0, ...project.sondages.map(depthMax)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m`} icon={<Database />} />
        <Kpi label="Contrôles" value={nb.err + nb.warn === 0 ? 'OK' : nb.err + nb.warn} tone={nb.err ? 'err' : nb.warn ? 'warn' : 'ok'} hint={`${nb.err} erreur(s) · ${nb.warn} avertissement(s) · ${nb.info} info(s)`} icon={<ShieldCheck />} />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
            <div><CardTitle className="text-base">Complétude des données</CardTitle><CardDescription>Nombre de mesures par sondage et par famille d’essais. Cliquez une ligne pour ouvrir le sondage.</CardDescription></div>
          </CardHeader>
          <CardContent><Completeness /></CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader className="space-y-3">
            <div className="flex items-start justify-between gap-2"><div><CardTitle className="text-base">Contrôles qualité</CardTitle><CardDescription>Strates, nappe, implantation, valeurs extrêmes, plan de référence.</CardDescription></div><RefPlanButton /></div>
            <ToggleGroup type="single" value={sev} onValueChange={(v) => v && setSev(v as any)} className="w-fit">
              <ToggleGroupItem value="all">Tous {qc.length}</ToggleGroupItem>
              <ToggleGroupItem value="err">Erreurs {nb.err}</ToggleGroupItem>
              <ToggleGroupItem value="warn">Avert. {nb.warn}</ToggleGroupItem>
              <ToggleGroupItem value="info">Infos {nb.info}</ToggleGroupItem>
            </ToggleGroup>
          </CardHeader>
          <CardContent>
            {shown.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-4 text-sm text-success"><ShieldCheck className="h-4 w-4" /> Aucun point à signaler.</div>
            ) : (
              <>
              {qc.some((q) => /chevauchement|vide de/.test(q.msg)) && <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs"><span>Chevauchements et vides entre strates détectés.</span><Button size="sm" variant="outline" onClick={() => { const n = actions.fixStrata(); toast.success(n ? `${n} limite(s) recollée(s) (annulable avec Ctrl+Z)` : 'Rien à corriger') }}>Recoller les strates</Button></div>}
              <ul className="max-h-[420px] divide-y overflow-y-auto scroll-thin rounded-lg border">
                {shown.slice(0, 200).map((q, i) => {
                  const S = SEV[q.sev]
                  const I = S.icon
                  return (
                    <li key={i}>
                      <button onClick={() => open(q)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm transition hover:bg-accent/60">
                        <I className={cn('mt-0.5 h-4 w-4 shrink-0', S.cls)} />
                        <span className="min-w-0 flex-1"><b className="font-medium">{q.sdName}</b> <span className="text-muted-foreground">— {q.msg}</span></span>
                        <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Completeness() {
  const project = useProject((s) => s.project)
  const setPage = useUI((s) => s.setPage)
  const fams = TRACKS
  const counts = (sd: (typeof project.sondages)[number]) => {
    const c: Record<string, number> = {}
    for (const [k, rows] of Object.entries(sd.data)) { const tr = TEST[k]?.track; if (tr) c[tr] = (c[tr] || 0) + rows.length }
    return c
  }
  // détail par essai : une petite ligne par type d'essai de la famille (nom, nombre de mesures)
  const detail = (sd: (typeof project.sondages)[number], tr: string) => Object.entries(sd.data).filter(([k, rows]) => TEST[k]?.track === tr && rows.length).map(([k, rows]) => ({ k, l: TEST[k]?.label ?? k, t: TEST[k]?.title ?? k, n: rows.length })).sort((a, b) => b.n - a.n)
  const usedFams = fams.filter((f) => project.sondages.some((s) => counts(s)[f.key]))
  const max = Math.max(1, ...project.sondages.flatMap((s) => Object.values(counts(s))))
  return (
    <div className="max-h-[460px] overflow-auto scroll-thin rounded-lg border">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card"><TableRow>
          <TableHead>Sondage</TableHead><TableHead>Groupe</TableHead><TableHead className="text-right">Strates</TableHead>
          {usedFams.map((f) => <TableHead key={f.key} className="text-center" title={f.menu}><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: f.col }} /><span className="whitespace-nowrap">{f.title}</span></span></TableHead>)}
        </TableRow></TableHeader>
        <TableBody>
          {project.sondages.map((sd) => {
            const c = counts(sd)
            return (
              <TableRow key={sd.id} className="cursor-pointer" onClick={() => { useProject.getState().setActive(sd.id); setPage('mesures') }}>
                <TableCell className="whitespace-nowrap font-medium">{sd.name}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{sd.grp ?? '—'}</TableCell>
                <TableCell className="text-right num">{sd.strata.length || <Badge variant="warning">0</Badge>}</TableCell>
                {usedFams.map((f) => (
                  <TableCell key={f.key} className="py-1.5 align-middle">
                    {c[f.key] ? <div className="mx-auto flex w-fit min-w-[7.5rem] flex-col gap-0.5">{detail(sd, f.key).map((q) => (
                      <span key={q.k} title={`${q.t} : ${q.n} mesure(s)`} className="flex items-center justify-between gap-2 rounded px-1.5 py-px text-[11px] leading-4" style={{ background: `color-mix(in srgb, ${f.col} ${Math.round(12 + 40 * Math.min(1, q.n / max))}%, transparent)` }}>
                        <span className="max-w-[9rem] truncate">{q.l}</span><span className="font-medium tabular-nums">{q.n}</span>
                      </span>))}</div> : <div className="text-center text-muted-foreground/40">·</div>}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
