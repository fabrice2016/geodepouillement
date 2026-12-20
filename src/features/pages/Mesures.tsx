import { useShallow } from 'zustand/react/shallow'
import * as React from 'react'
import { ArrowDownUp, FileUp, Info, Plus, Ruler, Search, Table2, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { EmptyState, NumInput, useVirtual } from '@/components/common'
import { DepthChart, type Series } from '@/components/DepthChart'
import { CATALOG, TEST, fmtP, paramsOf, pv } from '@/core/catalog'
import { layerAt, ok } from '@/core/geocore'
import { useVisible } from '@/lib/useVisible'
import { actions } from '@/store/project'
import { useUI } from '@/store/ui'
import { GRID_HINT, gridKeyDown } from '@/lib/gridKeys'
import { cn } from '@/lib/utils'
import { ImportDialog } from './ImportDialog'
import { InvestigDialog } from './InvestigTable'


const ROW_H = 36
const COLORS = ['#2563eb', '#ea580c', '#16a34a', '#9333ea', '#dc2626', '#0891b2', '#ca8a04']

export function MesuresPage() {
  const { active, list } = useVisible()
  const [invOpen, setInvOpen] = React.useState(false)
  const { mesuresTest, set, setPage } = useUI(useShallow((s) => ({ mesuresTest: s.mesuresTest, set: s.set, setPage: s.setPage })))
  const [q, setQ] = React.useState('')
  const [onlyData, setOnlyData] = React.useState(true)
  const [importOpen, setImportOpen] = React.useState(false)
  const test = TEST[mesuresTest] ?? CATALOG[0]

  if (!active)
    return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<Ruler />} title="Aucun sondage" description="Créez un sondage pour saisir des mesures, ou importez directement un tableau : les sondages inconnus seront créés."><Button onClick={() => setPage('sondages')}>Créer un sondage</Button><Button variant="outline" onClick={() => setImportOpen(true)}><FileUp /> Importer des mesures</Button></EmptyState><ImportDialog open={importOpen} onOpenChange={setImportOpen} defaultTest={test.key} /></div>

  const count = (k: string) => active.data[k]?.length ?? 0
  const matches = (t: (typeof CATALOG)[number]) => (!q || (t.label + ' ' + t.key + ' ' + t.group).toLowerCase().includes(q.toLowerCase())) && (!onlyData || count(t.key) > 0)

  return (
    <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-b bg-card/40 md:border-b-0 md:border-r">
        <div className="space-y-2 p-3">
          <Button size="sm" variant="outline" className="w-full" onClick={() => setInvOpen(true)}><Table2 /> Tableau des investigations</Button>
          <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="h-9 pl-8" placeholder="Chercher un essai…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un essai" /></div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={onlyData} onCheckedChange={setOnlyData} /> Seulement avec données</label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto scroll-thin px-2 pb-3 max-h-56 md:max-h-none">
          {(['insitu', 'labo'] as const).map((tab) => {
            const groups = [...new Set(CATALOG.filter((t) => t.tab === tab).map((t) => t.group))]
            return (
              <div key={tab} className="mb-3">
                <div className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{tab === 'insitu' ? 'En place' : 'Laboratoire'}</div>
                {groups.map((g) => {
                  const ts = CATALOG.filter((t) => t.tab === tab && t.group === g && matches(t))
                  if (!ts.length) return null
                  return (
                    <div key={g} className="mb-1.5">
                      <div className="px-2 py-0.5 text-xs text-muted-foreground">{g}</div>
                      {ts.map((t) => (
                        <button key={t.key} onClick={() => set({ mesuresTest: t.key })} className={cn('flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors', t.key === test.key ? 'bg-primary/10 font-medium text-primary' : 'hover:bg-accent', !count(t.key) && t.key !== test.key && 'text-muted-foreground')}>
                          <span className="truncate">{t.label}</span>
                          {count(t.key) > 0 && <Badge variant="secondary" className="ml-2 px-1.5 py-0 tabular-nums">{count(t.key)}</Badge>}
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </aside>
      <TestPanel key={active.id + test.key} sdId={active.id} testKey={test.key} onImport={() => setImportOpen(true)} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} defaultTest={test.key} />
      <InvestigDialog open={invOpen} onOpenChange={setInvOpen} list={list} />
    </div>
  )
}

function TestPanel({ sdId, testKey, onImport }: { sdId: string; testKey: string; onImport: () => void }) {
  const { project } = useVisible()
  const sd = project.sondages.find((s) => s.id === sdId)!
  const test = TEST[testKey]
  const rows = sd.data[testKey] ?? []
  const params = paramsOf(testKey)
  const derived = test.derived
  const [sel, setSel] = React.useState<Set<number>>(new Set())
  const [showDerived, setShowDerived] = React.useState(true)
  const v = useVirtual(rows.length, ROW_H)
  const tableRef = v.ref
  const nCols = test.cols.length

  // séries du graphique : paramètres tracés d'abord, sinon colonnes numériques
  const series: Series[] = React.useMemo(() => {
    const ps = params.filter((p) => !p.nostat && rows.some((r) => ok(pv(testKey, p, r, { proj: project, sd }))))
    const plotted = ps.filter((p) => p.plot)
    const pick = (plotted.length ? plotted : ps).slice(0, 5)
    return pick.map((p, i) => ({ id: p.id, param: p, testKey, color: p.color || COLORS[i % COLORS.length], continuous: !!test.cont }))
  }, [rows, project]) // eslint-disable-line react-hooks/exhaustive-deps

  // clavier façon tableur (Entrée, flèches, Tab, Échap, Ctrl+Entrée / Ctrl+Suppr / Ctrl+D)
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => gridKeyDown(e, {
    rowH: ROW_H,
    addRow: () => actions.addRow(sd.id, testKey),
    insertRow: (r) => { const a = rows[r]?.z, b = rows[r + 1]?.z; if (typeof a !== 'number') return; actions.addRow(sd.id, testKey, { z: typeof b === 'number' ? Math.round(((a + b) / 2) * 1000) / 1000 : a + 1 }) },
    deleteRow: (r) => actions.deleteRows(sd.id, testKey, [r]),
  })
  const allSel = rows.length > 0 && sel.size === rows.length

  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><h1 className="truncate text-base font-semibold">{test.title}</h1>
            <Popover><PopoverTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Aide sur cet essai"><Info /></Button></PopoverTrigger><PopoverContent className="w-96 text-sm"><p className="font-medium">{test.label}</p><p className="mt-1 text-muted-foreground">{test.hint}</p></PopoverContent></Popover></div>
          <p className="text-xs text-muted-foreground">{sd.name} · {rows.length} mesure(s){sd.grp ? ` · ${sd.grp}` : ''}</p>
        </div>
        {derived.length > 0 && <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={showDerived} onCheckedChange={setShowDerived} />Valeurs calculées</label>}
        <Button variant="outline" size="sm" onClick={onImport}><FileUp /> Importer</Button>
        <Button variant="outline" size="sm" onClick={() => actions.sortRows(sd.id, testKey)} disabled={rows.length < 2}><ArrowDownUp /> Trier</Button>
        {sel.size > 0 && <Button variant="outline" size="sm" className="text-destructive" onClick={() => { actions.deleteRows(sd.id, testKey, [...sel]); setSel(new Set()) }}><Trash2 /> Supprimer ({sel.size})</Button>}
        <Button size="sm" onClick={() => actions.addRow(sd.id, testKey)}><Plus /> Ligne</Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col 2xl:grid 2xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col border-b 2xl:border-b-0 2xl:border-r">
          {rows.length === 0 ? (
            <div className="p-6"><EmptyState icon={<Plus />} title="Aucune mesure" description={`Ajoutez des lignes à la main, collez un tableau depuis Excel, ou importez un fichier CSV. ${test.hint}`}>
              <Button onClick={() => actions.addRow(sd.id, testKey)}><Plus /> Ajouter une ligne</Button><Button variant="outline" onClick={onImport}><FileUp /> Importer</Button></EmptyState></div>
          ) : (
            <div ref={tableRef} onKeyDown={move} data-rows={rows.length} className="min-h-0 flex-1 overflow-auto scroll-thin" style={{ maxHeight: 'min(46vh, 30rem)' }}>
              <table className="w-full min-w-max text-sm">
                <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_hsl(var(--border))]">
                  <tr className="h-9 text-xs text-muted-foreground">
                    <th className="w-9 px-3"><Checkbox checked={allSel ? true : sel.size ? 'indeterminate' : false} onCheckedChange={(c) => setSel(c ? new Set(rows.map((_, i) => i)) : new Set())} aria-label="Tout sélectionner" /></th>
                    <th className="w-[88px] min-w-[88px] px-1 text-right font-medium whitespace-nowrap">z (m)</th>
                    <th className="w-32 min-w-[110px] px-2 text-left font-medium">Couche</th>
                    {test.cols.map((c) => <th key={c.k} className="min-w-[84px] px-1 text-right font-medium whitespace-nowrap" title={c.l}>{c.l}{c.u && <span className="ml-1 opacity-60">{c.u}</span>}</th>)}
                    {showDerived && derived.map((d) => <th key={d.id} className="px-2 text-right font-medium whitespace-nowrap text-primary/80" title="Valeur calculée">{d.l}{d.u && <span className="ml-1 opacity-60">{d.u}</span>}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {v.padTop > 0 && <tr style={{ height: v.padTop }} />}
                  {rows.slice(v.start, v.end).map((r, k) => {
                    const i = v.start + k
                    const l = layerAt(project, sd, r.z)
                    return (
                      <tr key={i} style={{ height: ROW_H }} className={cn('border-b transition-colors hover:bg-muted/40', sel.has(i) && 'bg-primary/5')}>
                        <td className="px-3"><Checkbox checked={sel.has(i)} onCheckedChange={(c) => setSel((s) => { const n = new Set(s); c ? n.add(i) : n.delete(i); return n })} aria-label={`Sélectionner la ligne ${i + 1}`} /></td>
                        <td className="px-1"><NumIn r={i} c="z" value={r.z} dec={3} onCommit={(val) => val !== null && actions.updateRow(sd.id, testKey, i, 'z', val)} /></td>
                        <td className="px-2 text-xs">{l ? <span className="flex items-center gap-1.5 truncate"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: l.color }} /><span className="truncate">{l.name}</span></span> : <span className="text-muted-foreground/60">—</span>}</td>
                        {test.cols.map((c) => <td key={c.k} className="px-1"><CellInput r={i} c={c.k} value={r[c.k]} dec={c.d} onCommit={(val) => actions.updateRow(sd.id, testKey, i, c.k, val)} /></td>)}
                        {showDerived && derived.map((d, di) => { const p = params[params.length - derived.length + di]; const val = pv(testKey, p, r, { proj: project, sd }); return <td key={d.id} className="num whitespace-nowrap px-2 text-right text-muted-foreground">{fmtP(val, d)}</td> })}
                      </tr>
                    )
                  })}
                  {v.padBottom > 0 && <tr style={{ height: v.padBottom }} />}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t px-4 py-1.5 text-[11px] text-muted-foreground">{GRID_HINT}{nCols ? '' : ''}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto scroll-thin p-4">
          {rows.length > 0 && series.length > 0 ? (
            <Card className="p-3"><div className="mb-2 flex items-center justify-between text-xs text-muted-foreground"><span>Profil en profondeur</span><span>fond : strates</span></div>
              <DepthChart project={project} sd={sd} rows={rows} series={series} height={Math.min(560, Math.max(320, Math.max(...rows.map((r) => r.z), 5) * 22))} /></Card>
          ) : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Le graphique apparaît dès les premières valeurs.</div>}
        </div>
      </div>
    </div>
  )
}

function CellInput({ r, c, value, dec, onCommit }: { r: number; c: string; value: number | null | undefined; dec: number | 'sci'; onCommit: (v: number | null) => void }) {
  // les attributs data-* sont posés via un conteneur pour la navigation clavier
  return <span className="block" data-wrap><NumIn r={r} c={c} value={value} dec={dec} onCommit={onCommit} /></span>
}
function NumIn({ r, c, value, dec, onCommit }: { r: number; c: string; value: number | null | undefined; dec: number | 'sci'; onCommit: (v: number | null) => void }) {
  const ref = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => { if (ref.current) { ref.current.dataset.r = String(r); ref.current.dataset.c = c } })
  return <NumInput ref={ref} value={value} decimals={dec === 'sci' ? 'sci' : Math.max(dec, 3)} onCommit={onCommit} ariaLabel={c} />
}
