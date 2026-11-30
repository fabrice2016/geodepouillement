import * as React from 'react'
import { Box } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { EmptyState, Field, PageHeader } from '@/components/common'
import { depthMax } from '@/core/calc'
import { ok } from '@/core/geocore'
import { buildField, paramOptions, pointsOf, rampCss, ramp } from '@/features/iso/field'
import { posOf } from '@/features/pages/Plan'
import { useVisible } from '@/lib/useVisible'
import { fmtNum } from '@/lib/utils'
import type { Project, Sondage } from '@/core/types'

const Scene3D = React.lazy(() => import('@/features/iso/Scene3D'))

export function IsoPage() {
  const { project, list } = useVisible()
  const opts = React.useMemo(() => paramOptions(project, list), [project, list])
  const [sel, setSel] = React.useState('')
  const cur = opts.find((o) => o.id === sel) ?? opts[0]

  if (!list.length) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<Box />} title="Aucun sondage" description="Chargez des sondages avec des mesures pour interpoler un paramètre entre les sondages." /></div>
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader title="Iso-valeurs & vue 3D" description="Interpolation d’un paramètre entre les sondages du groupe affiché (coupe) et visualisation 3D des sondages. L’interpolation est indicative : à contrôler avec la coupe géologique." />
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Paramètre" className="w-80">
          <Select value={cur?.id ?? ''} onValueChange={setSel} disabled={!opts.length}>
            <SelectTrigger className="h-9"><SelectValue placeholder="Aucun paramètre avec assez de valeurs" /></SelectTrigger>
            <SelectContent>{opts.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}{o.unit ? ` (${o.unit})` : ''} <span className="text-xs text-muted-foreground">· {o.n}</span></SelectItem>)}</SelectContent>
          </Select>
        </Field>
      </div>
      <Tabs defaultValue="coupe">
        <TabsList><TabsTrigger value="coupe">Coupe iso-valeurs</TabsTrigger><TabsTrigger value="3d">Vue 3D</TabsTrigger></TabsList>
        <TabsContent value="coupe">{cur ? <IsoSection project={project} list={list} opt={cur} /> : <EmptyState icon={<Box />} title="Pas assez de valeurs" description="Il faut au moins 3 mesures du même paramètre pour interpoler." />}</TabsContent>
        <TabsContent value="3d"><React.Suspense fallback={<div className="p-10 text-center text-sm text-muted-foreground">Chargement de la 3D…</div>}><Scene3D project={project} list={list} opt={cur} /></React.Suspense></TabsContent>
      </Tabs>
    </div>
  )
}

function IsoSection({ project, list, opt }: { project: Project; list: Sondage[]; opt: NonNullable<ReturnType<typeof paramOptions>[number]> }) {
  const [spacing, setSpacing] = React.useState<'index' | 'distance'>('index')
  const [bands, setBands] = React.useState(false)
  const [rz, setRz] = React.useState(3)
  const [rxf, setRxf] = React.useState(1)
  const [pxm, setPxm] = React.useState(14)
  const [showPts, setShowPts] = React.useState(true)
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const log = !!opt.param.log

  const L = 70, R = 90, T = 40, B = 20
  const cols = list
  const COLW = 90
  const xsM = React.useMemo(() => {
    if (spacing === 'index') return cols.map((_, i) => i * COLW)
    let acc = 0
    const out = [0]
    for (let i = 1; i < cols.length; i++) { const a = posOf(project, cols[i - 1]), b = posOf(project, cols[i]); acc += Math.hypot(a.x - b.x, a.y - b.y); out.push(acc) }
    const tot = out[out.length - 1] || 1
    return out.map((v) => (v / tot) * (cols.length - 1) * COLW)
  }, [cols, spacing, project])
  const depths = cols.map((s) => Math.max(2, depthMax(s)))
  const zmax = Math.ceil(Math.max(...depths) + 0.5)
  const W = L + (xsM[xsM.length - 1] || 0) + R + 40, H = T + zmax * pxm + B
  const pts = React.useMemo(() => cols.map((s) => pointsOf(project, s, opt)), [cols, project, opt])
  const field = React.useMemo(() => {
    const xmax = xsM[xsM.length - 1] || 1
    return buildField({ xs: xsM, depth: depths, pts }, { x0: 0, x1: xmax, zmax, nx: Math.max(10, Math.round(xmax / 4)), nz: Math.max(10, Math.round(zmax * pxm / 4)), rz, rxFactor: rxf, log })
  }, [xsM, pts, zmax, pxm, rz, rxf]) // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const cv = canvasRef.current
    if (!cv) return
    const xmax = xsM[xsM.length - 1] || 1
    cv.width = field.w; cv.height = field.h
    const ctx = cv.getContext('2d')!
    const img = ctx.createImageData(field.w, field.h)
    const lo = log ? Math.log10(field.min) : field.min, hi = log ? Math.log10(field.max) : field.max
    const NB = 8
    for (let i = 0; i < field.vals.length; i++) {
      const v = field.vals[i]
      if (Number.isNaN(v)) continue
      let t = ((log ? Math.log10(v) : v) - lo) / (hi - lo || 1)
      if (bands) t = (Math.min(NB - 1, Math.floor(t * NB)) + 0.5) / NB
      const [r, g, b] = ramp(t)
      img.data.set([r, g, b, 235], i * 4)
    }
    ctx.putImageData(img, 0, 0)
    void xmax
  }, [field, bands, log, xsM])

  const nTicks = 5
  const legend = Array.from({ length: nTicks + 1 }, (_, i) => { const t = i / nTicks; const v = log ? Math.pow(10, Math.log10(field.min) + t * (Math.log10(field.max) - Math.log10(field.min))) : field.min + t * (field.max - field.min); return { t, v } })
  const y = (z: number) => T + z * pxm

  return (
    <div className="space-y-3">
      <Card><CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Espacement des sondages"><ToggleGroup type="single" value={spacing} onValueChange={(v) => v && setSpacing(v as any)}><ToggleGroupItem value="index">Régulier</ToggleGroupItem><ToggleGroupItem value="distance">Distances réelles</ToggleGroupItem></ToggleGroup></Field>
        <Field label={`Portée verticale : ${rz} m`}><Slider min={0.5} max={10} step={0.5} value={[rz]} onValueChange={(v) => setRz(v[0])} /></Field>
        <Field label={`Portée horizontale : × ${rxf}`}><Slider min={0.25} max={3} step={0.25} value={[rxf]} onValueChange={(v) => setRxf(v[0])} /></Field>
        <Field label={`Échelle : ${pxm} px/m`}><Slider min={6} max={30} step={1} value={[pxm]} onValueChange={(v) => setPxm(v[0])} /></Field>
        <div className="flex flex-col justify-end gap-2 text-sm"><label className="flex items-center gap-2"><Switch checked={bands} onCheckedChange={setBands} /> Classes (8 paliers)</label><label className="flex items-center gap-2"><Switch checked={showPts} onCheckedChange={setShowPts} /> Points de mesure</label></div>
      </CardContent></Card>
      <Card className="overflow-auto scroll-thin p-2">
        <div className="relative" style={{ width: W, height: H }}>
          <canvas ref={canvasRef} className="absolute" style={{ left: L, top: T, width: xsM[xsM.length - 1] || 1, height: zmax * pxm, imageRendering: 'auto' }} />
          <svg width={W} height={H} className="absolute inset-0" role="img" aria-label={`Iso-valeurs de ${opt.label}`}>
            {Array.from({ length: Math.floor(zmax / (pxm >= 14 ? 2 : 5)) + 1 }, (_, i) => i * (pxm >= 14 ? 2 : 5)).map((z) => <g key={z}><line x1={L - 4} x2={W - R + 30} y1={y(z)} y2={y(z)} stroke="hsl(var(--border))" /><text x={L - 8} y={y(z) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{z}</text></g>)}
            <text x={L - 8} y={T - 10} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">m/TN</text>
            {cols.map((s, i) => {
              const x = L + xsM[i]
              return (
                <g key={s.id}>
                  <text x={x} y={T - 20} textAnchor="middle" fontSize={11} fontWeight={700} fill="hsl(var(--foreground))">{s.name}</text>
                  {s.strata.map((t) => <rect key={t.id} x={x - 4} y={y(t.top)} width={8} height={Math.max(1, y(t.base) - y(t.top))} fill={project.layers.find((l) => l.id === t.layerId)?.color ?? '#ccc'} stroke="hsl(var(--foreground) / 0.5)" strokeWidth={0.6} />)}
                  {showPts && pts[i].map((p, k) => <circle key={k} cx={x + 11} cy={y(p.z)} r={2.2} fill={rampCss((((log ? Math.log10(p.v) : p.v) - (log ? Math.log10(field.min) : field.min)) / (((log ? Math.log10(field.max) : field.max) - (log ? Math.log10(field.min) : field.min)) || 1)))} stroke="hsl(var(--background))" strokeWidth={0.8}><title>{`${s.name} · z=${fmtNum(p.z)} m · ${fmtNum(p.v, 2)} ${opt.unit}`}</title></circle>)}
                  {ok(s.nappe) && <line x1={x - 8} x2={x + 8} y1={y(s.nappe)} y2={y(s.nappe)} stroke="#2563eb" strokeWidth={2} />}
                </g>
              )
            })}
            <g transform={`translate(${W - R + 44},${T})`}>
              <defs><linearGradient id="iso-grad" x1="0" x2="0" y1="1" y2="0">{Array.from({ length: 9 }, (_, i) => <stop key={i} offset={`${(i / 8) * 100}%`} stopColor={rampCss(i / 8)} />)}</linearGradient></defs>
              <rect width={12} height={Math.min(220, zmax * pxm)} fill="url(#iso-grad)" stroke="hsl(var(--border))" />
              {legend.map(({ t, v }) => <text key={t} x={18} y={Math.min(220, zmax * pxm) * (1 - t) + 3.5} fontSize={10} fill="hsl(var(--foreground))">{fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0)}</text>)}
              <text y={-8} fontSize={10.5} fontWeight={600} fill="hsl(var(--foreground))">{opt.param.l} ({opt.unit})</text>
            </g>
          </svg>
        </div>
      </Card>
    </div>
  )
}
