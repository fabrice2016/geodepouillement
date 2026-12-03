import * as React from 'react'
import { useUI } from '@/store/ui'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { ChartSpline, Copy, Download, FileDown, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { EmptyState, Field, PageHeader } from '@/components/common'
import { depthMax, groupColor, stats } from '@/core/calc'
import { paramOptions, pointsOf } from '@/features/iso/field'
import { gdLire } from '@/features/guide/guide'
import { CAT, computeEssai, depOf } from '@/core/raw/api'
import { rawActions } from '@/store/raw'
import { resolveCssVars } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { useVisible } from '@/lib/useVisible'
import { cn, fmtNum } from '@/lib/utils'

const PAL = ['#2563eb', '#ea580c', '#16a34a', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#65a30d', '#4f46e5', '#0d9488', '#b45309']

/** Profils en profondeur : un paramètre, plusieurs sondages superposés */
export function ProfilsPage() {
  const { project, list } = useVisible()
  const opts = React.useMemo(() => paramOptions(project, list), [project, list])
  const [sel, setSel] = React.useState('')
  const [pick, setPick] = React.useState<string[] | null>(null)
  const [log, setLog] = React.useState(false)
  const [byGroup, setByGroup] = React.useState(true)
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [adjust, setAdjust] = React.useState(false)
  const dragRef = React.useRef<{ eid: string; x0: number; y0: number; on: boolean; lock: 'v' | 'z' | 'both' | null; z0: number; c0: number | null } | null>(null)
  const cur = opts.find((o) => o.id === sel) ?? opts[0]
  // sélections rectangulaires (profondeur × valeur) et leur synthèse
  const [sels, setSels] = React.useState<Selection[]>([])
  const [draw, setDraw] = React.useState<{ a: [number, number]; b: [number, number] } | null>(null)
  const drawRef = React.useRef<{ a: [number, number]; b: [number, number] } | null>(null)
  const [byLayer, setByLayer] = React.useState(true)
  const [lab, setLab] = React.useState<'none' | 'val' | 'sd' | 'both' | 'z'>('none')
  const [extra, setExtra] = React.useState<string[]>([])
  const [merged, setMerged] = React.useState(true) // paramètres superposés dans un tableau unique
  React.useEffect(() => { setSels([]) }, [cur?.id])

  const C = cur ? CAT[cur.test] : null
  const canAdjust = !!cur && !!C && !C.profile && C.sorties.some((q) => q.k === cur.param.id)
  const editing = adjust && canAdjust
  const series = React.useMemo(() => {
    if (!cur) return []
    if (editing) {
      const es = depOf(project).essais
      return list.map((s, i) => ({ s, i, pts: es.filter((e) => e.sd === s.id && e.key === cur.test && e.statut !== 'ecarte').map((e) => { const v = computeEssai(project, e).out[cur.param.id]; return typeof v === 'number' ? { z: e.z, v, eid: e.id, adj: e.ovr?.[cur.param.id] != null } : null }).filter(Boolean).sort((a, b) => a!.z - b!.z) as { z: number; v: number; eid: string; adj: boolean }[] })).filter((x) => x.pts.length)
    }
    return list.map((s, i) => ({ s, pts: pointsOf(project, s, cur, 0.25) as { z: number; v: number; eid?: string; adj?: boolean }[], i })).filter((x) => x.pts.length)
  }, [project, list, cur, editing])
  const on = (id: string) => (pick ? pick.includes(id) : true)
  const shown = series.filter((x) => on(x.s.id))
  if (!list.length || !cur) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<ChartSpline />} title="Pas de profil à tracer" description="Il faut un paramètre avec au moins 3 mesures dans les sondages affichés." /></div>

  const W = 760, H = 620, L = 54, R = 20, T = 28, B = 40
  const zmax = Math.max(2, Math.ceil(Math.max(...shown.map((x) => depthMax(x.s)), 1)))
  const vals = shown.flatMap((x) => x.pts.map((p) => p.v))
  const useLog = log && vals.every((v) => v > 0)
  const lo = useLog ? Math.pow(10, Math.floor(Math.log10(Math.min(...vals, 1)))) : Math.min(0, ...vals)
  const hi = useLog ? Math.pow(10, Math.ceil(Math.log10(Math.max(...vals, 1)))) : (() => { const m = Math.max(...vals, 1), e = Math.pow(10, Math.floor(Math.log10(m))), f = m / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e })()
  const X = (v: number) => L + (((useLog ? Math.log10(v) - Math.log10(lo) : v - lo) / ((useLog ? Math.log10(hi) - Math.log10(lo) : hi - lo) || 1)) * (W - L - R))
  const Y = (z: number) => T + (z / zmax) * (H - T - B)
  const colOf = (x: (typeof series)[number]) => (byGroup && x.s.grp ? groupColor(project, x.s.grp) : PAL[x.i % PAL.length])
  const toSvg = (ev: React.PointerEvent): [number, number] => { const sv = svgRef.current!; const pt = sv.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(sv.getScreenCTM()!.inverse()); return [Math.max(L, Math.min(W - R, q.x)), Math.max(T, Math.min(H - B, q.y))] }
  const Xinv = (px: number) => { const t = (px - L) / (W - L - R); return useLog ? Math.pow(10, Math.log10(lo) + t * (Math.log10(hi) - Math.log10(lo))) : lo + t * (hi - lo) }
  const Zinv = (py: number) => ((py - T) / (H - T - B)) * zmax
  const layerAt = (sd: (typeof list)[number], z: number) => { const st = [...sd.strata].sort((a, b) => a.top - b.top); const q = st.find((t) => z >= t.top - 1e-9 && z < t.base) ?? st.filter((t) => z >= t.top).pop(); return project.layers.find((l) => l.id === q?.layerId)?.name ?? '(hors couche)' }
  const ptsIn = (q: { z0: number; z1: number; v0: number; v1: number }) => shown.flatMap((x) => x.pts.filter((p) => p.z >= q.z0 && p.z <= q.z1 && p.v >= q.v0 && p.v <= q.v1).map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) })))
  const layerRows = (src: { s: (typeof list)[number]; pts: { z: number; v: number }[] }[] = shown) => {
    const all = src.flatMap((x) => x.pts.map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) })))
    const order = project.layers.map((l) => l.name)
    return [...new Set(all.map((p) => p.layer))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999)).map((nm) => ({ key: 'L:' + nm, name: nm, col: project.layers.find((l) => l.name === nm)?.color ?? '#9ca3af', pts: all.filter((p) => p.layer === nm), layer: true }))
  }
  const fmtV = (v: number) => fmtNum(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)
  const extraOpts = extra.map((id) => opts.find((o) => o.id === id)).filter((o): o is NonNullable<typeof o> => !!o && o.id !== cur.id)
  const xt = Array.from({ length: 6 }, (_, i) => (useLog ? Math.pow(10, Math.log10(lo) + (i / 5) * (Math.log10(hi) - Math.log10(lo))) : lo + (i / 5) * (hi - lo)))
  const zt = Array.from({ length: Math.floor(zmax / (zmax > 30 ? 5 : 2)) + 1 }, (_, i) => i * (zmax > 30 ? 5 : 2))

  const exportSvg = () => {
    if (!svgRef.current) return
    const c = svgRef.current.cloneNode(true) as SVGSVGElement
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#ffffff'); c.insertBefore(bg, c.firstChild)
    download(resolveCssVars(new XMLSerializer().serializeToString(c)), `${slug(project.name)}_profils_${slug(cur.param.l)}_${stamp()}.svg`, 'image/svg+xml'); toast.success('Profils exportés (.svg)')
  }
  const exportCsv = () => {
    const lines = [['Sondage', 'Groupe', 'z (m)', `${cur.param.l}${cur.unit ? ` (${cur.unit})` : ''}`]]
    shown.forEach((x) => x.pts.forEach((p) => lines.push([x.s.name, x.s.grp ?? '', String(p.z).replace('.', ','), String(p.v).replace('.', ',')])))
    download('﻿' + lines.map((r) => r.join(';')).join('\r\n'), `${slug(project.name)}_profils_${slug(cur.param.l)}_${stamp()}.csv`, 'text/csv;charset=utf-8'); toast.success('Profils exportés (.csv)')
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader title="Profils en profondeur" description="Un même paramètre pour plusieurs sondages, superposés sur un axe de profondeur commun : repérez les écarts et les tendances entre sondages."
        actions={<><Button variant="outline" onClick={exportCsv}><FileDown /> CSV</Button><Button variant="outline" onClick={exportSvg}><Download /> SVG</Button></>} />
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Paramètre" className="w-80"><Select value={cur.id} onValueChange={setSel}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{opts.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}{o.unit ? ` (${o.unit})` : ''} · {o.n}</SelectItem>)}</SelectContent></Select></Field>
        {cur.param.log ? <label className="flex items-center gap-2 pb-2 text-sm"><Switch checked={log} onCheckedChange={setLog} /> Échelle logarithmique</label> : null}
        {canAdjust && <label className="flex items-center gap-2 pb-2 text-sm" title="Glisser un point : horizontalement pour ajuster la valeur, verticalement pour changer la profondeur de l’essai"><Switch checked={adjust} onCheckedChange={setAdjust} /> Ajuster les points à la souris</label>}
        <label className="flex items-center gap-2 pb-2 text-sm"><Switch checked={byGroup} onCheckedChange={setByGroup} /> Couleur par groupe</label>
        <Field label="Étiquettes des points" className="w-48"><Select value={lab} onValueChange={(v) => setLab(v as typeof lab)}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Aucune</SelectItem><SelectItem value="val">Valeur</SelectItem><SelectItem value="sd">Nom du sondage</SelectItem><SelectItem value="both">Sondage et valeur</SelectItem><SelectItem value="z">Profondeur</SelectItem></SelectContent></Select></Field>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <Card className="overflow-auto p-2 scroll-thin">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto max-h-[calc(100vh-17rem)] w-full max-w-[900px] select-none" style={{ touchAction: 'none' }} role="img" aria-label={`Profils de ${cur.label}`}>
            {zt.map((z) => <g key={z}><line x1={L} x2={W - R} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" /><text x={L - 6} y={Y(z) + 3.5} textAnchor="end" fontSize={11} fill="hsl(var(--muted-foreground))">{z}</text></g>)}
            {xt.map((v, i) => <g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke="hsl(var(--border))" strokeDasharray="2 3" /><text x={X(v)} y={H - B + 15} textAnchor="middle" fontSize={11} fill="hsl(var(--muted-foreground))">{fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0)}</text></g>)}
            <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="none" stroke="hsl(var(--border))" />
            <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={12} fill="hsl(var(--foreground))">{cur.param.l}{cur.unit ? ` (${cur.unit})` : ''}</text>
            <text transform={`translate(13 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill="hsl(var(--foreground))">Profondeur (m/TN)</text>
            {shown.map((x) => (
              <g key={x.s.id}>
                {x.pts.length > 1 && <polyline fill="none" stroke={colOf(x)} strokeWidth={1.5} strokeOpacity={0.85} strokeLinejoin="round" points={x.pts.map((p) => `${X(p.v)},${Y(p.z)}`).join(' ')} />}
                {!editing && x.pts.filter((_, k) => x.pts.length <= 40 || k % Math.ceil(x.pts.length / 14) === 0).map((p, k) => <Mark key={'m' + k} k={x.i} x={X(p.v)} y={Y(p.z)} col={colOf(x)} />)}
                {lab !== 'none' && x.pts.filter((_, k) => x.pts.length <= 40 || k % Math.ceil(x.pts.length / 14) === 0).map((p, k) => { const t = lab === 'val' ? fmtV(p.v) : lab === 'sd' ? x.s.name : lab === 'z' ? `${fmtNum(p.z, 1)} m` : `${x.s.name} · ${fmtV(p.v)}`; const right = X(p.v) > W - R - 90
                  return <text key={'t' + k} x={X(p.v) + (right ? -7 : 7)} y={Y(p.z) - 5} textAnchor={right ? 'end' : 'start'} fontSize={10.5} fontWeight={600} fill={colOf(x)} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke" pointerEvents="none">{t}</text> })}
                {editing && x.pts.length <= 40 && x.pts.map((p, k) => <circle key={k} cx={X(p.v)} cy={Y(p.z)} r={editing ? 5 : 3.2} fill={p.adj ? '#fff' : colOf(x)} stroke={p.adj ? colOf(x) : 'hsl(var(--background))'} strokeWidth={p.adj ? 2.2 : 1} style={editing && p.eid ? { cursor: 'move', touchAction: 'none' } : undefined}
                  onPointerDown={editing && p.eid ? (ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); const e0 = depOf(project).essais.find((q) => q.id === p.eid)!; dragRef.current = { eid: p.eid!, x0: ev.clientX, y0: ev.clientY, on: false, lock: null, z0: e0.z, c0: p.v } } : undefined}
                  onPointerMove={editing ? (ev) => { const d = dragRef.current; if (!d || !svgRef.current) return; const dx = Math.abs(ev.clientX - d.x0), dy = Math.abs(ev.clientY - d.y0); if (!d.on && dx + dy < 8) return; d.on = true; if (!d.lock) d.lock = dx > dy * 1.4 ? 'v' : dy > dx * 1.4 ? 'z' : 'both'
                    const r = svgRef.current.getBoundingClientRect(), px = ((ev.clientX - r.left) * W) / r.width, py = ((ev.clientY - r.top) * H) / r.height
                    const val = lo + ((px - L) / (W - L - R)) * (hi - lo), z = ((py - T) / (H - T - B)) * zmax
                    rawActions.patch(d.eid, (e) => { if (d.lock !== 'v') e.z = Math.max(0, Math.round(z * 20) / 20); if (d.lock !== 'z') { const dec = cur.param.d === 'sci' ? 4 : (cur.param.d as number) + 1; e.ovr = { ...(e.ovr ?? {}), [cur.param.id]: Math.max(0, +val.toFixed(dec)) } } }, 'lazy') } : undefined}
                  onPointerUp={editing ? () => { const d = dragRef.current; dragRef.current = null; if (d?.on) toast.success('Essai ajusté', { description: 'Valeur ajustée à la main : rétablissez le calcul depuis la fiche de l’essai.' }) } : undefined}><title>{`${x.s.name} · z=${fmtNum(p.z)} m · ${fmtNum(p.v, 2)} ${cur.unit}${p.adj ? ' (ajustée)' : ''}`}</title></circle>)}
              </g>
            ))}
            {/* sélections */}
            {!editing && <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" style={{ cursor: 'crosshair' }}
              onPointerDown={(ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); const q = toSvg(ev); drawRef.current = { a: q, b: q }; setDraw(drawRef.current) }}
              onPointerMove={(ev) => { if (drawRef.current) { drawRef.current = { a: drawRef.current.a, b: toSvg(ev) }; setDraw(drawRef.current) } }}
              onPointerCancel={() => { drawRef.current = null; setDraw(null) }}
              onPointerUp={(ev) => { const dr = drawRef.current; drawRef.current = null; setDraw(null); if (!dr) return; const [ax, ay] = dr.a, [bx, by] = toSvg(ev); if (Math.abs(ax - bx) < 6 || Math.abs(ay - by) < 6) return
                const v0 = Xinv(Math.min(ax, bx)), v1 = Xinv(Math.max(ax, bx)), z0 = Zinv(Math.min(ay, by)), z1 = Zinv(Math.max(ay, by))
                const pts = ptsIn({ z0, z1, v0, v1 }); if (!pts.length) { toast.info('Aucun point dans la sélection'); return }
                const nb = new Map<string, number>(); pts.forEach((p) => nb.set(p.layer, (nb.get(p.layer) ?? 0) + 1))
                const dom = [...nb.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
                setSels((S) => { const used = new Set(S.map((q) => q.name)); let nm = dom || `Sélection ${S.length + 1}`; if (used.has(nm)) nm = `${nm} (${S.length + 1})`; return [...S, { id: Math.random().toString(36).slice(2, 8), name: nm, z0, z1, v0, v1, col: SELCOL[S.length % SELCOL.length] }] }) }} />}
            {sels.map((q) => <g key={q.id} pointerEvents="none"><rect x={X(q.v0)} y={Y(q.z0)} width={X(q.v1) - X(q.v0)} height={Y(q.z1) - Y(q.z0)} fill={q.col} fillOpacity={0.1} stroke={q.col} strokeWidth={1.5} strokeDasharray="5 3" /><text x={X(q.v0) + 4} y={Y(q.z0) + 13} fontSize={11} fontWeight={600} fill={q.col}>{q.name}</text></g>)}
            {sels.flatMap((q) => ptsIn(q).map((p, k) => <circle key={q.id + k} cx={X(p.v)} cy={Y(p.z)} r={4.2} fill="none" stroke={q.col} strokeWidth={1.6} pointerEvents="none" />))}
            {draw && <rect x={Math.min(draw.a[0], draw.b[0])} y={Math.min(draw.a[1], draw.b[1])} width={Math.abs(draw.a[0] - draw.b[0])} height={Math.abs(draw.a[1] - draw.b[1])} fill="hsl(var(--primary))" fillOpacity={0.08} stroke="hsl(var(--primary))" strokeDasharray="4 3" pointerEvents="none" />}
          </svg>
          {!editing && <p className="px-2 pb-1 text-xs text-muted-foreground">Tracez un rectangle sur le graphique pour sélectionner des points : la synthèse de chaque sélection s’affiche sous le graphique.</p>}
        </Card>
        <Card className="p-3">
          <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">Sondages ({shown.length}/{series.length})</span>
            <span className="flex gap-1"><Button variant="ghost" size="xs" onClick={() => setPick(null)}>Tout cocher</Button><Button variant="ghost" size="xs" onClick={() => setPick([])}>Aucun</Button></span></div>
          <div className="max-h-[540px] space-y-0.5 overflow-y-auto scroll-thin">
            {series.map((x) => <label key={x.s.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={on(x.s.id)} onCheckedChange={(c) => setPick((p) => { const base = p ?? series.map((q) => q.s.id); return c ? [...new Set([...base, x.s.id])] : base.filter((id) => id !== x.s.id) })} /><svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true"><Mark k={x.i} x={0} y={0} col={colOf(x)} /></svg>{x.s.name}<span className="ml-auto text-xs text-muted-foreground">{x.pts.length}</span></label>)}
          </div>
        </Card>
      </div>
      {!(extraOpts.length > 0 && merged) && <SynthCard unit={cur.unit} label={cur.param.l} tp={[cur.test, cur.param.id]} rows={[
        ...sels.map((q) => ({ key: q.id, name: q.name, col: q.col, pts: ptsIn(q), onRename: (v: string) => setSels((S) => S.map((x) => (x.id === q.id ? { ...x, name: v } : x))), onDel: () => setSels((S) => S.filter((x) => x.id !== q.id)) })),
        ...(byLayer ? layerRows() : []),
      ]} byLayer={byLayer} setByLayer={setByLayer} clear={sels.length ? () => setSels([]) : undefined} file={`${slug(project.name)}_synthese_${slug(cur.param.l)}_${stamp()}`} />}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Superposer la synthèse d’autres paramètres</span>
        <Select value="" onValueChange={(v) => v && setExtra((E) => [...E.filter((q) => q !== v), v])}>
          <SelectTrigger className="h-8 w-72" aria-label="Ajouter un paramètre à la synthèse"><SelectValue placeholder="+ Ajouter un paramètre…" /></SelectTrigger>
          <SelectContent>{opts.filter((o) => o.id !== cur.id && !extra.includes(o.id)).map((o) => <SelectItem key={o.id} value={o.id}>{o.label}{o.unit ? ` (${o.unit})` : ''} · {o.n}</SelectItem>)}</SelectContent>
        </Select>
        {extraOpts.length > 0 && <label className="flex items-center gap-2 text-xs"><Switch checked={merged} onCheckedChange={setMerged} /> Tableau unique</label>}
        {extraOpts.length > 0 && <Button size="xs" variant="ghost" onClick={() => setExtra([])}>Tout retirer</Button>}
        {!extraOpts.length && <span className="text-xs text-muted-foreground">Les sélections tracées s’appliquent aux autres paramètres sur la même tranche de profondeur.</span>}
      </div>
      {extraOpts.length > 0 && merged && (() => {
        const defs = [{ o: cur, key: cur.id, pts: (q: Selection) => ptsIn(q), lay: layerRows() }, ...extraOpts.map((o) => {
          const src = list.filter((s) => on(s.id)).map((s) => ({ s, pts: pointsOf(project, s, o, 0.25) as { z: number; v: number }[] })).filter((x) => x.pts.length)
          return { o, key: o.id, pts: (q: Selection) => src.flatMap((x) => x.pts.filter((p) => p.z >= q.z0 && p.z <= q.z1).map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) }))), lay: layerRows(src) }
        })]
        const pl = (o: (typeof defs)[number]['o']) => `${o.param.l}${o.unit ? ` (${o.unit})` : ''}`
        const rows: SynthRow[] = []
        sels.forEach((q) => defs.forEach((d, i) => rows.push({ key: q.id + d.key, name: q.name, param: pl(d.o), tp: [d.o.test, d.o.param.id], col: q.col, pts: d.pts(q), ...(i === 0 ? { onRename: (v: string) => setSels((S) => S.map((x) => (x.id === q.id ? { ...x, name: v } : x))), onDel: () => setSels((S) => S.filter((x) => x.id !== q.id)) } : {}) })))
        if (byLayer) {
          const order = project.layers.map((l) => l.name)
          const names = [...new Set(defs.flatMap((d) => d.lay.map((r) => r.name)))].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999))
          names.forEach((nm) => defs.forEach((d) => { const r = d.lay.find((x) => x.name === nm); rows.push({ key: 'L:' + nm + d.key, name: nm, param: pl(d.o), tp: [d.o.test, d.o.param.id], col: project.layers.find((l) => l.name === nm)?.color ?? '#9ca3af', pts: r?.pts ?? [], layer: true }) }))
        }
        return <SynthCard key="merged" unit="" label={defs.map((d) => d.o.param.l).join(' · ')} rows={rows} byLayer={byLayer} setByLayer={setByLayer} clear={sels.length ? () => setSels([]) : undefined} file={`${slug(project.name)}_synthese_superposee_${stamp()}`} />
      })()}
      {!merged && extraOpts.map((o) => {
        const src = list.filter((s) => on(s.id)).map((s) => ({ s, pts: pointsOf(project, s, o, 0.25) as { z: number; v: number }[] })).filter((x) => x.pts.length)
        const inZ = (q: Selection) => src.flatMap((x) => x.pts.filter((p) => p.z >= q.z0 && p.z <= q.z1).map((p) => ({ sd: x.s.name, z: p.z, v: p.v, layer: layerAt(x.s, p.z) })))
        return <SynthCard key={o.id} unit={o.unit} label={o.param.l} tp={[o.test, o.param.id]} onRemove={() => setExtra((E) => E.filter((q) => q !== o.id))} rows={[
          ...sels.map((q) => ({ key: q.id, name: q.name, col: q.col, pts: inZ(q) })),
          ...(byLayer ? layerRows(src) : []),
        ]} byLayer={byLayer} setByLayer={setByLayer} file={`${slug(project.name)}_synthese_${slug(o.param.l)}_${stamp()}`} />
      })}
    </div>
  )
}

/* ---------- sélections et synthèse ---------- */
interface Selection { id: string; name: string; z0: number; z1: number; v0: number; v1: number; col: string }
const SELCOL = ['#dc2626', '#7c3aed', '#0891b2', '#ca8a04', '#db2777', '#16a34a', '#ea580c']
interface SynthRow { key: string; name: string; param?: string; tp?: [string, string]; col: string; pts: { sd: string; z: number; v: number; layer: string }[]; layer?: boolean; onRename?: (v: string) => void; onDel?: () => void }

function SynthCard({ rows: allRows, unit, label, tp: defTp, byLayer, setByLayer, clear, file, onRemove }: { rows: SynthRow[]; tp?: [string, string]; unit: string; label: string; byLayer: boolean; setByLayer: (v: boolean) => void; clear?: () => void; file: string; onRemove?: () => void }) {
  const ui = useUI()
  const hid = ui.pfHideCols
  const [rowOff, setRowOff] = React.useState<string[]>([])
  const rows = React.useMemo(() => allRows.filter((r) => !rowOff.includes(r.key)), [allRows, rowOff])
  const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !isFinite(v) ? '—' : fmtNum(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : d))
  const data = rows.map((r) => {
    const s = stats(r.pts.map((p) => p.v))
    const zs = r.pts.map((p) => p.z)
    const cnt = new Map<string, number>(); r.pts.forEach((p) => cnt.set(p.layer, (cnt.get(p.layer) ?? 0) + 1))
    const dom = r.layer ? r.name : [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    const tpr = r.tp ?? defTp
    const gd = tpr && s ? gdLire(tpr[0], tpr[1], r.pts.map((p) => p.v), dom) : null
    return { r, gd: gd ? gd.txt : '', s, cv: s && s.std !== null && s.mean ? (s.std / s.mean) * 100 : null, zr: zs.length ? `${fmtNum(Math.min(...zs), 1)} → ${fmtNum(Math.max(...zs), 1)}` : '—', nsd: new Set(r.pts.map((p) => p.sd)).size }
  })
  const withP = rows.some((r) => r.param)
  const hasGd = data.some((d) => d.gd)
  const ids = ['name', ...(withP ? ['param'] : []), 'sd', 'z', 'n', 'min', 'max', 'mean', 'std', 'cv', 'harm', 'geo', 'car', ...(hasGd ? ['gd'] : [])]
  const vis = ids.map((id) => id === 'name' || !hid.includes(id))
  const fullHead = ['Sélection / couche', ...(withP ? ['Paramètre'] : []), 'Sondages', 'Prof. (m)', 'Nb', 'Min', 'Max', 'Moy. arith.', 'Écart-type σ', 'Dispersion', 'Moy. harm.', 'Moy. géom.', 'Moy. − σ/2', ...(hasGd ? ['Guide ISO 22476'] : [])]
  const head = fullHead.filter((_, i) => vis[i])
  const menuCols: [string, string][] = ids.slice(1).map((id, i) => [id, fullHead[i + 1]])
  const cells = (d: (typeof data)[number]) => fullCells(d).filter((_, i) => vis[i])
  const fullCells = (d: (typeof data)[number]) => [d.r.name, ...(withP ? [d.r.param ?? ''] : []), String(d.nsd), d.zr, String(d.s?.n ?? 0), f(d.s?.min), f(d.s?.max), f(d.s?.mean), f(d.s?.std), d.cv === null ? '—' : `${fmtNum(d.cv, 0)} %`, f(d.s?.harm), f(d.s?.geo), d.s && d.s.std !== null ? f(d.s.mean - d.s.std / 2) : '—', ...(hasGd ? [d.gd || '—'] : [])]
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string, i: number) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${i < 3 + +withP ? 'left' : 'center'}">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${data.map((d, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${cells(d).map(td).join('')}</tr>`).join('')}</table>`
    const txt = [head, ...data.map(cells)].map((r) => r.join('\t')).join('\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Tableau copié : collez-le dans Word ou Excel') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Tableau copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  const csv = () => { download('﻿' + [head, ...data.map(cells)].map((r) => r.join(';')).join('\r\n'), file + '.csv', 'text/csv;charset=utf-8'); toast.success('Synthèse exportée (.csv)') }
  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="mr-auto"><div className="flex items-center gap-2 text-sm font-semibold">Synthèse · {label}{unit ? ` (${unit})` : ''}<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span></div><div className="text-xs text-muted-foreground">Une ligne par sélection tracée sur le graphique{byLayer ? ', puis une ligne par couche (tous les points affichés)' : ''}.</div></div>
        <label className="flex items-center gap-2 text-xs"><Switch checked={byLayer} onCheckedChange={setByLayer} /> Synthèse par couche</label>
        {clear && <Button size="sm" variant="ghost" onClick={clear}><Trash2 /> Effacer les sélections</Button>}
        <ColsTestsMenu cols={menuCols} hiddenCols={hid} onCols={(v) => ui.set({ pfHideCols: v })} tests={allRows.map((r) => [r.key, r.param ? `${r.name} · ${r.param}` : r.name] as [string, string])} offTests={rowOff} onTests={setRowOff} testsTitle="Sélections et couches prises en compte" />
        <Button size="sm" variant="outline" onClick={copy} disabled={!data.length}><Copy /> Copier le tableau</Button>
        <Button size="sm" variant="outline" onClick={csv} disabled={!data.length}><FileDown /> CSV</Button>
        {onRemove && <Button size="icon-sm" variant="ghost" aria-label={`Retirer la synthèse ${label}`} title="Retirer cette synthèse" onClick={onRemove}><X /></Button>}
      </div>
      {!data.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Tracez un rectangle sur le graphique pour créer une sélection, ou activez la synthèse par couche.</p> : (
        <div className="overflow-x-auto scroll-thin rounded-lg border">
          <table className="w-full text-sm">
            <thead><tr className="bg-[#3398a8] text-white">{fullHead.map((h, i) => vis[i] && <th key={h} className={cn('whitespace-nowrap px-2.5 py-2 text-xs font-semibold', i < 3 + +withP || (hasGd && i === fullHead.length - 1) ? 'text-left' : 'text-center')}>{h}</th>)}<th className="w-8" /></tr></thead>
            <tbody>
              {data.map((d, k) => (
                <tr key={d.r.key} className={cn(k % 2 ? 'bg-card' : 'bg-muted/60', d.r.layer && k > 0 && !data[k - 1].r.layer && 'border-t-2 border-foreground/20', withP && k > 0 && data[k - 1].r.name !== d.r.name && 'border-t border-foreground/20')}>
                  <td className="px-2.5 py-1.5"><span className={cn('flex items-center gap-2', withP && k > 0 && data[k - 1].r.name === d.r.name && 'opacity-0')}><span className={cn('h-2.5 w-2.5 shrink-0', d.r.layer ? 'rounded-sm' : 'rounded-full')} style={{ background: d.r.col }} />
                    {d.r.onRename ? <input className="w-36 rounded border border-transparent bg-transparent px-1 font-medium hover:border-input focus:border-input focus:outline-none" defaultValue={d.r.name} onBlur={(ev) => ev.target.value.trim() && d.r.onRename!(ev.target.value.trim())} aria-label="Nom de la sélection" /> : <b className="font-medium">{d.r.name}</b>}</span></td>
                  {fullCells(d).slice(1).map((c, i) => vis[i + 1] && <td key={i} className={cn('num whitespace-nowrap px-2.5 py-1.5', i < 2 + +withP ? 'text-left text-muted-foreground' : hasGd && i === fullHead.length - 2 ? 'text-left text-xs font-medium' : 'text-center')}>{c}</td>)}
                  <td className="px-1">{d.r.onDel && <Button variant="ghost" size="icon-sm" aria-label="Supprimer la sélection" onClick={d.r.onDel}><X /></Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{hasGd && 'Guide ISO 22476 : classe de la valeur (10e–90e centile des points, ou min–max s’il y en a peu) d’après la grille du terrain, choisie selon la couche. '}Dispersion = σ / moyenne. Usage courant au pressiomètre : E<sub>M</sub> en moyenne harmonique, p<sub>LM</sub>* en moyenne géométrique, valeur caractéristique prudente ≈ moyenne − σ/2.</p>
    </Card>
  )
}

/** Symbole d'une série (cercle, carré, triangle, losange…) : les sondages se distinguent aussi sans la couleur */
function Mark({ k, x, y, col }: { k: number; x: number; y: number; col: string }) {
  const r = 3.6, f = { fill: col, stroke: 'hsl(var(--background))', strokeWidth: 0.8 }
  switch (k % 5) {
    case 1: return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} {...f} />
    case 2: return <path d={`M${x} ${y - r - 0.6}L${x + r + 0.4} ${y + r}L${x - r - 0.4} ${y + r}Z`} {...f} />
    case 3: return <path d={`M${x} ${y - r - 0.8}L${x + r + 0.8} ${y}L${x} ${y + r + 0.8}L${x - r - 0.8} ${y}Z`} {...f} />
    case 4: return <path d={`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`} stroke={col} strokeWidth={2} />
    default: return <circle cx={x} cy={y} r={r} {...f} />
  }
}
