import * as React from 'react'
import { ChevronDown, Copy, Droplets, FileUp, FlaskConical, Loader2, Mountain, Table2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, NumInput, PageHeader } from '@/components/common'
import { CRIT, XA_COL, XA_LABEL, XA_TXT, classify, type Milieu } from '@/core/agress'
import { matchSondage, parseAls, type AlsSample } from '@/core/alsParse'
import { ok } from '@/core/geocore'
import type { Project, Row, Sondage } from '@/core/types'
import { pdfLines } from '@/lib/pdfText'
import { useVisible } from '@/lib/useVisible'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { LabSynth } from './LabSynth'
import { agressQueue, importRawFiles } from '@/lib/actions'
import { TEST } from '@/core/catalog'
import { cn, fmtNum } from '@/lib/utils'

const KEY: Record<Milieu, string> = { sol: 'agsol', eau: 'ageau' }
const fx = (v: number | null | undefined, d = 0) => (ok(v) ? fmtNum(v as number, d) : '—')

export function XaBadge({ k, small }: { k: number | null | undefined; small?: boolean }) {
  if (k === null || k === undefined) return <span className="text-muted-foreground">—</span>
  return <span className={cn('inline-block whitespace-nowrap rounded px-1.5 font-semibold text-[#1f2937]', small ? 'py-0 text-[11px]' : 'py-0.5 text-xs')} style={{ background: XA_COL[k] }}>{XA_LABEL[k]}</span>
}

const layerAt = (p: Project, sd: Sondage, z: number) => { const st = [...sd.strata].sort((a, b) => a.top - b.top); const t = st.find((q) => z >= q.top - 1e-9 && z < q.base) ?? st.filter((q) => z >= q.top).pop(); return p.layers.find((l) => l.id === t?.layerId) }

/** Classe d'agressivité retenue par couche (la plus sévère des échantillons de la couche) */
export function agressByLayer(p: Project, list: Sondage[], m: Milieu) {
  const out = new Map<string, { name: string; cls: number; n: number }>()
  list.forEach((sd) => (sd.data[KEY[m]] ?? []).forEach((r) => {
    const q = classify(m, r); if (!q.n) return
    const zm = ok(r.zb) ? (r.z + (r.zb as number)) / 2 : r.z, L = layerAt(p, sd, zm)
    const k = L?.name.trim().toLowerCase() ?? '(hors couche)'
    const g = out.get(k) ?? { name: L?.name ?? '(hors couche)', cls: 0, n: 0 }
    g.cls = Math.max(g.cls, q.cls); g.n++; out.set(k, g)
  }))
  return out
}
export const agressPhrase = (m: Milieu, cls: number) => cls === 0 ? (m === 'sol' ? 'Sols non agressifs (hors classe XA, NF EN 206)' : 'Eau non agressive (hors classe XA, NF EN 206)') : `${m === 'sol' ? 'Sols' : 'Eau'} ${XA_TXT[cls].replace('agressif', m === 'sol' ? 'agressifs' : 'agressive')} (classe d’exposition ${XA_LABEL[cls]})`

export function AgressPage() {
  const { project, list } = useVisible()
  const [imp, setImp] = React.useState<{ ref?: string; projet?: string; file: string; rows: (AlsSample & { on: boolean; sdId?: string })[] } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  // rapports transmis par « Importer relevés / PV PDF » ou le menu Fichier
  React.useEffect(() => {
    const take = () => { if (agressQueue.length) read(agressQueue.splice(0)) }
    take(); window.addEventListener('gd-agress', take); return () => window.removeEventListener('gd-agress', take)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const nSol = list.reduce((n, s) => n + (s.data.agsol?.length ?? 0), 0), nEau = list.reduce((n, s) => n + (s.data.ageau?.length ?? 0), 0)
  // autres essais de laboratoire (identification, mécanique) : la page entière est vide quand il n'y a ni ces essais ni d'analyse d'agressivité
  const nLab = list.reduce((n, s) => n + Object.entries(s.data).filter(([k]) => TEST[k]?.tab === 'labo' && k !== 'agsol' && k !== 'ageau').reduce((m, [, r]) => m + (r?.length ?? 0), 0), 0)
  const vide = !nLab && !nSol && !nEau

  const read = async (files: File[]) => {
    setBusy(true)
    try {
      const all: NonNullable<typeof imp>['rows'] = []
      let ref: string | undefined, projet: string | undefined
      for (const f of files) {
        const rep = parseAls(await pdfLines(await f.arrayBuffer()))
        ref = ref ?? rep.ref; projet = projet ?? rep.projet
        rep.samples.forEach((s) => { const sdId = matchSondage(s.sd, project.sondages), sd = project.sondages.find((q) => q.id === sdId)
          // eau sans profondeur dans la désignation : profondeur de la nappe du sondage (piézomètre)
          const z0 = s.z0 ?? (s.type === 'eau' && sd && ok(sd.nappe) ? (sd.nappe as number) : undefined)
          all.push({ ...s, z0, on: Object.keys(s.vals).some((k) => k !== 'MS'), sdId }) })
      }
      if (!all.length) { toast.error('Aucun échantillon reconnu', { description: 'Le rapport ne présente pas de tableau « N° d’échantillon / Désignation » lisible.' }); return }
      setImp({ ref, projet, file: files.map((f) => f.name).join(', '), rows: all })
    } catch (e) { console.error(e); toast.error('Lecture du PDF impossible', { description: String((e as Error).message ?? e) }) }
    finally { setBusy(false) }
  }
  const doImport = () => {
    if (!imp) return
    const take = imp.rows.filter((r) => r.on && r.sdId)
    useProject.getState().edit((d) => {
      take.forEach((s) => {
        const sd = d.sondages.find((q) => q.id === s.sdId); if (!sd) return
        const key = KEY[s.type], row: Row = { z: s.z0 ?? 0 } as Row
        if (ok(s.z1)) row.zb = s.z1 as number
        Object.entries(s.vals).forEach(([k, v]) => { row[k] = v.v; if (v.lt) row['lt_' + k] = 1 })
        if (s.xaLab !== null) row.xaLab = s.xaLab
        const rows = (sd.data[key] ||= [])
        const same = rows.findIndex((q) => Math.abs(q.z - row.z) < 0.005 && (q.zb ?? null) === (row.zb ?? null))
        if (same >= 0) rows[same] = row; else rows.push(row)
        rows.sort((a, b) => a.z - b.z)
      })
    })
    toast.success(`${take.length} échantillon(s) importé(s)`, { description: 'Les essais du même sondage à la même profondeur ont été remplacés. Ctrl+Z pour annuler.' })
    setImp(null)
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
      <PageHeader title="Essais au laboratoire" description="Synthèse par couche des essais de laboratoire, et agressivité des sols et eaux souterraines vis-à-vis du béton : classes d’exposition XA1 à XA3 selon la NF EN 206 (tableau 2), calculées à partir des analyses de laboratoire. Importez directement les rapports d’essai PDF (ALS et formats voisins)."
        actions={<>
          {(nSol > 0 || nEau > 0) && <Button variant="outline" onClick={() => copyReport(project, list)}><Copy /> Copier pour Word</Button>}
          <Button variant="outline" onClick={() => { useUI.getState().set({ mesuresTest: 'agsol' }); useUI.getState().setPage('mesures') }}><Table2 /> Saisie manuelle</Button>
          <Button variant={nSol || nEau ? 'default' : 'outline'} onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />} Importer des rapports PDF</Button>
        </>} />
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) void importRawFiles(f); e.target.value = '' }} />

      {vide ? (
        <EmptyState icon={<FlaskConical />} title="Aucun essai de laboratoire" description="Importez vos PV et rapports de laboratoire (PDF) : identification (teneur en eau, granulométrie, Atterberg, VBS), mécanique (œdomètre, cisaillement) et analyses chimiques d’agressivité. Les échantillons sont rattachés aux sondages d’après leur désignation (par ex. « SC4_1.30-1.45 »).">
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />} Importer des rapports PDF</Button>
            <Button variant="outline" onClick={() => useUI.getState().setPage('mesures')}><Table2 /> Saisie manuelle</Button>
          </div>
        </EmptyState>
      ) : (<>
      <LabSynth project={project} list={list} />
      {!nSol && !nEau ? (
        <EmptyState icon={<Droplets />} title="Aucune analyse chimique" description="Agressivité des sols et des eaux vis-à-vis du béton (NF EN 206) : importez le rapport d’analyses (PDF) ; les échantillons sont rattachés aux sondages d’après leur désignation (par ex. « SC4_1.30-1.45 »), et la classe d’exposition est calculée.">
          <Button onClick={() => fileRef.current?.click()}><FileUp /> Importer des rapports PDF</Button>
        </EmptyState>
      ) : (<>
        <ResultTable m="sol" project={project} list={list} />
        <ResultTable m="eau" project={project} list={list} />
        <LayerSummary project={project} list={list} />
      </>)}
      </>)}
      <Thresholds />

      <Dialog open={!!imp} onOpenChange={(o) => !o && setImp(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader><DialogTitle>Import du rapport {imp?.ref ?? ''}</DialogTitle><DialogDescription>{imp?.projet ? `${imp.projet} · ` : ''}{imp?.file}. Vérifiez le sondage et les profondeurs de chaque échantillon avant d’importer.</DialogDescription></DialogHeader>
          <div className="max-h-[60vh] overflow-auto rounded-lg border scroll-thin">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-xs"><tr>{['', 'Échantillon', 'Milieu', 'Sondage', 'Toit (m)', 'Base (m)', 'Valeurs lues', 'Classe calculée', 'Classe labo'].map((h) => <th key={h} className="px-2 py-2 text-left font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {imp?.rows.map((r, i) => {
                  const upd = (p: Partial<(typeof imp.rows)[number]>) => setImp({ ...imp, rows: imp.rows.map((q, j) => (j === i ? { ...q, ...p } : q)) })
                  const row = { z: r.z0 ?? 0, ...Object.fromEntries(Object.entries(r.vals).flatMap(([k, v]) => [[k, v.v], ...(v.lt ? [['lt_' + k, 1]] : [])])) } as Row
                  const q = classify(r.type, row)
                  return (
                    <tr key={i} className={cn('border-t', !r.on && 'opacity-50')}>
                      <td className="px-2"><Checkbox checked={r.on} onCheckedChange={(c) => upd({ on: !!c })} /></td>
                      <td className="px-2 py-1.5"><div className="font-medium">{r.desig || '—'}</div><div className="text-[11px] text-muted-foreground">{r.id}{r.date ? ` · prélevé le ${r.date}` : ''}</div></td>
                      <td className="px-2"><Select value={r.type} onValueChange={(v) => upd({ type: v as Milieu })}><SelectTrigger className="h-8 w-20"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sol">Sol</SelectItem><SelectItem value="eau">Eau</SelectItem></SelectContent></Select></td>
                      <td className="px-2"><Select value={r.sdId ?? ''} onValueChange={(v) => upd({ sdId: v })}><SelectTrigger className={cn('h-8 w-28', !r.sdId && 'border-warning text-warning')}><SelectValue placeholder="à choisir" /></SelectTrigger><SelectContent>{project.sondages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></td>
                      <td className="px-2"><NumInput className="h-8 w-16 border-input" value={r.z0 ?? null} decimals={2} onCommit={(v) => upd({ z0: v ?? undefined })} /></td>
                      <td className="px-2"><NumInput className="h-8 w-16 border-input" value={r.z1 ?? null} decimals={2} onCommit={(v) => upd({ z1: v ?? undefined })} /></td>
                      <td className="px-2 text-xs">{Object.entries(r.vals).map(([k, v]) => <span key={k} className="mr-2 whitespace-nowrap"><span className="text-muted-foreground">{k}</span> {v.lt ? '<' : ''}{fmtNum(v.v, 2)}</span>)}</td>
                      <td className="px-2"><XaBadge k={q.n ? q.cls : null} /></td>
                      <td className="px-2 text-xs">{r.xaLabTxt ?? '—'}{r.xaLab !== null && q.n && r.xaLab !== q.cls ? <div className="text-warning">écart avec le calcul</div> : null}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Les valeurs « &lt; LQ » sont enregistrées à la limite de quantification avec un indicateur ; elles sont considérées comme inférieures à cette limite pour le classement.</p>
          <DialogFooter><Button variant="outline" onClick={() => setImp(null)}>Annuler</Button><Button onClick={doImport} disabled={!imp?.rows.some((r) => r.on && r.sdId)}>Importer {imp?.rows.filter((r) => r.on && r.sdId).length ?? 0} échantillon(s)</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ResultTable({ m, project, list }: { m: Milieu; project: Project; list: Sondage[] }) {
  const key = KEY[m], crit = CRIT[m]
  const rows = list.flatMap((sd) => (sd.data[key] ?? []).map((r, i) => ({ sd, r, i, q: classify(m, r) })))
  if (!rows.length) return null
  const del = (sdId: string, i: number) => useProject.getState().edit((d) => { const s = d.sondages.find((q) => q.id === sdId); s?.data[key]?.splice(i, 1) })
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b px-4 py-3">{m === 'sol' ? <Mountain className="h-4 w-4 text-[#92400e]" /> : <Droplets className="h-4 w-4 text-[#1d4ed8]" />}<span className="text-sm font-semibold">{m === 'sol' ? 'Agressivité des sols' : 'Agressivité des eaux'}</span><span className="text-xs text-muted-foreground">· {rows.length} échantillon(s)</span><span className="ml-auto rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span></div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-sm">
          <thead className="bg-[#3398a8] text-xs text-white"><tr>
            <th className="px-3 py-2 text-left">Sondage</th><th className="px-3 py-2 text-left">Profondeur (m)</th><th className="px-3 py-2 text-left">Couche</th>
            {crit.map((c) => <th key={c.k} className="px-3 py-2 text-center">{c.l}{c.u ? <span className="block font-normal opacity-80">{c.u}</span> : null}</th>)}
            {m === 'sol' && <th className="px-3 py-2 text-center">Mat. sèche<span className="block font-normal opacity-80">%</span></th>}
            <th className="px-3 py-2 text-center">Classe NF EN 206</th><th className="px-3 py-2 text-center">Classe labo</th><th className="w-8" />
          </tr></thead>
          <tbody>
            {rows.map(({ sd, r, i, q }, k) => {
              const L = layerAt(project, sd, ok(r.zb) ? (r.z + (r.zb as number)) / 2 : r.z)
              return (
                <tr key={sd.id + i} className={k % 2 ? 'bg-card' : 'bg-muted/50'}>
                  <td className="px-3 py-1.5 font-medium">{sd.name}</td>
                  <td className="num px-3 py-1.5">{fmtNum(r.z, 2)}{ok(r.zb) ? ` → ${fmtNum(r.zb as number, 2)}` : ''}</td>
                  <td className="px-3 py-1.5">{L ? <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border" style={{ background: L.color }} />{L.name}</span> : '—'}</td>
                  {q.per.map((p) => <td key={p.c.k} className="num px-3 py-1.5 text-center"><div>{p.lt ? '< ' : ''}{fx(p.v, p.c.d)}</div>{p.k !== null && p.k > 0 && <XaBadge k={p.k} small />}</td>)}
                  {m === 'sol' && <td className="num px-3 py-1.5 text-center text-muted-foreground">{fx(r.MS, 1)}</td>}
                  <td className="px-3 py-1.5 text-center"><XaBadge k={q.n ? q.cls : null} />{q.bumped && <div className="text-[11px] text-muted-foreground">2 critères en {XA_LABEL[q.cls - 1]} : classe supérieure</div>}</td>
                  <td className="px-3 py-1.5 text-center">{ok(r.xaLab) ? <XaBadge k={r.xaLab as number} small /> : '—'}{ok(r.xaLab) && q.n && r.xaLab !== q.cls ? <div className="text-[11px] text-warning">écart</div> : null}</td>
                  <td className="px-1"><Button variant="ghost" size="icon-sm" aria-label="Supprimer l’échantillon" onClick={() => del(sd.id, i)}><Trash2 /></Button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function LayerSummary({ project, list }: { project: Project; list: Sondage[] }) {
  const sol = agressByLayer(project, list, 'sol'), eau = agressByLayer(project, list, 'eau')
  if (!sol.size && !eau.size) return null
  const eauMax = eau.size ? Math.max(...[...eau.values()].map((q) => q.cls)) : null
  return (
    <Card className="p-4">
      <div className="mb-2 text-sm font-semibold">Synthèse par couche</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {[...sol.values()].map((g) => <div key={g.name} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"><span><b className="font-medium">{g.name}</b><span className="block text-xs text-muted-foreground">{agressPhrase('sol', g.cls)} · {g.n} éch.</span></span><XaBadge k={g.cls} /></div>)}
        {eauMax !== null && <div className="flex items-center justify-between gap-2 rounded-lg border border-[#2563eb]/30 bg-[#2563eb]/5 px-3 py-2 text-sm"><span><b className="font-medium">Eaux souterraines</b><span className="block text-xs text-muted-foreground">{agressPhrase('eau', eauMax)}</span></span><XaBadge k={eauMax} /></div>}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Classe la plus sévère des échantillons de chaque couche ; elle est reprise dans les commentaires du modèle géotechnique (page Synthèse).</p>
    </Card>
  )
}

function Thresholds() {
  return (
    <Collapsible>
      <Card className="overflow-hidden">
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold [&[data-state=open]>svg]:rotate-180">Seuils NF EN 206 (tableau 2) — environnements chimiques agressifs<ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform" /></CollapsibleTrigger>
        <CollapsibleContent className="border-t p-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {(['eau', 'sol'] as Milieu[]).map((m) => (
              <table key={m} className="w-full text-sm">
                <thead><tr className="bg-muted text-xs"><th className="px-2 py-1.5 text-left">{m === 'eau' ? 'Eaux de surface et souterraines' : 'Sol'}</th>{[1, 2, 3].map((k) => <th key={k} className="px-2 py-1.5" style={{ background: XA_COL[k] }}>{XA_LABEL[k]}</th>)}</tr></thead>
                <tbody>{CRIT[m].map((c) => (
                  <tr key={c.k} className="border-t">
                    <td className="px-2 py-1.5">{c.l}{c.u ? ` (${c.u})` : ''}{c.note ? <span className="block text-[11px] text-muted-foreground">{c.note}</span> : null}</td>
                    {[0, 1, 2].map((i) => { const lo = c.t[i], hi = i < 2 ? c.t[i + 1] : c.max; return <td key={i} className="num px-2 py-1.5 text-center text-xs">{!isFinite(lo) ? 'non rencontré' : c.dir === 'up' ? `${i ? '>' : '≥'} ${fmtNum(lo, c.d)}${hi && isFinite(hi) ? ` et ≤ ${fmtNum(hi, c.d)}` : ''}` : `${i ? '<' : '≤'} ${fmtNum(lo, 1)} et ≥ ${fmtNum(hi as number, 1)}`}</td> })}
                  </tr>))}</tbody>
              </table>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">La classe retenue est celle de la caractéristique la plus sévère ; si deux caractéristiques ou plus conduisent à cette même classe, l’environnement est classé dans la classe immédiatement supérieure, sauf étude spécifique. Pour les sols argileux de perméabilité inférieure à 10⁻⁵ m/s, une classe inférieure peut être retenue (NF EN 206).</p>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}

/** Tableaux de rapport (format bureau d'études) et conclusion, copiés en HTML pour Word */
async function copyReport(p: Project, list: Sondage[]) {
  const used = p.layers.filter((l) => list.some((s) => s.strata.some((t) => t.layerId === l.id)))
  const form = (sd: Sondage, r: Row) => { const L = layerAt(p, sd, ok(r.zb) ? (r.z + (r.zb as number)) / 2 : r.z); const i = used.findIndex((l) => l.id === L?.id); return L ? `Couche ${i}` + (L.name ? ` (${L.name})` : '') : '—' }
  const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:6px 8px;border:1px solid #555">${t}</th>`
  const td = (t: string, extra = '') => `<td style="padding:6px 8px;border:1px solid #555;text-align:center${extra}">${t}</td>`
  const cls = (k: number) => td(XA_LABEL[k], `;background:${k ? XA_COL[k] : '#c5df9e'};font-weight:bold`)
  const v = (r: Row, k: string, d = 0) => (ok(r[k]) ? (r['lt_' + k] === 1 ? '&lt; ' : '') + fmtNum(r[k] as number, d) : '—')
  const sol = list.flatMap((sd) => (sd.data.agsol ?? []).map((r) => ({ sd, r, q: classify('sol', r) })))
  const eau = list.flatMap((sd) => (sd.data.ageau ?? []).map((r) => ({ sd, r, q: classify('eau', r) })))
  let html = '<div style="font-family:Arial;font-size:10pt">'
  if (sol.length) html += `<p>Les résultats des analyses sont synthétisés ci-après :</p><table style="border-collapse:collapse"><tr>${['Sondages', 'Profondeur de prélèvement (m)', 'Formations', 'Acidité (ml/kg)', 'Sulfates SO<sub>4</sub><sup>2-</sup> (mg/kg)', 'Classe d’exposition'].map(th).join('')}</tr>${sol.map(({ sd, r, q }, i) => `<tr style="background:${i % 2 ? '#fff' : '#d0d0d0'}">${td('<b>' + sd.name + '</b>')}${td(fmtNum(r.z, 1) + (ok(r.zb) ? ' à ' + fmtNum(r.zb as number, 1) : ''))}${td('<b>' + form(sd, r) + '</b>')}${td(v(r, 'BG'))}${td(v(r, 'SO4'))}${cls(q.cls)}</tr>`).join('')}</table><br>`
  if (eau.length) html += `<table style="border-collapse:collapse"><tr>${['Échantillon', 'Sondage', 'Dioxyde de carbone agressif (mg/l)', 'Sulfates SO<sub>4</sub><sup>2-</sup> (mg/l)', 'Magnésium Mg (mg/l)', 'Ammonium NH<sub>4</sub><sup>+</sup> (mg/l)', 'pH', 'Classe d’agressivité'].map(th).join('')}</tr>${eau.map(({ sd, r, q }, i) => `<tr style="background:${i % 2 ? '#fff' : '#d0d0d0'}">${td('<b>Eau de nappe</b>')}${td(sd.name)}${td(v(r, 'CO2', 1))}${td(v(r, 'SO4', 1))}${td(v(r, 'Mg', 1))}${td(v(r, 'NH4', 1))}${td(v(r, 'pH', 1))}${cls(q.cls)}</tr>`).join('')}</table><br>`
  const ms = sol.length ? Math.max(...sol.map((x) => x.q.cls)) : null, me = eau.length ? Math.max(...eau.map((x) => x.q.cls)) : null
  const txt = (m: Milieu, k: number) => (k === 0 ? (m === 'sol' ? 'des sols non agressifs' : 'une eau de nappe non agressive') : m === 'sol' ? `des sols ${XA_TXT[k].replace('agressif', 'agressifs')} (${XA_LABEL[k]})` : `une eau de nappe ${XA_TXT[k].replace('agressif', 'agressive')} (${XA_LABEL[k]})`)
  html += `<p><u><b>Conclusions et recommandations</b></u> :</p><p>Les résultats d'analyses mettent en évidence ${[ms !== null ? txt('sol', ms) : '', me !== null ? txt('eau', me) : ''].filter(Boolean).join(' et ')}.</p><p>Au regard de ces résultats, nous recommandons de retenir une classe d'agressivité ${[ms !== null ? `${XA_LABEL[ms]} pour les sols` : '', me !== null ? `${XA_LABEL[me]} pour l'eau de la nappe` : ''].filter(Boolean).join(' et ')} (NF EN 206, tableau 2).</p></div>`
  const plain = html.replace(/<br>|<\/p>|<\/tr>/g, '\n').replace(/<\/t[hd]>/g, '\t').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<')
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]); toast.success('Tableaux et conclusion copiés : collez-les dans Word') }
  catch { try { await navigator.clipboard.writeText(plain); toast.success('Copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
}
