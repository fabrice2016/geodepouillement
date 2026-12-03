import * as React from 'react'
import { LocateFixed, MapPin, Minus, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { posOf } from '@/features/pages/Plan'
import { fromLonLat, fromPlanXY, isGeoref, planCrs, toPlanXY } from '@/lib/geo'
import { actions, useProject } from '@/store/project'
import { PLAN_BG, useUI, type PlanBg } from '@/store/ui'
import type { Sondage } from '@/core/types'
import { BASES } from './sources'
import { Basemap, PlanImage, creditsOf, type Frame } from './Basemap'

const W = 900, H = 520, MAXSC = 60 // px par mètre au zoom maximal

/** Pointage d'un sondage sur un fond de carte (ou sur le plan de masse importé) : le clic fixe ses coordonnées */
export function MapPicker({ sd, onClose }: { sd: Sondage; onClose: () => void }) {
  const project = useProject((s) => s.project)
  const prefs = useUI((s) => s.planBg)
  const crs = project.crs, pc = planCrs(crs), geo = isGeoref(crs)
  const others = project.sondages.filter((s) => s.id !== sd.id).map((s) => ({ s, ...posOf(project, s) })).filter((p) => !p.auto)
  const mine = (() => { const p = posOf(project, sd); return p.auto ? null : { x: p.x, y: p.y } })()
  const [base, setBase] = React.useState<PlanBg['base']>(prefs?.base && prefs.base !== 'none' ? prefs.base : 'ign-plan')
  const [cad, setCad] = React.useState(!!prefs?.over?.includes('cadastre'))
  const [mark, setMark] = React.useState<{ x: number; y: number } | null>(mine)
  const [cur, setCur] = React.useState<{ x: number; y: number } | null>(null)
  const [q, setQ] = React.useState('')
  const [found, setFound] = React.useState('')
  const [view, setView] = React.useState(() => {
    const pts = [...(mine ? [mine] : []), ...others]
    if (mine) return { cx: mine.x, cy: mine.y, sc: 2.5 }
    if (pts.length) {
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), w = Math.max(60, Math.max(...xs) - Math.min(...xs)), h = Math.max(40, Math.max(...ys) - Math.min(...ys))
      return { cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2, sc: Math.min(40, Math.min((W * 0.8) / w, (H * 0.8) / h)) }
    }
    const im = project.planImg && toPlanXY(crs, project.planImg.a.x, project.planImg.a.y)
    if (im) return { cx: im[0], cy: im[1], sc: 1 }
    const paris = fromLonLat(pc, 2.3522, 48.8566) // vue de départ sur la France, à affiner par la recherche d'adresse
    return { cx: paris?.[0] ?? 0, cy: paris?.[1] ?? 0, sc: 0.05 }
  })
  const svg = React.useRef<SVGSVGElement>(null)
  const drag = React.useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null)
  const X = (x: number) => W / 2 + (x - view.cx) * view.sc, Y = (y: number) => H / 2 - (y - view.cy) * view.sc
  const inv = (px: number, py: number) => ({ x: view.cx + (px - W / 2) / view.sc, y: view.cy - (py - H / 2) / view.sc })
  const rect = () => svg.current!.getBoundingClientRect()
  const toSvg = (e: React.PointerEvent | React.WheelEvent) => { const r = rect(); return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H } }
  const frame: Frame = { crs: pc, W, H, X, Y, inv, sc: view.sc, cssScale: (svg.current?.getBoundingClientRect().width ?? W) / W }
  const bg: PlanBg = { ...PLAN_BG, base, over: cad ? ['cadastre'] : [] }
  const unit = crs === 'wgs84' ? '°' : 'm', dec = crs === 'wgs84' ? 6 : 2
  const show = (p: { x: number; y: number } | null) => { const c = p && fromPlanXY(crs, p.x, p.y); return c ? c.map((v) => v.toFixed(dec).replace('.', ',')).join(' ; ') + ' ' + unit : '—' }

  const search = async () => {
    if (!q.trim()) return
    try {
      const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q.trim())}&limit=1`).then((x) => x.json())
      const f = r.features?.[0]
      if (!f) { toast.info('Adresse introuvable'); return }
      const p = fromLonLat(pc, f.geometry.coordinates[0], f.geometry.coordinates[1])
      if (p) { setView({ cx: p[0], cy: p[1], sc: 3 }); setFound(f.properties?.label ?? '') }
    } catch { toast.error('Recherche impossible', { description: 'Le service d’adresses de l’IGN ne répond pas.' }) }
  }
  const zoom = (f: number, at?: { px: number; py: number }) => setView((v) => {
    const sc = Math.max(0.02, Math.min(MAXSC, v.sc * f)), p = at ?? { px: W / 2, py: H / 2 }
    return { sc, cx: v.cx + (p.px - W / 2) / v.sc - (p.px - W / 2) / sc, cy: v.cy - (p.py - H / 2) / v.sc + (p.py - H / 2) / sc }
  })
  const credits = geo ? creditsOf(bg) : ''

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader><DialogTitle>Pointer {sd.name} sur la carte</DialogTitle><DialogDescription>Cliquez l’emplacement du sondage ; glissez pour déplacer la carte, molette pour zoomer. Les coordonnées sont inscrites dans le repère du projet.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          {geo && <>
            <form className="flex flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); void search() }}>
              <Input className="h-9 min-w-48 flex-1" placeholder="Rechercher une adresse ou une commune…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une adresse" />
              <Button type="submit" size="sm" variant="outline"><Search /> Chercher</Button>
            </form>
            <div className="w-56"><Select value={base} onValueChange={(v) => setBase(v as PlanBg['base'])}><SelectTrigger className="h-9" aria-label="Fond de carte"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Sans fond</SelectItem>{BASES.map((b) => <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>)}</SelectContent></Select></div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={cad} onCheckedChange={(c) => setCad(!!c)} /> Cadastre</label>
          </>}
        </div>
        {found && <p className="-mt-1 text-xs text-muted-foreground">Adresse trouvée : {found}</p>}
        <div className="relative overflow-hidden rounded-lg border bg-muted/30">
          <div className="absolute right-2 top-2 z-10 flex gap-1 rounded-lg border bg-card/90 p-1 shadow-sm backdrop-blur">
            <Button variant="ghost" size="icon-sm" aria-label="Zoom avant" onClick={() => zoom(1.5)}><Plus /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Zoom arrière" onClick={() => zoom(1 / 1.5)}><Minus /></Button>
            {mark && <Button variant="ghost" size="icon-sm" aria-label="Centrer sur le sondage" onClick={() => setView((v) => ({ ...v, cx: mark.x, cy: mark.y }))}><LocateFixed /></Button>}
          </div>
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-none select-none" style={{ cursor: 'crosshair' }}
            onWheel={(e) => zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, toSvg(e))}
            onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); const { px, py } = toSvg(e); drag.current = { x: px, y: py, cx: view.cx, cy: view.cy, moved: false } }}
            onPointerMove={(e) => {
              const { px, py } = toSvg(e), d = drag.current
              setCur(inv(px, py))
              if (d && (d.moved || Math.hypot(px - d.x, py - d.y) > 4)) { d.moved = true; setView((v) => ({ ...v, cx: d.cx - (px - d.x) / v.sc, cy: d.cy + (py - d.y) / v.sc })) }
            }}
            onPointerUp={(e) => { const d = drag.current; drag.current = null; if (d && !d.moved) { const { px, py } = toSvg(e); setMark(inv(px, py)) } }}
            onPointerLeave={() => setCur(null)}>
            <rect width={W} height={H} fill="hsl(var(--muted) / 0.4)" />
            {project.planImg && <PlanImage img={project.planImg} op={0.9} toPlan={(x, y) => toPlanXY(crs, x, y)} f={frame} />}
            {geo && base !== 'none' || cad ? <Basemap bg={bg} f={frame} /> : null}
            {others.map((p) => <g key={p.s.id} transform={`translate(${X(p.x)},${Y(p.y)})`} pointerEvents="none"><circle r={4.5} fill="hsl(var(--background))" stroke="hsl(var(--foreground))" strokeWidth={1.5} /><text y={-8} textAnchor="middle" fontSize={10} fontWeight={600} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={3} paintOrder="stroke">{p.s.name}</text></g>)}
            {mark && <g transform={`translate(${X(mark.x)},${Y(mark.y)})`} pointerEvents="none"><path d="M-14 0H-4M4 0H14M0 -14V-4M0 4V14" stroke="hsl(var(--background))" strokeWidth={4} /><path d="M-14 0H-4M4 0H14M0 -14V-4M0 4V14" stroke="hsl(var(--primary))" strokeWidth={2} /><circle r={5} fill="hsl(var(--primary))" stroke="hsl(var(--background))" strokeWidth={2} /><text y={-20} textAnchor="middle" fontSize={11} fontWeight={700} fill="hsl(var(--primary))" stroke="hsl(var(--background))" strokeWidth={3} paintOrder="stroke">{sd.name}</text></g>}
            {credits && <text x={W - 6} y={H - 5} textAnchor="end" fontSize={9} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={2.5} paintOrder="stroke">{credits}</text>}
          </svg>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm"><span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-primary" /> <b>{mark ? show(mark) : 'Cliquez sur la carte'}</b></span><span className="text-xs text-muted-foreground">Curseur : {show(cur)} · {crs === 'local' ? 'repère local' : crs}</span></div>
        <DialogFooter>
          {mark && sd.x !== undefined && <Button variant="ghost" className="mr-auto" onClick={() => { actions.updateSondage(sd.id, { x: undefined, y: undefined }); onClose() }}>Retirer les coordonnées</Button>}
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button disabled={!mark} onClick={() => { const c = mark && fromPlanXY(crs, mark.x, mark.y); if (!c) return; const d = crs === 'wgs84' ? 7 : 2; actions.updateSondage(sd.id, { x: +c[0].toFixed(d), y: +c[1].toFixed(d) }); toast.success(`${sd.name} positionné`); onClose() }}>Enregistrer la position</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
