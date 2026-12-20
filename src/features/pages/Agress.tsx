import { ChevronDown, Copy, Droplets, FileUp, FlaskConical, Mountain, Table2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { EmptyState, PageHeader } from '@/components/common'
import { CRIT, XA_COL, XA_LABEL, XA_TXT, classify, type Milieu } from '@/core/agress'
import { ok } from '@/core/geocore'
import type { Project, Row, Sondage } from '@/core/types'
import { useVisible } from '@/lib/useVisible'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { LabSynth } from './LabSynth'
import { XaBadge } from '@/features/raw/ChemSection'
export { XaBadge }
import { useImportAll } from '@/features/shell/ImportAllButton'
import { TEST } from '@/core/catalog'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { fmtNum } from '@/lib/utils'
import { useProjetAffiche } from '@/lib/useAffiche'

const KEY: Record<Milieu, string> = { sol: 'agsol', eau: 'ageau' }
const fx = (v: number | null | undefined, d = 0) => (ok(v) ? fmtNum(v as number, d) : '—')


const layerAt = (p: Project, sd: Sondage, z: number) => { const st = [...sd.strata].sort((a, b) => a.top - b.top); const t = st.find((q) => z >= q.top - 1e-9 && z < q.base) ?? st.filter((q) => z >= q.top).pop(); return p.layers.find((l) => l.id === t?.layerId) }

/** Échantillons triés par couche (ordre du référentiel des couches, hors couche en dernier), puis par profondeur et par sondage */
const zMid = (r: Row) => (ok(r.zb) ? (r.z + (r.zb as number)) / 2 : r.z)
function byLayer<T extends { sd: Sondage; r: Row }>(p: Project, rows: T[]): T[] {
  const rank = (x: T) => { const L = layerAt(p, x.sd, zMid(x.r)); const i = L ? p.layers.findIndex((l) => l.id === L.id) : -1; return i < 0 ? Infinity : i }
  return rows.map((x) => ({ x, k: rank(x) })).sort((a, b) => a.k - b.k || a.x.r.z - b.x.r.z || a.x.sd.name.localeCompare(b.x.sd.name, 'fr', { numeric: true })).map((o) => o.x)
}

/** Clé d'un échantillon (sondage, toit, base) pour l'exclure de la synthèse (menu « Colonnes & échantillons ») */
export const agKey = (m: Milieu, sd: Sondage, r: Row) => `${m}|${sd.id}|${r.z}|${ok(r.zb) ? r.zb : ''}`

/** Classe d'agressivité retenue par couche (la plus sévère des échantillons de la couche) ; les échantillons exclus sur la page Essais au laboratoire ne comptent pas */
export function agressByLayer(p: Project, list: Sondage[], m: Milieu, off: string[] = useUI.getState().agOff) {
  const out = new Map<string, { name: string; cls: number; n: number }>()
  list.forEach((sd) => (sd.data[KEY[m]] ?? []).forEach((r) => {
    if (off.includes(agKey(m, sd, r))) return
    const q = classify(m, r); if (!q.n) return
    const zm = ok(r.zb) ? (r.z + (r.zb as number)) / 2 : r.z, L = layerAt(p, sd, zm)
    const k = L?.name.trim().toLowerCase() ?? '(hors faciès)'
    const g = out.get(k) ?? { name: L?.name ?? '(hors faciès)', cls: 0, n: 0 }
    g.cls = Math.max(g.cls, q.cls); g.n++; out.set(k, g)
  }))
  return out
}
export const agressPhrase = (m: Milieu, cls: number) => cls === 0 ? (m === 'sol' ? 'Sols non agressifs (hors classe XA, NF EN 206)' : 'Eau non agressive (hors classe XA, NF EN 206)') : `${m === 'sol' ? 'Sols' : 'Eau'} ${XA_TXT[cls].replace('agressif', m === 'sol' ? 'agressifs' : 'agressive')} (classe d’exposition ${XA_LABEL[cls]})`

export function AgressPage() {
  const { project: projetBrut, list } = useVisible()
  const project = useProjetAffiche(projetBrut) // nom et couleur de la formation en mode Stratigraphie
  const imp = useImportAll() // PV et rapports d'analyses (PDF) : aperçu « Laboratoire » de l'import unique
  const nSol = list.reduce((n, s) => n + (s.data.agsol?.length ?? 0), 0), nEau = list.reduce((n, s) => n + (s.data.ageau?.length ?? 0), 0)
  // autres essais de laboratoire (identification, mécanique) : la page entière est vide quand il n'y a ni ces essais ni d'analyse d'agressivité
  const nLab = list.reduce((n, s) => n + Object.entries(s.data).filter(([k]) => TEST[k]?.tab === 'labo' && k !== 'agsol' && k !== 'ageau').reduce((m, [, r]) => m + (r?.length ?? 0), 0), 0)
  const vide = !nLab && !nSol && !nEau


  return (
    <div className="space-y-5 p-3">
      <PageHeader title="Essais au laboratoire" description="Synthèse par faciès des essais de laboratoire, et agressivité des sols et eaux souterraines vis-à-vis du béton : classes d’exposition XA1 à XA3 selon la NF EN 206 (tableau 2), calculées à partir des analyses de laboratoire. Importez directement les rapports d’essai PDF (ALS et formats voisins)."
        actions={<>
          {(nSol > 0 || nEau > 0) && <Button variant="outline" onClick={() => copyReport(project, list)}><Copy /> Copier pour Word</Button>}
          <Button variant="outline" onClick={() => { useUI.getState().set({ mesuresTest: 'agsol' }); useUI.getState().setPage('mesures') }}><Table2 /> Saisie manuelle</Button>
          <Button variant={nSol || nEau ? 'default' : 'outline'} onClick={imp.open}><FileUp /> Importer des rapports PDF</Button>
        </>} />
      {imp.input}

      {vide ? (
        <EmptyState icon={<FlaskConical />} title="Aucun essai de laboratoire" description="Importez vos PV et rapports de laboratoire (PDF) : identification (teneur en eau, granulométrie, Atterberg, VBS), mécanique (œdomètre, cisaillement) et analyses chimiques d’agressivité. Les échantillons sont rattachés aux sondages d’après leur désignation (par ex. « SC4_1.30-1.45 »).">
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={imp.open}><FileUp /> Importer des rapports PDF</Button>
            <Button variant="outline" onClick={() => useUI.getState().setPage('mesures')}><Table2 /> Saisie manuelle</Button>
          </div>
        </EmptyState>
      ) : (<>
      <LabSynth project={project} list={list} />
      {!nSol && !nEau ? (
        <EmptyState icon={<Droplets />} title="Aucune analyse chimique" description="Agressivité des sols et des eaux vis-à-vis du béton (NF EN 206) : importez le rapport d’analyses (PDF) ; les échantillons sont rattachés aux sondages d’après leur désignation (par ex. « SC4_1.30-1.45 »), et la classe d’exposition est calculée.">
          <Button onClick={imp.open}><FileUp /> Importer des rapports PDF</Button>
        </EmptyState>
      ) : (<>
        <ResultTable m="sol" project={project} list={list} />
        <ResultTable m="eau" project={project} list={list} />
        <LayerSummary project={project} list={list} />
      </>)}
      </>)}
      <Thresholds />
    </div>
  )
}

function ResultTable({ m, project, list }: { m: Milieu; project: Project; list: Sondage[] }) {
  const key = KEY[m], crit = CRIT[m]
  const ui = useUI(), hid = ui.agHideCols, off = ui.agOff
  const all = byLayer(project, list.flatMap((sd) => (sd.data[key] ?? []).map((r, i) => ({ sd, r, i, q: classify(m, r), k: agKey(m, sd, r) }))))
  if (!all.length) return null
  const rows = all.filter((x) => !off.includes(x.k))
  const del = (sdId: string, i: number) => useProject.getState().edit((d) => { const s = d.sondages.find((q) => q.id === sdId); s?.data[key]?.splice(i, 1) })
  // colonnes (clé préfixée par le milieu : masquer SO4 des sols ne masque pas celui des eaux)
  const COLS: [string, string][] = [['sd', 'Sondage'], ['z', 'Profondeur (m)'], ['couche', 'Faciès'], ...crit.map((c) => [c.k, c.l] as [string, string]), ...(m === 'sol' ? [['MS', 'Mat. sèche']] as [string, string][] : []), ['cls', 'Classe NF EN 206'], ['lab', 'Classe labo']]
  const show = (k: string) => !hid.includes(m + ':' + k)
  const zTxt = (r: Row) => fmtNum(r.z, 2) + (ok(r.zb) ? ` → ${fmtNum(r.zb as number, 2)}` : '')
  const lay = (sd: Sondage, r: Row) => layerAt(project, sd, zMid(r))
  const copy = async () => {
    const cols = COLS.filter(([k]) => show(k))
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string, i: number) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${i < 3 ? 'left' : 'center'}">${t}</td>`
    const cell = (x: (typeof rows)[number], k: string): string => {
      const { sd, r, q } = x, c = crit.find((y) => y.k === k)
      if (c) { const pp = q.per.find((y) => y.c.k === k)!; return ok(pp.v) ? (pp.lt ? '< ' : '') + fx(pp.v, c.d) : '—' }
      return k === 'sd' ? sd.name : k === 'z' ? zTxt(r) : k === 'couche' ? lay(sd, r)?.name ?? '—' : k === 'MS' ? fx(r.MS, 1) : k === 'cls' ? (q.n ? XA_LABEL[q.cls] : '—') : k === 'lab' ? (ok(r.xaLab) ? XA_LABEL[r.xaLab as number] : '—') : ''
    }
    const head = cols.map(([k, l]) => { const c = crit.find((y) => y.k === k); return c && c.u ? `${l} (${c.u})` : k === 'MS' ? `${l} (%)` : l })
    const lines = rows.map((x) => cols.map(([k]) => cell(x, k)))
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${lines.map((r, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${r.map((t, i) => td(t.replace(/</g, '&lt;'), i)).join('')}</tr>`).join('')}</table>`
    const txt = [head, ...lines].map((r) => r.join('\t')).join('\n')
    const what = m === 'sol' ? 'Agressivité des sols' : 'Agressivité des eaux'
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success(`${what} copiée : collez-la dans Word`) }
    catch { try { await navigator.clipboard.writeText(txt); toast.success(`${what} copiée (texte)`) } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  const samples: [string, string][] = all.map((x) => [x.k, `${x.sd.name} · ${zTxt(x.r)} m`])
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="mr-auto flex items-center gap-2">{m === 'sol' ? <Mountain className="h-4 w-4 text-[#92400e]" /> : <Droplets className="h-4 w-4 text-[#1d4ed8]" />}<span className="text-sm font-semibold">{m === 'sol' ? 'Agressivité des sols' : 'Agressivité des eaux'}</span><span className="text-xs text-muted-foreground">· {rows.length} échantillon(s){rows.length < all.length ? ` sur ${all.length}` : ''}</span><span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span></div>
        <ColsTestsMenu cols={COLS} hiddenCols={COLS.filter(([k]) => !show(k)).map(([k]) => k)} onCols={(v) => ui.set({ agHideCols: [...hid.filter((h) => !h.startsWith(m + ':')), ...v.map((k) => m + ':' + k)] })}
          tests={samples} offTests={off} onTests={(v) => ui.set({ agOff: [...off.filter((k) => !samples.some(([s]) => s === k)), ...v] })} testsTitle="Échantillons pris en compte" />
        <Button size="sm" variant="outline" onClick={copy} disabled={!rows.length}><Copy /> Copier pour Word</Button>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-sm">
          <thead className="bg-[#3398a8] text-xs text-white"><tr>
            {show('sd') && <th className="px-3 py-2 text-left">Sondage</th>}{show('z') && <th className="px-3 py-2 text-left">Profondeur (m)</th>}{show('couche') && <th className="px-3 py-2 text-left">Faciès</th>}
            {crit.map((c) => show(c.k) && <th key={c.k} className="px-3 py-2 text-center">{c.l}{c.u ? <span className="block font-normal opacity-80">{c.u}</span> : null}</th>)}
            {m === 'sol' && show('MS') && <th className="px-3 py-2 text-center">Mat. sèche<span className="block font-normal opacity-80">%</span></th>}
            {show('cls') && <th className="px-3 py-2 text-center">Classe NF EN 206</th>}{show('lab') && <th className="px-3 py-2 text-center">Classe labo</th>}<th className="w-8" />
          </tr></thead>
          <tbody>
            {rows.map(({ sd, r, i, q }, k) => {
              const L = lay(sd, r)
              return (
                <tr key={sd.id + i} className={k % 2 ? 'bg-card' : 'bg-muted/50'}>
                  {show('sd') && <td className="px-3 py-1.5 font-medium">{sd.name}</td>}
                  {show('z') && <td className="num px-3 py-1.5">{zTxt(r)}</td>}
                  {show('couche') && <td className="px-3 py-1.5">{L ? <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border" style={{ background: L.color }} />{L.name}</span> : '—'}</td>}
                  {q.per.map((p) => show(p.c.k) && <td key={p.c.k} className="num px-3 py-1.5 text-center"><div>{p.lt ? '< ' : ''}{fx(p.v, p.c.d)}</div>{p.k !== null && p.k > 0 && <XaBadge k={p.k} small />}</td>)}
                  {m === 'sol' && show('MS') && <td className="num px-3 py-1.5 text-center text-muted-foreground">{fx(r.MS, 1)}</td>}
                  {show('cls') && <td className="px-3 py-1.5 text-center"><XaBadge k={q.n ? q.cls : null} />{q.lab ? <div className="text-[11px] text-muted-foreground">classe du laboratoire{q.calc !== q.cls ? ` (calcul : ${XA_LABEL[q.calc]})` : ''}</div> : q.bumped && <div className="text-[11px] text-muted-foreground">2 critères en {XA_LABEL[q.cls - 1]} : classe supérieure</div>}</td>}
                  {show('lab') && <td className="px-3 py-1.5 text-center">{ok(r.xaLab) ? <XaBadge k={r.xaLab as number} small /> : '—'}{ok(r.xaLab) && r.xaLab !== q.calc ? <div className="text-[11px] text-warning">écart avec le calcul</div> : null}</td>}
                  <td className="px-1"><Button variant="ghost" size="icon-sm" aria-label="Supprimer l’échantillon" onClick={() => del(sd.id, i)}><Trash2 /></Button></td>
                </tr>
              )
            })}
            {!rows.length && <tr><td colSpan={20} className="px-3 py-3 text-sm text-muted-foreground">Tous les échantillons sont exclus : réactivez-les dans « Colonnes & essais ».</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function LayerSummary({ project, list }: { project: Project; list: Sondage[] }) {
  const off = useUI((u) => u.agOff)
  const sol = agressByLayer(project, list, 'sol', off), eau = agressByLayer(project, list, 'eau', off)
  if (!sol.size && !eau.size) return null
  const eauMax = eau.size ? Math.max(...[...eau.values()].map((q) => q.cls)) : null
  return (
    <Card className="p-4">
      <div className="mb-2 text-sm font-semibold">Synthèse par faciès</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {[...sol.values()].map((g) => <div key={g.name} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"><span><b className="font-medium">{g.name}</b><span className="block text-xs text-muted-foreground">{agressPhrase('sol', g.cls)} · {g.n} éch.</span></span><XaBadge k={g.cls} /></div>)}
        {eauMax !== null && <div className="flex items-center justify-between gap-2 rounded-lg border border-[#2563eb]/30 bg-[#2563eb]/5 px-3 py-2 text-sm"><span><b className="font-medium">Eaux souterraines</b><span className="block text-xs text-muted-foreground">{agressPhrase('eau', eauMax)}</span></span><XaBadge k={eauMax} /></div>}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Classe la plus sévère des échantillons de chaque faciès ; elle est reprise dans les commentaires du modèle géotechnique (page Synthèse).</p>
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
  const noms = [...new Set(used.map((l) => l.name.trim().toLowerCase()))] // numéro par nom affiché : une formation = un numéro
  const form = (sd: Sondage, r: Row) => { const L = layerAt(p, sd, ok(r.zb) ? (r.z + (r.zb as number)) / 2 : r.z); const i = noms.indexOf(L?.name.trim().toLowerCase() ?? ''); return L ? `Faciès ${i}` + (L.name ? ` (${L.name})` : '') : '—' }
  const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:6px 8px;border:1px solid #555">${t}</th>`
  const td = (t: string, extra = '') => `<td style="padding:6px 8px;border:1px solid #555;text-align:center${extra}">${t}</td>`
  const cls = (k: number) => td(XA_LABEL[k], `;background:${k ? XA_COL[k] : '#c5df9e'};font-weight:bold`)
  const v = (r: Row, k: string, d = 0) => (ok(r[k]) ? (r['lt_' + k] === 1 ? '&lt; ' : '') + fmtNum(r[k] as number, d) : '—')
  const off = useUI.getState().agOff
  const sol = byLayer(p, list.flatMap((sd) => (sd.data.agsol ?? []).filter((r) => !off.includes(agKey('sol', sd, r))).map((r) => ({ sd, r, q: classify('sol', r) }))))
  const eau = byLayer(p, list.flatMap((sd) => (sd.data.ageau ?? []).filter((r) => !off.includes(agKey('eau', sd, r))).map((r) => ({ sd, r, q: classify('eau', r) }))))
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
