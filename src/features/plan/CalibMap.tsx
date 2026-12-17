import * as React from 'react'
import { Minus, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectTrigger, SelectValue } from '@/components/ui/select'
import { fromLonLat, fromPlanXY, planCrs, toPlanXY } from '@/lib/geo'
import { PLAN_BG, type PlanBg } from '@/store/ui'
import { BaseItems } from './PlanBgPanel'
import { Basemap, creditsOf, type Frame } from './Basemap'

const W = 600, H = 460, MAXSC = 60

/** Mini-carte (fond IGN / OSM, cadastre) pour relever les coordonnées d'un point de calage : le clic renvoie X, Y dans le repère du projet */
export function CalibMap({ crs, marks, onPick, home }: { crs: string; marks: { x: number; y: number; label: string }[]; onPick: (x: number, y: number) => void; home?: { x: number; y: number; sc?: number } | null }) {
  const pc = planCrs(crs)
  const [base, setBase] = React.useState('ign-ortho')
  const [cad, setCad] = React.useState(true)
  const [q, setQ] = React.useState('')
  const [view, setView] = React.useState(() => {
    const m = marks[0] && toPlanXY(crs, marks[0].x, marks[0].y)
    if (m) return { cx: m[0], cy: m[1], sc: 2 }
    if (home) { const h = toPlanXY(crs, home.x, home.y); if (h) return { cx: h[0], cy: h[1], sc: home.sc ?? 2 } }
    const p = fromLonLat(pc, 2.3522, 48.8566)
    return { cx: p?.[0] ?? 0, cy: p?.[1] ?? 0, sc: 0.05 }
  })
  const svg = React.useRef<SVGSVGElement>(null)
  const drag = React.useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null)
  const X = (x: number) => W / 2 + (x - view.cx) * view.sc, Y = (y: number) => H / 2 - (y - view.cy) * view.sc
  const inv = (px: number, py: number) => ({ x: view.cx + (px - W / 2) / view.sc, y: view.cy - (py - H / 2) / view.sc })
  const toSvg = (e: React.PointerEvent | React.WheelEvent) => { const r = svg.current!.getBoundingClientRect(); return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H } }
  const frame: Frame = { crs: pc, W, H, X, Y, inv, sc: view.sc, cssScale: (svg.current?.getBoundingClientRect().width ?? W) / W }
  const bg: PlanBg = { ...PLAN_BG, base, over: cad ? ['cadastre'] : [] }
  const zoom = (f: number, at?: { px: number; py: number }) => setView((v) => {
    const sc = Math.max(0.02, Math.min(MAXSC, v.sc * f)), p = at ?? { px: W / 2, py: H / 2 }
    return { sc, cx: v.cx + (p.px - W / 2) / v.sc - (p.px - W / 2) / sc, cy: v.cy - (p.py - H / 2) / v.sc + (p.py - H / 2) / sc }
  })
  const search = async () => {
    if (!q.trim()) return
    try {
      const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q.trim())}&limit=1`).then((x) => x.json())
      const f = r.features?.[0]
      if (!f) { toast.info('Adresse introuvable'); return }
      const p = fromLonLat(pc, f.geometry.coordinates[0], f.geometry.coordinates[1])
      if (p) setView({ cx: p[0], cy: p[1], sc: 3 })
    } catch { toast.error('Recherche impossible') }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <form className="flex min-w-40 flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); void search() }}>
          <Input className="h-8 flex-1" placeholder="Adresse ou commune…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une adresse" />
          <Button type="submit" size="sm" variant="outline"><Search /></Button>
        </form>
        <div className="w-44"><Select value={base} onValueChange={setBase}><SelectTrigger className="h-8" aria-label="Fond de carte"><SelectValue /></SelectTrigger><SelectContent><BaseItems /></SelectContent></Select></div>
        <label className="flex items-center gap-1.5 text-xs"><Checkbox checked={cad} onCheckedChange={(c) => setCad(!!c)} /> Cadastre</label>
      </div>
      <div className="relative overflow-hidden rounded-lg border bg-muted/30">
        <div className="absolute right-2 top-2 z-10 flex gap-1 rounded-lg border bg-card/90 p-1 shadow-sm backdrop-blur">
          <Button variant="ghost" size="icon-sm" aria-label="Zoom avant" onClick={() => zoom(1.5)}><Plus /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Zoom arrière" onClick={() => zoom(1 / 1.5)}><Minus /></Button>
        </div>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-none select-none" style={{ cursor: 'crosshair' }}
          onWheel={(e) => zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, toSvg(e))}
          onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); const { px, py } = toSvg(e); drag.current = { x: px, y: py, cx: view.cx, cy: view.cy, moved: false } }}
          onPointerMove={(e) => { const { px, py } = toSvg(e), d = drag.current; if (d && (d.moved || Math.hypot(px - d.x, py - d.y) > 4)) { d.moved = true; setView((v) => ({ ...v, cx: d.cx - (px - d.x) / v.sc, cy: d.cy + (py - d.y) / v.sc })) } }}
          onPointerUp={(e) => { const d = drag.current; drag.current = null; if (d && !d.moved) { const { px, py } = toSvg(e), p = inv(px, py), c = fromPlanXY(crs, p.x, p.y); if (c) onPick(+c[0].toFixed(crs === 'wgs84' ? 7 : 2), +c[1].toFixed(crs === 'wgs84' ? 7 : 2)) } }}>
          <rect width={W} height={H} fill="hsl(var(--muted) / 0.4)" />
          {base !== 'none' || cad ? <Basemap bg={bg} f={frame} /> : null}
          {marks.map((m) => { const p = toPlanXY(crs, m.x, m.y); return p ? <g key={m.label} transform={`translate(${X(p[0])},${Y(p[1])})`} pointerEvents="none"><circle r={9} fill="hsl(var(--primary))" stroke="white" strokeWidth={2} /><text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="white">{m.label}</text></g> : null })}
          <text x={W - 6} y={H - 5} textAnchor="end" fontSize={9} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={2.5} paintOrder="stroke">{creditsOf(bg)}</text>
        </svg>
      </div>
    </div>
  )
}
