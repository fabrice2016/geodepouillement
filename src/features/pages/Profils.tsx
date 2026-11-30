import * as React from 'react'
import { ChartSpline, Download, FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { EmptyState, Field, PageHeader } from '@/components/common'
import { depthMax, groupColor } from '@/core/calc'
import { paramOptions, pointsOf } from '@/features/iso/field'
import { CAT, computeEssai, depOf } from '@/core/raw/api'
import { rawActions } from '@/store/raw'
import { resolveCssVars } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { useVisible } from '@/lib/useVisible'
import { fmtNum } from '@/lib/utils'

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
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <Card className="overflow-auto p-2 scroll-thin">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto max-h-[calc(100vh-17rem)] w-full max-w-[900px]" role="img" aria-label={`Profils de ${cur.label}`}>
            {zt.map((z) => <g key={z}><line x1={L} x2={W - R} y1={Y(z)} y2={Y(z)} stroke="hsl(var(--border))" /><text x={L - 6} y={Y(z) + 3.5} textAnchor="end" fontSize={11} fill="hsl(var(--muted-foreground))">{z}</text></g>)}
            {xt.map((v, i) => <g key={i}><line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke="hsl(var(--border))" strokeDasharray="2 3" /><text x={X(v)} y={H - B + 15} textAnchor="middle" fontSize={11} fill="hsl(var(--muted-foreground))">{fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0)}</text></g>)}
            <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="none" stroke="hsl(var(--border))" />
            <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={12} fill="hsl(var(--foreground))">{cur.param.l}{cur.unit ? ` (${cur.unit})` : ''}</text>
            <text transform={`translate(13 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill="hsl(var(--foreground))">Profondeur (m/TN)</text>
            {shown.map((x) => (
              <g key={x.s.id}>
                {x.pts.length > 1 && <polyline fill="none" stroke={colOf(x)} strokeWidth={1.5} strokeOpacity={0.85} strokeLinejoin="round" points={x.pts.map((p) => `${X(p.v)},${Y(p.z)}`).join(' ')} />}
                {x.pts.length <= 40 && x.pts.map((p, k) => <circle key={k} cx={X(p.v)} cy={Y(p.z)} r={editing ? 5 : 3.2} fill={p.adj ? '#fff' : colOf(x)} stroke={p.adj ? colOf(x) : 'hsl(var(--background))'} strokeWidth={p.adj ? 2.2 : 1} style={editing && p.eid ? { cursor: 'move', touchAction: 'none' } : undefined}
                  onPointerDown={editing && p.eid ? (ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); const e0 = depOf(project).essais.find((q) => q.id === p.eid)!; dragRef.current = { eid: p.eid!, x0: ev.clientX, y0: ev.clientY, on: false, lock: null, z0: e0.z, c0: p.v } } : undefined}
                  onPointerMove={editing ? (ev) => { const d = dragRef.current; if (!d || !svgRef.current) return; const dx = Math.abs(ev.clientX - d.x0), dy = Math.abs(ev.clientY - d.y0); if (!d.on && dx + dy < 8) return; d.on = true; if (!d.lock) d.lock = dx > dy * 1.4 ? 'v' : dy > dx * 1.4 ? 'z' : 'both'
                    const r = svgRef.current.getBoundingClientRect(), px = ((ev.clientX - r.left) * W) / r.width, py = ((ev.clientY - r.top) * H) / r.height
                    const val = lo + ((px - L) / (W - L - R)) * (hi - lo), z = ((py - T) / (H - T - B)) * zmax
                    rawActions.patch(d.eid, (e) => { if (d.lock !== 'v') e.z = Math.max(0, Math.round(z * 20) / 20); if (d.lock !== 'z') { const dec = cur.param.d === 'sci' ? 4 : (cur.param.d as number) + 1; e.ovr = { ...(e.ovr ?? {}), [cur.param.id]: Math.max(0, +val.toFixed(dec)) } } }, 'lazy') } : undefined}
                  onPointerUp={editing ? () => { const d = dragRef.current; dragRef.current = null; if (d?.on) toast.success('Essai ajusté', { description: 'Valeur ajustée à la main : rétablissez le calcul depuis la fiche de l’essai.' }) } : undefined}><title>{`${x.s.name} · z=${fmtNum(p.z)} m · ${fmtNum(p.v, 2)} ${cur.unit}${p.adj ? ' (ajustée)' : ''}`}</title></circle>)}
              </g>
            ))}
          </svg>
        </Card>
        <Card className="p-3">
          <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">Sondages ({shown.length}/{series.length})</span>
            <span className="flex gap-1"><Button variant="ghost" size="xs" onClick={() => setPick(null)}>Tous</Button><Button variant="ghost" size="xs" onClick={() => setPick([])}>Aucun</Button></span></div>
          <div className="max-h-[540px] space-y-0.5 overflow-y-auto scroll-thin">
            {series.map((x) => <label key={x.s.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={on(x.s.id)} onCheckedChange={(c) => setPick((p) => { const base = p ?? series.map((q) => q.s.id); return c ? [...new Set([...base, x.s.id])] : base.filter((id) => id !== x.s.id) })} /><span className="h-2.5 w-2.5 rounded-full" style={{ background: colOf(x) }} />{x.s.name}<span className="ml-auto text-xs text-muted-foreground">{x.pts.length}</span></label>)}
          </div>
        </Card>
      </div>
    </div>
  )
}
