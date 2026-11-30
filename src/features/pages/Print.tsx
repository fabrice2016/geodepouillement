import * as React from 'react'
import { Download, ImagePlus, Save, Trash2, Printer, Printer as PrinterIcon, Layers } from 'lucide-react'
import { toast } from 'sonner'
import { EquipDraw } from '@/components/EquipDraw'
import { OUTILS, hasEquip } from '@/core/equip'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { EmptyState, Field, NumInput, PageHeader } from '@/components/common'
import { TRACKS, fmtP } from '@/core/catalog'
import { depthMax } from '@/core/calc'
import { ok } from '@/core/geocore'
import { depOf, rowsFor } from '@/core/raw/api'
import { curvesFor, resolveCssVars, type CurveData } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn } from '@/lib/utils'
import type { Project, Row, Sondage } from '@/core/types'

const SIZES = { A4: [297, 210], A3: [420, 297] } as const
const HDR_FIELDS: [string, string][] = [['machine', 'Machine'], ['outil', 'Outil de forage'], ['diam', "Diamètre de l'outil"], ['debut', 'Date de début'], ['fin', 'Date de fin'], ['obs', 'Observation']]
const INK = '#111827', GRID = '#cbd5e1', MUTED = '#64748b'

/** Sondage avec, si demandé, les résultats de tous les essais non écartés (retenus ou à revoir) */
function viewOf(project: Project, sd: Sondage, all: boolean): Sondage {
  if (!all) return sd
  const data: Record<string, Row[]> = {}
  depOf(project).essais.filter((e) => e.sd === sd.id && e.statut !== 'ecarte').forEach((e) => {
    const dest = e.key === 'pdg' && e.par?.app === 'PANDA' ? 'panda' : e.key
    try { (data[dest] ||= []).push(...(rowsFor(project, e) as Row[])) } catch { /* essai incomplet */ }
  })
  Object.entries(sd.data).forEach(([k, rows]) => { if (!data[k]) data[k] = rows })
  Object.values(data).forEach((r) => r.sort((a, b) => a.z - b.z))
  return { ...sd, data }
}

interface Opts { scale: number; z0: number; z1: number; W: number; H: number; margin: number; step: number; values: boolean; hdr: Record<string, string> }

function paginate(sd: Sondage, o: Omit<Opts, 'W' | 'H' | 'hdr' | 'values'> & { W: number; H: number }, tracksN: number) {
  const headH = 30, titleH = 6 + 4 * Math.max(1, Math.min(tracksN, 1)) + 10
  const avail = o.H - o.margin * 2 - headH - titleH - 8
  const perPage = Math.max(0.5, (avail * o.scale) / 1000)
  const pages: [number, number][] = []
  for (let z = o.z0; z < o.z1 - 1e-6; z += perPage) pages.push([z, Math.min(o.z1, z + perPage)])
  return { pages: pages.length ? pages : [[o.z0, o.z1] as [number, number]], headH, titleH, perPage }
}

function Page({ project, sd, curves, o, page, pages, z0, z1, maxLeg, logo }: { logo?: string; project: Project; sd: Sondage; curves: CurveData[]; o: Opts; page: number; pages: number; z0: number; z1: number; maxLeg: number }) {
  const { W, H, margin: m } = o
  const headH = 30
  const tracks = TRACKS.filter((t) => curves.some((c) => c.c.track === t.key))
  const titleH = 6 + 4 * maxLeg + 4
  const top = m + headH + titleH
  const k = 1000 / o.scale // mm par m
  const y = (z: number) => top + (z - z0) * k
  const bottom = y(z1)
  const axW = 11, litW = 26
  const eqW = hasEquip(sd.equip) ? 17 : 0
  const trkX0 = m + axW + litW + 4 + eqW
  const nT = Math.max(1, tracks.length)
  const trkW = Math.min(46, (W - m - trkX0 - 2) / nT - 2)
  const step = o.step > 0 ? o.step : o.scale <= 50 ? 0.5 : o.scale <= 100 ? 1 : o.scale <= 250 ? 2 : 5
  const ticks: number[] = []
  for (let t = Math.ceil(z0 / step) * step; t <= z1 + 1e-6; t += step) ticks.push(+t.toFixed(4))
  const strata = [...sd.strata].sort((a, b) => a.top - b.top).filter((t) => t.base > z0 && t.top < z1)
  const lay = (id: string) => project.layers.find((l) => l.id === id)
  const cid = `clip-${sd.id}-${page}`
  const g: Record<string, string> = { ...o.hdr, outil: o.hdr.outil || (sd.outil ? OUTILS[sd.outil.k] ?? '' : ''), diam: o.hdr.diam || sd.outil?.d || '' }
  const hdrCells: [string, string][] = [['Dossier', project.name], ['Machine', g.machine ?? ''], ['Outil de forage', g.outil ?? ''], ['Diamètre', g.diam ?? ''], ['Date de début', g.debut ?? ''], ['Date de fin', g.fin ?? ''], ['Cote tête', ok(sd.zt) ? `${sd.zt} m NGF` : '—'], ['Longueur', `${(Math.max(depthMax(sd), z1)).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m`]]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="print-page block w-full rounded-lg bg-white shadow-sm ring-1 ring-border" style={{ aspectRatio: `${W} / ${H}`, color: INK, fontFamily: 'Inter, Arial, sans-serif' }}>
      <defs><clipPath id={cid}><rect x={m + axW} y={top} width={W - m * 2 - axW} height={bottom - top} /></clipPath></defs>
      <rect width={W} height={H} fill="#fff" />
      {/* en-tête */}
      <rect x={m} y={m} width={W - 2 * m} height={9} fill="#0f2a43" />
      <text x={m + 3} y={m + 6} fontSize={3.4} fontWeight={700} fill="#fff" letterSpacing={0.4}>COUPE DE SONDAGE</text>
      {logo && <><rect x={W - m - 26} y={m + 0.8} width={25} height={7.4} rx={0.8} fill="#fff" /><image href={logo} x={W - m - 25.5} y={m + 1.1} width={24} height={6.8} preserveAspectRatio="xMidYMid meet" /></>}
      <text x={W / 2} y={m + 6.2} fontSize={4.4} fontWeight={700} fill="#fff" textAnchor="middle">{sd.name}{sd.grp ? ` · ${sd.grp}` : ''}</text>
      <rect x={m} y={m + 9} width={W - 2 * m} height={headH - 9} fill="none" stroke="#0f2a43" strokeWidth={0.3} />
      {hdrCells.map(([l, v], i) => { const cw = (W - 2 * m) / 4, cx = m + (i % 4) * cw + 2, cy = m + 9 + 5 + Math.floor(i / 4) * 8; return <g key={l}><text x={cx} y={cy} fontSize={2.1} fill={MUTED}>{l}</text><text x={cx} y={cy + 3.6} fontSize={2.9} fontWeight={600}>{v || '—'}</text></g> })}
      {g.obs && <text x={W - m - 2} y={m + headH - 2} fontSize={2.3} textAnchor="end" fill={MUTED}>{g.obs}</text>}
      {/* colonnes : titres */}
      <text x={m + axW / 2} y={m + headH + 6} fontSize={2.4} fontWeight={700} textAnchor="middle">Prof.</text>
      <text x={m + axW / 2} y={m + headH + 9} fontSize={2} textAnchor="middle" fill={MUTED}>(m)</text>
      <text x={m + axW + litW / 2} y={m + headH + 6} fontSize={2.6} fontWeight={700} textAnchor="middle">Lithologie</text>
      {tracks.map((t, ti) => {
        const x0 = trkX0 + ti * (trkW + 2)
        const cs = curves.filter((c) => c.c.track === t.key)
        return (
          <g key={t.key}>
            <text x={x0} y={m + headH + 5.5} fontSize={2.6} fontWeight={700} fill={t.col}>{t.title}</text>
            {cs.map((c, ci) => (
              <g key={c.c.id}><rect x={x0} y={m + headH + 7.4 + ci * 4} width={2} height={2} fill={c.c.color} />
                <text x={x0 + 3} y={m + headH + 9.2 + ci * 4} fontSize={2.1}>{c.c.label} <tspan fill={MUTED}>{c.log ? c.lo.toExponential(0) : c.lo}–{c.log ? c.hi.toExponential(0) : c.hi} {c.c.unit}</tspan></text></g>
            ))}
          </g>
        )
      })}
      {/* cadre et graduations */}
      <rect x={m + axW} y={top} width={W - 2 * m - axW} height={bottom - top} fill="none" stroke={INK} strokeWidth={0.3} />
      <line x1={m + axW + litW + 2} x2={m + axW + litW + 2} y1={top} y2={bottom} stroke={INK} strokeWidth={0.2} />
      {eqW > 0 && <text x={m + axW + litW + 4 + eqW / 2 - 1} y={m + headH + 5.5} fontSize={2.6} fontWeight={700} textAnchor="middle" fill="#2e9e3e">Équipement</text>}
      {eqW > 0 && <rect x={m + axW + litW + 4} y={top} width={eqW - 1.5} height={bottom - top} fill="none" stroke={INK} strokeWidth={0.2} />}
      {ticks.map((t) => <g key={t}><line x1={m + axW} x2={W - m} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={0.15} /><text x={m + axW - 1} y={y(t) + 0.9} fontSize={2.3} textAnchor="end">{t.toLocaleString('fr-FR')}</text></g>)}
      <g clipPath={`url(#${cid})`}>
        {strata.map((t) => {
          const l = lay(t.layerId), ya = y(Math.max(t.top, z0)), yb = y(Math.min(t.base, z1))
          return <g key={t.id}><rect x={m + axW} y={ya} width={litW} height={yb - ya} fill={l?.color ?? '#ccc'} stroke={INK} strokeWidth={0.25} />
            {yb - ya > 4 && <text x={m + axW + litW / 2} y={(ya + yb) / 2 + 0.9} fontSize={2.5} textAnchor="middle" fill="#111">{l?.name}</text>}
            {yb - ya > 9 && <text x={m + axW + litW / 2} y={(ya + yb) / 2 + 4} fontSize={1.9} textAnchor="middle" fill="#444">{t.top}–{t.base} m</text>}</g>
        })}
        {sd.equip && eqW > 0 && <EquipDraw equip={sd.equip} x={m + axW + litW + 4} w={eqW - 1.5} Y={y} z0={z0} z1={z1} u={1} id={`p-${sd.id}-${page}`} />}
        {tracks.map((t, ti) => {
          const x0 = trkX0 + ti * (trkW + 2)
          return (
            <g key={t.key}>
              {strata.map((q) => <rect key={q.id} x={x0} y={y(Math.max(q.top, z0))} width={trkW} height={y(Math.min(q.base, z1)) - y(Math.max(q.top, z0))} fill={lay(q.layerId)?.color ?? '#ccc'} fillOpacity={0.16} />)}
              {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={x0 + f * trkW} x2={x0 + f * trkW} y1={top} y2={bottom} stroke={GRID} strokeWidth={0.12} strokeDasharray="0.8 1" />)}
              <rect x={x0} y={top} width={trkW} height={bottom - top} fill="none" stroke={INK} strokeWidth={0.2} />
              {curves.filter((c) => c.c.track === t.key).map((c) => {
                const px = (v: number) => x0 + 1 + (((c.log ? Math.log10(v) - Math.log10(c.lo) : v - c.lo) / ((c.log ? Math.log10(c.hi) - Math.log10(c.lo) : c.hi - c.lo) || 1)) * (trkW - 2))
                const pts = c.pts.filter((p) => p.z >= z0 - 0.3 && p.z <= z1 + 0.3)
                const poly = pts.map((p) => `${px(p.v).toFixed(2)},${y(p.z).toFixed(2)}`).join(' ')
                return (
                  <g key={c.c.id}>
                    {(c.c.style === 'line' || c.c.style === 'linepts') && pts.length > 1 && <polyline points={poly} fill="none" stroke={c.c.color} strokeWidth={0.3} strokeLinejoin="round" />}
                    {c.c.style === 'mark' && pts.length > 1 && <polyline points={poly} fill="none" stroke={c.c.color} strokeWidth={0.15} strokeDasharray="0.8 0.8" opacity={0.6} />}
                    {(c.c.style === 'mark' || c.c.style === 'linepts') && pts.map((p, i) => <g key={i}><circle cx={px(p.v)} cy={y(p.z)} r={0.9} fill={c.c.color} stroke="#fff" strokeWidth={0.15} />{o.values && <text x={px(p.v) + 1.4} y={y(p.z) + 0.8} fontSize={1.9}>{fmtP(p.v, c.c.p)}</text>}</g>)}
                  </g>
                )
              })}
            </g>
          )
        })}
        {ok(sd.nappe) && sd.nappe >= z0 && sd.nappe <= z1 && <g><line x1={m + axW} x2={W - m} y1={y(sd.nappe)} y2={y(sd.nappe)} stroke="#2563eb" strokeWidth={0.4} strokeDasharray="2 1" /><path d={`M${m + axW + 1} ${y(sd.nappe) - 1.6} l2.6 0 l-1.3 2.2 z`} fill="#2563eb" /><text x={W - m - 1} y={y(sd.nappe) - 0.8} fontSize={2.2} textAnchor="end" fill="#2563eb">nappe {sd.nappe} m</text></g>}
      </g>
      {z1 >= depthMax(sd) - 1e-6 && <text x={m + axW + 1} y={bottom + 3.6} fontSize={2.5} fontWeight={700}>Fin à {depthMax(sd).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m</text>}
      <text x={m} y={H - m + 4} fontSize={2.1} fill={MUTED}>{project.name} · échelle 1/{o.scale}</text>
      <text x={W - m} y={H - m + 4} fontSize={2.1} fill={MUTED} textAnchor="end">{new Date().toLocaleDateString('fr-FR')} · Page {page + 1} / {pages}</text>
    </svg>
  )
}

export function PrintPage() {
  const project = useProject((s) => s.project)
  const ui = useUI()
  const sel = ui.printSel.filter((id) => project.sondages.some((s) => s.id === id))
  const picked = sel.length ? sel : project.sondages.slice(0, 1).map((s) => s.id)
  const [hdrSel, setHdrSel] = React.useState('')
  const [W0, H0] = SIZES[ui.printFmt]
  const [W, H] = ui.printOri === 'landscape' ? [W0, H0] : [H0, W0]

  const sheets = React.useMemo(() => picked.flatMap((id) => {
    const base = project.sondages.find((s) => s.id === id)
    if (!base) return []
    const sd = viewOf(project, base, ui.printAll)
    const curves = curvesFor(project, sd)
    const tracks = TRACKS.filter((t) => curves.some((c) => c.c.track === t.key))
    const maxLeg = Math.max(1, ...tracks.map((t) => curves.filter((c) => c.c.track === t.key).length))
    const z0 = ui.printZ0 ?? 0, z1 = ui.printZ1 ?? Math.max(1, Math.ceil(depthMax(sd) * 2) / 2)
    const o = { scale: ui.printScale, z0, z1, W, H, margin: ui.printMargin, step: ui.printStep, values: ui.printValues, hdr: ui.printHdr[id] ?? {} }
    const titleH = 6 + 4 * maxLeg + 4
    const avail = H - o.margin * 2 - 30 - titleH - 8
    const perPage = Math.max(0.5, (avail * o.scale) / 1000)
    const pages: [number, number][] = []
    for (let z = z0; z < z1 - 1e-6; z += perPage) pages.push([z, Math.min(z1, z + perPage)])
    if (!pages.length) pages.push([z0, Math.max(z1, z0 + 1)])
    return pages.map((pg, i) => ({ key: `${id}-${i}`, sd, curves, o, page: i, pages: pages.length, z0: pg[0], z1: pg[1], maxLeg, id }))
  }), [project, picked.join(), ui.printAll, ui.printZ0, ui.printZ1, ui.printScale, ui.printMargin, ui.printStep, ui.printValues, ui.printHdr, W, H]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!project.sondages.length) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<Layers />} title="Aucune coupe à imprimer" description="Créez des sondages avec des strates, ou chargez la démonstration." /></div>

  const toggle = (id: string) => ui.set({ printSel: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id] })
  const hdrId = picked.includes(hdrSel) ? hdrSel : picked[0]
  const hdr = ui.printHdr[hdrId] ?? {}
  const setHdr = (k: string, v: string) => ui.set({ printHdr: { ...ui.printHdr, [hdrId]: { ...hdr, [k]: v } } })

  const MODEL_KEYS = ['printScale', 'printZ0', 'printZ1', 'printFmt', 'printOri', 'printMargin', 'printStep', 'printAll', 'printValues'] as const
  const saveModel = () => { const n = window.prompt('Nom du modèle de coupe :'); if (!n?.trim()) return; const cur = useUI.getState() as unknown as Record<string, unknown>; ui.set({ printModels: { ...ui.printModels, [n.trim()]: Object.fromEntries(MODEL_KEYS.map((k) => [k, cur[k]])) } }); toast.success(`Modèle « ${n.trim()} » enregistré`) }
  const loadModel = (n: string) => { const m = ui.printModels[n]; if (m) ui.set(m as never) }
  const pickLogo = (f?: File) => { if (!f) return; const fr = new FileReader(); fr.onload = () => ui.set({ printLogo: String(fr.result) }); fr.readAsDataURL(f) }
  const exportSvg = () => {
    const nodes = Array.from(document.querySelectorAll('#print-area svg.print-page')) as SVGSVGElement[]
    if (!nodes.length) return
    const out = nodes.map((n, i) => { const c = n.cloneNode(true) as SVGSVGElement; c.removeAttribute('style'); c.removeAttribute('class'); c.setAttribute('x', '0'); c.setAttribute('y', String(i * (H + 5))); c.setAttribute('width', String(W)); c.setAttribute('height', String(H)); return new XMLSerializer().serializeToString(c) })
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${nodes.length * (H + 5)}" width="${W}mm" height="${nodes.length * (H + 5)}mm">${out.join('')}</svg>`
    download(resolveCssVars(svg), `${slug(project.name)}_coupes_${stamp()}.svg`, 'image/svg+xml')
    toast.success('Coupes exportées (.svg)')
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
      <style>{`@page { size: ${ui.printFmt} ${ui.printOri}; margin: 0 }`}</style>
      <PageHeader title="Coupes de sondage imprimables" description={`${picked.length} coupe(s) · ${sheets.length} page(s) ${ui.printFmt} ${ui.printOri === 'landscape' ? 'paysage' : 'portrait'}. Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.`}
        actions={<><Button variant="outline" onClick={exportSvg}><Download /> SVG</Button><Button onClick={() => window.print()}><Printer /> Imprimer / PDF</Button></>} />
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">1 · Coupes à imprimer</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <div className="flex gap-1.5"><Button size="xs" variant="outline" onClick={() => ui.set({ printSel: project.sondages.map((s) => s.id) })}>Tout</Button><Button size="xs" variant="outline" onClick={() => ui.set({ printSel: [] })}>Aucun</Button></div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto scroll-thin">
                {project.sondages.map((s) => <label key={s.id} className={cn('flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent', picked.includes(s.id) && 'bg-primary/5')}><Checkbox checked={picked.includes(s.id)} onCheckedChange={() => toggle(s.id)} /><span className="flex-1">{s.name}</span><span className="text-xs text-muted-foreground">{s.grp}</span></label>)}
              </div>
            </CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">2 · Échelle et page</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              <Field label="Échelle verticale 1/"><NumInput className="h-9 border-input text-left" value={ui.printScale} decimals={0} min={10} max={2000} onCommit={(v) => v && ui.set({ printScale: v })} /></Field>
              <Field label="Pas des graduations (m)"><NumInput className="h-9 border-input text-left" value={ui.printStep || null} decimals={2} placeholder="auto" onCommit={(v) => ui.set({ printStep: v ?? 0 })} /></Field>
              <Field label="Profondeur début (m)"><NumInput className="h-9 border-input text-left" value={ui.printZ0} placeholder="0" onCommit={(v) => ui.set({ printZ0: v })} /></Field>
              <Field label="Profondeur fin (m)"><NumInput className="h-9 border-input text-left" value={ui.printZ1} placeholder="auto" onCommit={(v) => ui.set({ printZ1: v })} /></Field>
              <Field label="Format"><Select value={ui.printFmt} onValueChange={(v) => ui.set({ printFmt: v as 'A4' | 'A3' })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="A4">A4</SelectItem><SelectItem value="A3">A3</SelectItem></SelectContent></Select></Field>
              <Field label="Orientation"><Select value={ui.printOri} onValueChange={(v) => ui.set({ printOri: v as 'landscape' | 'portrait' })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="landscape">Paysage</SelectItem><SelectItem value="portrait">Portrait</SelectItem></SelectContent></Select></Field>
              <Field label="Marges (mm)"><NumInput className="h-9 border-input text-left" value={ui.printMargin} decimals={0} min={0} max={30} onCommit={(v) => ui.set({ printMargin: v ?? 8 })} /></Field>
              <div className="col-span-2 space-y-2 text-sm">
                <label className="flex items-center gap-2"><Switch checked={ui.printValues} onCheckedChange={(v) => ui.set({ printValues: v })} /> Valeurs à côté des points</label>
                <label className="flex items-center gap-2"><Switch checked={ui.printAll} onCheckedChange={(v) => ui.set({ printAll: v })} /> Inclure les essais « à revoir »</label>
              </div>
            </CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Modèles et logo</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Select onValueChange={loadModel}><SelectTrigger className="h-9 flex-1"><SelectValue placeholder={Object.keys(ui.printModels).length ? 'Charger un modèle…' : 'Aucun modèle enregistré'} /></SelectTrigger><SelectContent>{Object.keys(ui.printModels).map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select>
                <Button variant="outline" size="icon" aria-label="Enregistrer les réglages comme modèle" title="Enregistrer les réglages actuels comme modèle" onClick={saveModel}><Save /></Button>
                {Object.keys(ui.printModels).length > 0 && <Button variant="outline" size="icon" aria-label="Supprimer un modèle" title="Supprimer un modèle" onClick={() => { const n = window.prompt('Modèle à supprimer :', Object.keys(ui.printModels)[0]); if (n && ui.printModels[n]) { const { [n]: _x, ...rest } = ui.printModels; void _x; ui.set({ printModels: rest }) } }}><Trash2 /></Button>}
              </div>
              <div className="flex items-center gap-2">
                {ui.printLogo ? <img src={ui.printLogo} alt="Logo" className="h-9 max-w-[120px] rounded border bg-white object-contain p-0.5" /> : <span className="text-xs text-muted-foreground">Aucun logo</span>}
                <label className="inline-flex"><input type="file" accept="image/*" hidden onChange={(e) => { pickLogo(e.target.files?.[0]); e.target.value = '' }} /><span className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-medium hover:bg-accent"><ImagePlus className="h-3.5 w-3.5" /> Logo…</span></label>
                {ui.printLogo && <Button size="xs" variant="ghost" onClick={() => ui.set({ printLogo: '' })}>Retirer</Button>}
              </div>
            </CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">3 · En-tête</CardTitle></CardHeader>
            <CardContent className="grid gap-3">
              <Field label="Sondage à renseigner"><Select value={hdrId} onValueChange={setHdrSel}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{picked.map((id) => <SelectItem key={id} value={id}>{project.sondages.find((s) => s.id === id)?.name}</SelectItem>)}</SelectContent></Select></Field>
              {picked.length > 1 && <Button variant="outline" size="sm" onClick={() => { const src = ui.printHdr[hdrId] ?? {}; const next = { ...ui.printHdr }; picked.forEach((id) => { next[id] = { ...src, obs: next[id]?.obs ?? '' } }); ui.set({ printHdr: next }); toast.success('En-tête copié aux autres coupes (observation conservée)') }}>Copier cet en-tête aux autres coupes</Button>}
              {HDR_FIELDS.map(([k, l]) => <Field key={k} label={l}><Input className="h-9" value={hdr[k] ?? ''} onChange={(e) => setHdr(k, e.target.value)} /></Field>)}
              <p className="text-xs text-muted-foreground">Le dossier est le nom du projet ; la cote de tête vient de la fiche du sondage. Chaque coupe a son propre en-tête.</p>
            </CardContent></Card>
        </div>
        <div id="print-area" className="space-y-4">
          {sheets.map((s) => <Page key={s.key} project={project} sd={s.sd} curves={s.curves} o={s.o} page={s.page} pages={s.pages} z0={s.z0} z1={s.z1} maxLeg={s.maxLeg} logo={ui.printLogo} />)}
          {!sheets.length && <EmptyState icon={<PrinterIcon />} title="Cochez au moins une coupe" />}
        </div>
      </div>
    </div>
  )
}
