import { useShallow } from 'zustand/react/shallow'
import * as React from 'react'
import { Check, Crosshair, Download, LocateFixed, MapPin, PanelRightClose, PanelRightOpen, PenLine, Printer, Trash2, Upload, X as Croix, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { resolveCssVars } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, PageHeader } from '@/components/common'
import { MiniLog } from '@/components/MiniLog'
import { groupColor, groupsOf, countRows, depthMax } from '@/core/calc'
import { ok } from '@/core/geocore'
import { useVisible } from '@/lib/useVisible'
import { actions, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { cn, fmtNum } from '@/lib/utils'
import type { Project, Sondage } from '@/core/types'
import { fromPlanXY, planCrs, toPlanXY } from '@/lib/geo'
import { PLAN_BG } from '@/store/ui'
import { gridPos } from '@/core/placer'
import { iconOf, typeOf, symHref, defaultIcon, iconNameOf, iconLabel, iconNames, SYM_TYPES, typeLabel, TYPE_LABEL } from '@/features/plan/sondIcon'
import { Basemap, PlanImage, baseLabel, creditsOf, type Frame } from '@/features/plan/Basemap'
import { PlanBgPanel } from '@/features/plan/PlanBgPanel'
import { PlanPrintDialog } from '@/features/plan/PlanPrint'
import { EmpriseDialog } from '@/features/plan/EmpriseDialog'
import { aire, centre, dansPolygone, empriseDe, rattachements } from '@/core/emprise'

/** Coin (x, y) minimal des sondages positionnés, en mètres : sert à poser les sondages sans coordonnées à côté d'eux plutôt qu'à l'origine du repère */
const boxCache = new WeakMap<object, { x: number; y: number } | null>()
const givenCorner = (p: Project) => {
  const key = p.sondages
  if (boxCache.has(key)) return boxCache.get(key)!
  let mx = Infinity, my = Infinity
  for (const s of p.sondages) {
    if (!(ok(s.x) && ok(s.y))) continue
    const m = p.crs === 'wgs84' ? toPlanXY(p.crs, s.x as number, s.y as number) : null
    const x = m ? m[0] : (s.x as number), y = m ? m[1] : (s.y as number)
    if (x < mx) mx = x
    if (y < my) my = y
  }
  const r = Number.isFinite(mx) ? { x: mx, y: my } : null
  boxCache.set(key, r)
  return r
}

/** Position d'un sondage (m) ; implantation automatique en grille si non renseignée (posée au pied des sondages coordonnés, sinon à l'origine) */
export const posOf = (p: Project, sd: Sondage) => {
  const given = ok(sd.x) && ok(sd.y), m = given && p.crs === 'wgs84' ? toPlanXY(p.crs, sd.x as number, sd.y as number) : null // WGS84 : tracé en mètres (Lambert-93)
  const g = gridPos(p, sd) // grille automatique si non renseigné
  const o = !given && p.crs !== 'local' ? givenCorner(p) : null
  return { x: m ? m[0] : ok(sd.x) ? (sd.x as number) : g.x + (o?.x ?? 0), y: m ? m[1] : ok(sd.y) ? (sd.y as number) : g.y + (o?.y ?? 0) - (o ? 40 : 0), auto: !given }
}

const MAXK = 80 // zoom maximal (× l'ajustement initial)
const MINK = 0.01 // dézoom maximal : de quoi replacer le projet dans son contexte (commune, agglomération)

export function PlanPage() {
  const { project, list, active } = useVisible()
  const { planLabels, planGrid = true, planBg, symMap: _symMap, symCustom: _symCustom, set, setPage } = useUI(useShallow((s) => ({ planLabels: s.planLabels, planGrid: s.planGrid, planBg: s.planBg, symMap: s.symMap, symCustom: s.symCustom, set: s.set, setPage: s.setPage })))
  const bg = { ...PLAN_BG, ...planBg }
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [view, setView] = React.useState({ k: 1, x: 0, y: 0 })
  const drag = React.useRef<{ id?: string; sx: number; sy: number; ox: number; oy: number; pan?: boolean; bouge?: boolean; som?: { id: string; i: number } } | null>(null)
  // emprises des ouvrages : tracé en cours (sommets en coordonnées du plan), tracé fermé en attente de son ouvrage, emprise sélectionnée
  const [trace, setTrace] = React.useState<[number, number][] | null>(null)
  const [souris, setSouris] = React.useState<[number, number] | null>(null)
  const [ferme, setFerme] = React.useState<[number, number][] | null>(null)
  const [empSel, setEmpSel] = React.useState<string | null>(null)
  // le tracé occupe toute la place disponible (largeur et hauteur de la zone) ; le panneau de droite peut être masqué
  const wrap = React.useRef<HTMLDivElement>(null)
  const [box, setBox] = React.useState({ w: 900, h: 560 })
  const [hide, setHide] = React.useState(false)
  const [printOpen, setPrintOpen] = React.useState(false)
  React.useEffect(() => {
    const el = wrap.current; if (!el) return
    const m = () => setBox({ w: Math.max(320, Math.floor(el.clientWidth)), h: Math.max(240, Math.floor(el.clientHeight)) })
    m(); const ro = new ResizeObserver(m); ro.observe(el)
    return () => ro.disconnect()
  }, [hide])
  const W = box.w, H = box.h, PAD = 60, PT = PAD + 44 // en haut : place de la barre d'outils posée sur la carte

  const pts = list.map((s) => ({ s, ...posOf(project, s) }))
  // repère géoréférencé : cadrage sur les sondages positionnés (pas sur l'origine du repère), au moins 60 m de large
  const geoRef = project.crs !== 'local' && pts.some((p) => !p.auto)
  const fitPts = geoRef ? pts.filter((p) => !p.auto) : pts
  const xs = fitPts.map((p) => p.x), ys = fitPts.map((p) => p.y)
  let x0 = Math.min(...xs, ...(geoRef ? [] : [0])), x1 = Math.max(...xs, ...(geoRef ? [] : [1])), y0 = Math.min(...ys, ...(geoRef ? [] : [0])), y1 = Math.max(...ys, ...(geoRef ? [] : [1]))
  if (geoRef) { for (const [lo, hi, set] of [[x0, x1, (a: number, b: number) => { x0 = a; x1 = b }], [y0, y1, (a: number, b: number) => { y0 = a; y1 = b }]] as const) { if (hi - lo < 60) { const c = (hi + lo) / 2; set(c - 30, c + 30) } } }
  const sc = Math.min((W - PAD * 2) / Math.max(1, x1 - x0), (H - PT - PAD) / Math.max(1, y1 - y0))
  const fit = { sc, ox: PAD - x0 * sc + (W - PAD * 2 - (x1 - x0) * sc) / 2, oy: H - PAD + y0 * sc - (H - PT - PAD - (y1 - y0) * sc) / 2 }
  /* dès qu'on déplace un sondage, le cadrage est épinglé : l'emprise des sondages change à chaque mouvement, et la carte se remettrait à l'échelle sous le doigt.
     Il est recalculé par « Ajuster » / « Revenir au projet », ou si la taille de la zone ou le nombre de sondages change. */
  const [pin, setPin] = React.useState<(typeof fit & { W: number; H: number; n: number }) | null>(null)
  const base = pin && pin.W === W && pin.H === H && pin.n === project.sondages.length ? pin : fit
  const X = (x: number) => (base.ox + x * base.sc) * view.k + view.x
  const Y = (y: number) => (base.oy - y * base.sc) * view.k + view.y
  const inv = (px: number, py: number) => ({ x: ((px - view.x) / view.k - base.ox) / base.sc, y: (base.oy - (py - view.y) / view.k) / base.sc })
  const toSvg = (e: React.PointerEvent | React.WheelEvent) => { const r = svgRef.current!.getBoundingClientRect(); return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H } }

  /** Zoom de facteur f autour d'un point de l'écran (centre de la zone par défaut : les boutons ne font plus fuir le contenu) */
  const zoomAt = (f: number, px = W / 2, py = H / 2) =>
    setView((v) => { const k = Math.max(MINK, Math.min(MAXK, v.k * f)); return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k } })
  const onWheel = (e: React.WheelEvent) => {
    const { px, py } = toSvg(e)
    zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, px, py)
  }
  /** Ramène le sondage sélectionné au centre de la zone, sans changer le zoom */
  const centerOn = (s: Sondage) => { const p = posOf(project, s); setView((v) => ({ ...v, x: W / 2 - (base.ox + p.x * base.sc) * v.k, y: H / 2 - (base.oy - p.y * base.sc) * v.k })) }
  const onDown = (e: React.PointerEvent, id?: string) => {
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    const { px, py } = toSvg(e)
    if (id) { setPin({ ...base, W, H, n: project.sondages.length }); useProject.getState().setActive(id); const s = project.sondages.find((x) => x.id === id)!; const p = posOf(project, s); drag.current = { id, sx: px, sy: py, ox: p.x, oy: p.y } }
    else drag.current = { sx: px, sy: py, ox: view.x, oy: view.y, pan: true }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (trace) { const { px, py } = toSvg(e); const g = inv(px, py); setSouris([g.x, g.y]) }
    if (!d) return
    const { px, py } = toSvg(e)
    if (Math.hypot(px - d.sx, py - d.sy) > 3) d.bouge = true
    if (d.som) {
      if (!d.bouge) return
      const g = inv(px, py), st = e.shiftKey ? 0.1 : 0.01, som = d.som
      useProject.getState().edit((dr) => { const em = dr.emprises?.find((x) => x.id === som.id); if (em && em.pts[som.i]) em.pts[som.i] = [Math.round(g.x / st) * st, Math.round(g.y / st) * st] }, { merge: 'emp-' + som.id })
      return
    }
    if (d.pan) setView((v) => ({ ...v, x: d.ox + (px - d.sx), y: d.oy + (py - d.sy) }))
    else if (d.id && Math.hypot(px - d.sx, py - d.sy) > 3) {
      const g = inv(px, py)
      const st = e.shiftKey ? 0.1 : 1
      const gx = Math.round(g.x / st) * st, gy = Math.round(g.y / st) * st
      const w = project.crs === 'wgs84' ? fromPlanXY(project.crs, gx, gy) : null // retour en longitude / latitude
      actions.updateSondage(d.id, w ? { x: +w[0].toFixed(7), y: +w[1].toFixed(7) } : { x: gx, y: gy }, 'plan-' + d.id)
    }
  }
  /** ferme le tracé (au moins 3 sommets) et demande l'ouvrage */
  const fermerTrace = (t: [number, number][]) => {
    const q = t.filter((a, i) => i === 0 || Math.hypot(a[0] - t[i - 1][0], a[1] - t[i - 1][1]) > 1e-6)
    if (q.length < 3) { toast.error('Emprise trop petite', { description: 'Cliquez au moins trois sommets.' }); return }
    setTrace(null); setSouris(null); setFerme(q)
  }
  const onUp = () => {
    const d = drag.current; drag.current = null
    if (!d) return
    if (d.pan && !d.bouge) {
      const g = inv(d.sx, d.sy)
      if (trace) { // un sommet de plus, ou fermeture en cliquant près du premier
        if (trace.length >= 3 && Math.hypot(X(trace[0][0]) - d.sx, Y(trace[0][1]) - d.sy) < 10) fermerTrace(trace)
        else setTrace([...trace, [g.x, g.y]])
      } else setEmpSel(empriseDe(project, g.x, g.y)?.id ?? null)
    }
    if (d.som && d.bouge) { // emprise modifiée : les sondages qui y tombent désormais prennent son ouvrage (même pas d'annulation que le déplacement)
      const pr = useProject.getState().project
      const r = rattachements(pr, (id) => posOf(pr, pr.sondages.find((x) => x.id === id)!))
      const n = Object.keys(r).length
      if (n) { useProject.getState().edit((dr) => { for (const sd of dr.sondages) if (r[sd.id]) sd.grp = r[sd.id] }, { merge: 'emp-' + d.som.id }); toast.success(`${n} sondage${n > 1 ? 's' : ''} rattaché${n > 1 ? 's' : ''} d’après l’emprise modifiée`) }
    }
    if (d.id && d.bouge) { // sondage déposé dans une emprise : il prend son ouvrage
      const s = useProject.getState().project.sondages.find((x) => x.id === d.id)
      if (s) { const q = posOf(useProject.getState().project, s), e = empriseDe(project, q.x, q.y); if (e && e.grp && s.grp !== e.grp) { actions.updateSondage(s.id, { grp: e.grp }); toast.success(`${s.name} rattaché à ${e.grp}`) } }
    }
  }
  React.useEffect(() => {
    if (!trace) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setTrace(null); setSouris(null) } else if (e.key === 'Enter') fermerTrace(trace); else if (e.key === 'Backspace' && trace.length) setTrace(trace.slice(0, -1)) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [trace])
  /** enregistre l'emprise tracée et rattache à son ouvrage les sondages qui y tombent */
  const validerEmprise = (grp: string) => {
    if (!ferme) return
    const e = { id: Math.random().toString(36).slice(2, 9), grp, pts: ferme }
    const p2 = { ...project, emprises: [...(project.emprises ?? []), e] }
    const r = rattachements(p2, (id) => posOf(project, project.sondages.find((x) => x.id === id)!))
    useProject.getState().edit((d) => { (d.emprises ??= []).push(e); for (const sd of d.sondages) if (r[sd.id]) sd.grp = r[sd.id] })
    setFerme(null); setEmpSel(e.id)
    const n = Object.keys(r).length
    toast.success(`Emprise de ${grp} enregistrée`, { description: n ? `${n} sondage${n > 1 ? 's' : ''} rattaché${n > 1 ? 's' : ''} à ${grp}.` : 'Aucun sondage à rattacher.' })
  }
  const majEmprise = (id: string, fn: (e: NonNullable<Project['emprises']>[number]) => void) => useProject.getState().edit((d) => { const e = d.emprises?.find((x) => x.id === id); if (e) fn(e) })
  const rattacherTout = () => {
    const r = rattachements(project, (id) => posOf(project, project.sondages.find((x) => x.id === id)!))
    const n = Object.keys(r).length
    if (n) useProject.getState().edit((d) => { for (const sd of d.sondages) if (r[sd.id]) sd.grp = r[sd.id] })
    toast.success(n ? `${n} sondage${n > 1 ? 's' : ''} rattaché${n > 1 ? 's' : ''} d’après les emprises` : 'Tous les sondages sont déjà sur l’ouvrage de leur emprise')
  }
  const refit = () => { setPin(null); setView({ k: 1, x: 0, y: 0 }) }

  const pc = planCrs(project.crs)
  const frame: Frame = { crs: pc, W, H, X, Y, inv, sc: base.sc * view.k, cssScale: (svgRef.current?.getBoundingClientRect().width ?? W) / W }
  const geoBg = pc !== 'local' && (bg.base !== 'none' || bg.over.length > 0)
  const cmpOn = geoBg && bg.base !== 'none' && !!bg.cmp && bg.cmp !== 'none' && bg.cmp !== bg.base
  const cmpPx = (bg.cmpX ?? 0.5) * W
  const credits = geoBg ? creditsOf(bg, cmpOn) : ''
  const exportSvg = () => {
    if (!svgRef.current) return
    const c = svgRef.current.cloneNode(true) as SVGSVGElement
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    c.querySelectorAll('[data-ui]').forEach((n) => n.remove()) // poignée du rideau : pas dans l'export
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#ffffff'); c.insertBefore(bg, c.firstChild)
    download(resolveCssVars(new XMLSerializer().serializeToString(c)), `${slug(project.name)}_plan_${stamp()}.svg`, 'image/svg+xml'); toast.success('Plan exporté (.svg)')
  }
  if (!project.sondages.length) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<MapPin />} title="Aucun sondage à placer" description="Ajoutez des sondages (page Sondages & strates) pour les voir sur le plan." /></div>

  const types = Object.values(pts.reduce<Record<string, { t: string; href: string; n: number }>>((a, p) => { const ic = iconOf(p.s); if (ic) (a[ic.type] ??= { t: ic.type, href: ic.href, n: 0 }).n++; return a }, {}))
  const gridStep = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => s * base.sc * view.k >= 60) ?? 1000
  const gx: number[] = [], gy: number[] = []
  const wmin = inv(0, H), wmax = inv(W, 0)
  for (let v = Math.ceil(wmin.x / gridStep) * gridStep; v <= wmax.x; v += gridStep) gx.push(v)
  for (let v = Math.ceil(wmin.y / gridStep) * gridStep; v <= wmax.y; v += gridStep) gy.push(v)

  /* plus aucun sondage dans la zone visible (zoom ou déplacement excessif) : on le dit et on propose de revenir */
  const lost = !pts.some((p) => { const x = X(p.x), y = Y(p.y); return x >= -10 && x <= W + 10 && y >= -10 && y <= H + 10 })

  const groups = groupsOf(project)
  const avecEmprise = new Set((project.emprises ?? []).map((e) => e.grp))
  const hulls = groups.filter((g) => !avecEmprise.has(g)).map((g) => ({ g, hull: convexHull(pts.filter((p) => p.s.grp === g).map((p) => [X(p.x), Y(p.y)] as [number, number])) })).filter((h) => h.hull.length >= 3)

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      <PageHeader actions={<><Button variant="ghost" onClick={() => setHide((h) => !h)}>{hide ? <PanelRightOpen /> : <PanelRightClose />}{hide ? 'Afficher' : 'Masquer'} le panneau</Button><Button variant="outline" onClick={exportSvg}><Download /> SVG</Button><Button onClick={() => setPrintOpen(true)}><Printer /> Imprimer</Button></>} title="Plan d’implantation" description="Glissez un sondage pour le repositionner (Maj = pas de 0,1 m), molette pour zoomer, glisser le fond pour déplacer la vue. Les sondages sans coordonnées sont placés en grille automatique." />
      <div className={cn('grid min-h-0 flex-1 gap-4', hide ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_300px]')}>
        <Card className="relative min-h-[320px] overflow-hidden" ref={wrap}>
          <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border bg-card/90 p-1 shadow-sm backdrop-blur">
            <Button variant="ghost" size="icon-sm" aria-label="Zoom avant" onClick={() => zoomAt(1.3)}><ZoomIn /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Zoom arrière" onClick={() => zoomAt(1 / 1.3)}><ZoomOut /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Ajuster : tout le projet dans la vue" title="Ajuster : tout le projet dans la vue" onClick={refit}><LocateFixed /></Button>
            <Button variant={trace ? 'default' : 'ghost'} size="icon-sm" aria-label="Tracer l’emprise d’un ouvrage" title="Tracer l’emprise d’un ouvrage : les sondages qui tombent dedans prennent son ouvrage" onClick={() => { setTrace(trace ? null : []); setSouris(null); setEmpSel(null) }}><PenLine /></Button>
            {active && <Button variant="ghost" size="icon-sm" aria-label={`Centrer sur ${active.name}`} title={`Centrer sur ${active.name}`} onClick={() => centerOn(active)}><Crosshair /></Button>}
            <span className="num w-12 text-right text-[11px] text-muted-foreground" title="Zoom par rapport à l'ajustement du projet">×{fmtNum(view.k, view.k < 10 ? 1 : 0)}</span>
            <label className="ml-1 flex items-center gap-1.5 border-l pl-2 pr-1 text-xs text-muted-foreground"><Switch checked={planLabels} onCheckedChange={(v) => set({ planLabels: v })} />Noms</label>
            <label className="flex items-center gap-1.5 pr-1 text-xs text-muted-foreground"><Switch checked={planGrid} onCheckedChange={(v) => set({ planGrid: v })} />Quadrillage</label>
          </div>
          {trace && (
            <div className="absolute left-3 top-3 z-10 flex max-w-[60%] flex-wrap items-center gap-2 rounded-lg border bg-card/95 px-3 py-2 text-xs shadow-md">
              <span><b>Emprise d’un ouvrage</b> · cliquez les sommets ({trace.length}) ; clic sur le premier point, double-clic ou Entrée pour fermer ; Retour arrière retire le dernier, Échap annule.</span>
              <Button size="xs" disabled={trace.length < 3} onClick={() => fermerTrace(trace)}><Check /> Terminer</Button>
              <Button size="xs" variant="outline" onClick={() => { setTrace(null); setSouris(null) }}><Croix /> Annuler</Button>
            </div>
          )}
          {lost && (
            <div className="absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center px-4">
              <div className="flex items-center gap-3 rounded-lg border bg-card/95 px-4 py-3 text-sm shadow-md">
                <span>Aucun sondage dans la vue.</span>
                <Button size="sm" onClick={refit}><LocateFixed /> Revenir au projet</Button>
              </div>
            </div>
          )}
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block touch-none select-none bg-muted/20" onWheel={onWheel} onPointerDown={(e) => onDown(e)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={() => { if (trace && trace.length >= 3) fermerTrace(trace) }} style={{ cursor: trace ? 'crosshair' : drag.current?.pan ? 'grabbing' : 'grab' }}>
            {bg.img && project.planImg && <PlanImage img={project.planImg} op={0.9} toPlan={(x, y) => toPlanXY(project.crs, x, y)} f={frame} />}
            {geoBg && <Basemap bg={bg} f={frame} cmp={cmpOn ? { id: bg.cmp!, x: cmpPx } : undefined} />}
            {planGrid && gx.map((v) => <line key={'x' + v} x1={X(v)} x2={X(v)} y1={0} y2={H} stroke="hsl(var(--border))" />)}
            {planGrid && gy.map((v) => <line key={'y' + v} y1={Y(v)} y2={Y(v)} x1={0} x2={W} stroke="hsl(var(--border))" />)}
            {planGrid && gx.map((v) => <text key={'tx' + v} x={X(v) + 3} y={H - 4} fontSize={9} fill="hsl(var(--muted-foreground))">{v}</text>)}
            {planGrid && gy.map((v) => <text key={'ty' + v} x={4} y={Y(v) - 3} fontSize={9} fill="hsl(var(--muted-foreground))">{v}</text>)}
            {(project.emprises ?? []).map((e) => { const c = groupColor(project, e.grp), sel = e.id === empSel, [cx] = centre(e.pts); return <g key={e.id} pointerEvents="none">
              <polygon points={e.pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')} fill={c} fillOpacity={sel ? 0.22 : 0.12} stroke={c} strokeWidth={sel ? 2.6 : 1.8} strokeLinejoin="round" />
              <text x={X(cx)} y={Math.min(...e.pts.map((q) => Y(q[1]))) - 5} textAnchor="middle" fontSize={11} fontWeight={700} fill={c} stroke="hsl(var(--background))" strokeWidth={3} paintOrder="stroke">{e.grp}</text>
            </g> })}
            {!trace && (() => { const e = (project.emprises ?? []).find((x) => x.id === empSel); if (!e) return null; const c = groupColor(project, e.grp), n = e.pts.length
              const saisir = (ev: React.PointerEvent, i: number) => { ev.stopPropagation(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); const { px, py } = toSvg(ev); drag.current = { sx: px, sy: py, ox: 0, oy: 0, som: { id: e.id, i } } }
              return <g>
                {e.pts.map(([x, y], i) => { const [x2, y2] = e.pts[(i + 1) % n]; return <circle key={'m' + i} cx={(X(x) + X(x2)) / 2} cy={(Y(y) + Y(y2)) / 2} r={4} fill="hsl(var(--background))" fillOpacity={0.9} stroke={c} strokeWidth={1.5} strokeDasharray="2 1.5" style={{ cursor: 'copy' }}
                  onPointerDown={(ev) => { const mx = (x + x2) / 2, my = (y + y2) / 2; useProject.getState().edit((dr) => { dr.emprises?.find((q) => q.id === e.id)?.pts.splice(i + 1, 0, [mx, my]) }, { merge: 'emp-' + e.id }); saisir(ev, i + 1) }}><title>Glisser pour ajouter un sommet</title></circle> })}
                {e.pts.map(([x, y], i) => <circle key={'s' + i} cx={X(x)} cy={Y(y)} r={6} fill={c} stroke="hsl(var(--background))" strokeWidth={2} style={{ cursor: 'move' }}
                  onPointerDown={(ev) => saisir(ev, i)}
                  onDoubleClick={(ev) => { ev.stopPropagation(); if (n > 3) useProject.getState().edit((dr) => { dr.emprises?.find((q) => q.id === e.id)?.pts.splice(i, 1) }); else toast.error('Une emprise garde au moins trois sommets') }}><title>Glisser pour déplacer le sommet (Maj : pas de 0,1 m) · double-clic pour le retirer</title></circle>)}
              </g> })()}
            {trace && trace.length > 0 && <g pointerEvents="none">
              <polyline points={[...trace, ...(souris ? [souris] : [])].map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')} fill="hsl(var(--primary))" fillOpacity={0.08} stroke="hsl(var(--primary))" strokeWidth={2} strokeDasharray="6 4" />
              {trace.map(([x, y], i) => <circle key={i} cx={X(x)} cy={Y(y)} r={i === 0 && trace.length >= 3 ? 6 : 4} fill={i === 0 ? 'hsl(var(--primary))' : 'hsl(var(--background))'} stroke="hsl(var(--primary))" strokeWidth={2} />)}
            </g>}
            {hulls.map(({ g, hull }) => <polygon key={g} points={hull.map((p) => p.join(',')).join(' ')} fill={groupColor(project, g)} fillOpacity={0.08} stroke={groupColor(project, g)} strokeOpacity={0.5} strokeDasharray="5 3" strokeLinejoin="round" />)}
            {pts.map((p) => {
              const isA = p.s.id === active?.id
              const col = groupColor(project, p.s.grp)
              return (
                <g key={p.s.id} transform={`translate(${X(p.x)},${Y(p.y)})`} onPointerDown={(e) => onDown(e, trace ? undefined : p.s.id)} onDoubleClick={() => setPage('coupe')} style={{ cursor: 'move' }}>
                  {isA && <circle r={13} fill={col} fillOpacity={0.18} stroke={col} />}
                  {(() => { const ic = iconOf(p.s); return ic
                    ? <><circle r={15} fill="#fff" stroke={col} strokeWidth={2.5} /><image href={ic.href} x={ic.wide ? -12 : -10} y={-10} width={ic.wide ? 24 : 20} height={20} style={{ pointerEvents: 'none' }} /></>
                    : <circle r={6.5} fill={col} stroke="hsl(var(--background))" strokeWidth={2} /> })()}
                  {p.auto && <circle r={9} fill="none" stroke="hsl(var(--muted-foreground))" strokeDasharray="2 2" />}
                  {planLabels && <text y={iconOf(p.s) ? -19 : -12} textAnchor="middle" fontSize={11} fontWeight={isA ? 700 : 500} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={3} paintOrder="stroke">{p.s.name}</text>}
                </g>
              )
            })}
            {cmpOn && <g>
              <line x1={cmpPx} x2={cmpPx} y1={0} y2={H} stroke="#fff" strokeWidth={3} pointerEvents="none" style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,.45))' }} />
              {([[cmpPx - 8, 'end', baseLabel(bg.cmp)], [cmpPx + 8, 'start', baseLabel(bg.base)]] as const).map(([x, a, t]) => <text key={a} x={x} y={18} textAnchor={a} fontSize={11} fontWeight={600} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={3} paintOrder="stroke" pointerEvents="none">{t}</text>)}
              <g data-ui transform={`translate(${cmpPx},${H / 2})`} className="outline-none [&:focus-visible>circle]:[stroke:hsl(var(--primary))] [&:focus-visible>circle]:[stroke-width:3px]" style={{ cursor: 'ew-resize' }} role="slider" aria-label="Rideau de comparaison des fonds" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((bg.cmpX ?? 0.5) * 100)} tabIndex={0}
                onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -0.02 : e.key === 'ArrowRight' ? 0.02 : 0; if (d) { e.preventDefault(); set({ planBg: { ...bg, cmpX: Math.min(1, Math.max(0, (bg.cmpX ?? 0.5) + d)) } }) } }}
                onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId) }}
                onPointerMove={(e) => { if (!(e.currentTarget as Element).hasPointerCapture(e.pointerId)) return; e.stopPropagation(); const { px } = toSvg(e); set({ planBg: { ...useUI.getState().planBg, cmpX: Math.min(1, Math.max(0, px / W)) } }) }}
                onPointerUp={(e) => { e.stopPropagation(); (e.currentTarget as Element).releasePointerCapture(e.pointerId) }}>
                <circle r={24} fill="#fff" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,.35))' }} />
                <path d="M-5 -8 L-12 0 L-5 8 M5 -8 L12 0 L5 8" fill="none" stroke="hsl(var(--primary))" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                <title>Glisser pour comparer les deux fonds (flèches ← → au clavier)</title>
              </g>
            </g>}
            <g transform={`translate(${W - 40},${H - 50})`}><circle r={18} fill="hsl(var(--card))" stroke="hsl(var(--border))" /><path d="M0 -13 L5 4 L0 0 L-5 4 Z" fill="hsl(var(--foreground))" /><text y={14} textAnchor="middle" fontSize={9} fontWeight={700} fill="hsl(var(--foreground))">N</text></g>
            {credits && <text x={W - 6} y={H - 5} textAnchor="end" fontSize={8} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={2.5} paintOrder="stroke">{credits}</text>}
            <g transform={`translate(16,${H - 22})`}><line x2={gridStep * base.sc * view.k} stroke="hsl(var(--foreground))" strokeWidth={2} /><text y={-5} fontSize={10} fill="hsl(var(--foreground))">{gridStep} m</text></g>
          </svg>
        </Card>
        {!hide && <div className="min-h-0 space-y-3 overflow-y-auto scroll-thin">
          <PlanBgPanel bg={bg} setBg={(p) => set({ planBg: { ...bg, ...p } })} crs={project.crs} planImg={project.planImg} />
          {(() => { const e = (project.emprises ?? []).find((x) => x.id === empSel); if (!e) return null
            const dedans = project.sondages.filter((sd) => { const q = posOf(project, sd); return dansPolygone(q.x, q.y, e.pts) })
            return <Card><CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2"><div><div className="font-semibold">Emprise · {e.grp}</div><div className="text-xs text-muted-foreground">{fmtNum(aire(e.pts), 0)} m² · {e.pts.length} sommets</div><div className="mt-1 text-[11px] text-muted-foreground">Glisser un sommet pour le déplacer, un point blanc pour en ajouter un ; double-clic sur un sommet pour le retirer.</div></div>
                <Button size="icon-sm" variant="ghost" aria-label="Supprimer l’emprise" title="Supprimer l’emprise (les sondages gardent leur ouvrage)" onClick={() => { useProject.getState().edit((d) => { d.emprises = (d.emprises ?? []).filter((x) => x.id !== e.id) }); setEmpSel(null) }}><Trash2 /></Button></div>
              <div className="space-y-1 text-sm"><span className="text-muted-foreground">Ouvrage</span>
                <Select value={e.grp} onValueChange={(v) => majEmprise(e.id, (x) => { x.grp = v })}>
                  <SelectTrigger className="h-8 w-full" aria-label="Ouvrage de l’emprise"><SelectValue /></SelectTrigger>
                  <SelectContent>{groups.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="text-sm"><span className="text-muted-foreground">Sondages dedans : </span>{dedans.length ? dedans.map((sd) => <span key={sd.id} className={cn('mr-1.5', sd.grp !== e.grp && 'text-[#c2410c]')} title={sd.grp !== e.grp ? `Ouvrage actuel : ${sd.grp || 'aucun'}` : undefined}>{sd.name}</span>) : '—'}</div>
              {dedans.some((sd) => sd.grp !== e.grp) && <Button size="sm" variant="outline" className="w-full" onClick={rattacherTout}>Rattacher les sondages à leur emprise</Button>}
            </CardContent></Card> })()}
          {active ? (
            <Card><CardContent className="p-4">
              <div className="flex items-start justify-between gap-2"><div><div className="font-semibold">{active.name}</div><div className="text-xs text-muted-foreground">{active.grp ?? 'sans groupe'}</div></div>
                <Button size="sm" variant="outline" onClick={() => setPage('sondages')}>Ouvrir</Button></div>
              <div className="mt-3 space-y-1 text-sm"><span className="text-muted-foreground">Symbole sur le plan</span>
                <Select value={active.sym ?? 'auto'} onValueChange={(v) => actions.updateSondage(active.id, { sym: v === 'auto' ? undefined : v })}>
                  <SelectTrigger className="h-8 w-full" aria-label="Symbole du sondage"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automatique (d’après le nom{typeOf(active) ? ` : ${typeOf(active)}` : ''})</SelectItem>
                    <SelectGroup><SelectLabel>Par type d’essai</SelectLabel>{SYM_TYPES.map((t) => <SelectItem key={t} value={t}><span className="flex items-center gap-2"><img src={symHref(iconNameOf(t))} alt="" className="h-4 w-5 object-contain" />{t} · {TYPE_LABEL[t]}</span></SelectItem>)}</SelectGroup>
                    <SelectGroup><SelectLabel>Icône libre</SelectLabel>{iconNames().map((n) => <SelectItem key={n} value={'ico:' + n}><span className="flex items-center gap-2"><img src={symHref(n)} alt="" className="h-4 w-5 object-contain" />{iconLabel(n)}</span></SelectItem>)}</SelectGroup>
                    <SelectItem value="none">Pastille simple (sans icône)</SelectItem>
                  </SelectContent>
                </Select></div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">X / Y</dt><dd className="num text-right">{fmtNum(posOf(project, active).x, 1)} / {fmtNum(posOf(project, active).y, 1)}</dd>
                <dt className="text-muted-foreground">Cote de tête</dt><dd className="num text-right">{ok(active.zt) ? fmtNum(active.zt) + ' m' : '—'}</dd>
                <dt className="text-muted-foreground">Nappe</dt><dd className="num text-right">{ok(active.nappe) ? fmtNum(active.nappe) + ' m/TN' : '—'}</dd>
                <dt className="text-muted-foreground">Profondeur</dt><dd className="num text-right">{fmtNum(depthMax(active), 1)} m</dd>
                <dt className="text-muted-foreground">Mesures</dt><dd className="num text-right">{countRows(active)}</dd>
              </dl>
              <div className="mt-3 flex justify-center rounded-lg bg-muted/30 py-2"><MiniLog sd={active} layers={project.layers} height={220} /></div>
            </CardContent></Card>
          ) : null}
          {(
            <Card><CardContent className="space-y-1.5 p-4">{groups.length > 0 && <div className="text-xs font-medium text-muted-foreground">Groupes</div>}
              {groups.map((g) => <div key={g} className="flex items-center gap-2 text-sm"><span className="h-2.5 w-2.5 rounded-full" style={{ background: groupColor(project, g) }} />{g}<span className="ml-auto text-xs text-muted-foreground">{project.sondages.filter((s) => s.grp === g).length}</span></div>)}
              {types.length > 0 && <div className="mt-1 space-y-1 border-t pt-2"><div className="text-xs font-medium text-muted-foreground">Types (icône modifiable)</div>{types.map(({ t, n }) => <div key={t} className="flex items-center gap-2 text-sm">
                {t.startsWith('ico:') ? <img src={symHref(t.slice(4))} alt="" className="h-5 w-6 object-contain" /> : (
                  <Select value={iconNameOf(t)} onValueChange={(v) => { const m = { ...useUI.getState().symMap }; if (v === defaultIcon(t)) delete m[t]; else m[t] = v; set({ symMap: m }) }}>
                    <SelectTrigger className="h-7 w-16 shrink-0 px-1.5" aria-label={`Icône des essais ${t}`} title="Changer l’icône de tous les essais de ce type"><SelectValue><img src={symHref(iconNameOf(t))} alt="" className="h-4 w-5 object-contain" /></SelectValue></SelectTrigger>
                    <SelectContent>{iconNames().map((nm) => <SelectItem key={nm} value={nm}><span className="flex items-center gap-2"><img src={symHref(nm)} alt="" className="h-4 w-5 object-contain" />{iconLabel(nm)}{nm === defaultIcon(t) ? ' (d’origine)' : ''}</span></SelectItem>)}</SelectContent>
                  </Select>)}
                <span className="min-w-0 flex-1 truncate">{typeLabel(t)}</span><span className="ml-auto text-xs text-muted-foreground">{n}</span></div>)}</div>}
              <Stamps />
              <div className="pt-1 text-[11px] text-muted-foreground">○ pointillé = position automatique</div></CardContent></Card>
          )}
        </div>}
      </div>
      <EmpriseDialog open={!!ferme} groupes={groups} nSond={ferme ? project.sondages.filter((sd) => { const q = posOf(project, sd); return dansPolygone(q.x, q.y, ferme) }).length : 0}
        defaut={ferme ? (() => { const c: Record<string, number> = {}; for (const sd of project.sondages) { const q = posOf(project, sd); if (sd.grp && dansPolygone(q.x, q.y, ferme)) c[sd.grp] = (c[sd.grp] ?? 0) + 1 } return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] })() : undefined}
        onValider={validerEmprise} onAnnuler={() => setFerme(null)} />
      <PlanPrintDialog open={printOpen} onOpenChange={setPrintOpen} project={project} list={list} pos={(s) => posOf(project, s)} />
    </div>
  )
}

/** Tampons importables : images (PNG, JPG, SVG) réduites à 96 px, conservées dans les préférences et utilisables comme icône de sondage */
function Stamps() {
  const list = useUI((s) => s.symCustom), set = useUI((s) => s.set), file = React.useRef<HTMLInputElement>(null)
  const add = async (f: File) => {
    try {
      const url = URL.createObjectURL(f), im = new Image(); im.src = url; await im.decode()
      const k = Math.min(1, 96 / Math.max(im.naturalWidth || 96, im.naturalHeight || 96)), w = Math.max(1, Math.round((im.naturalWidth || 96) * k)), h = Math.max(1, Math.round((im.naturalHeight || 96) * k))
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d')!.drawImage(im, 0, 0, w, h); URL.revokeObjectURL(url)
      set({ symCustom: [...list, { id: Math.random().toString(36).slice(2, 8), name: f.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Tampon', src: cv.toDataURL('image/png') }] })
      toast.success('Tampon ajouté', { description: 'Choisissez-le dans « Symbole sur le plan » ou dans la liste des types.' })
    } catch { toast.error('Image illisible', { description: 'Utilisez un PNG, un JPG ou un SVG.' }) }
  }
  return (
    <div className="mt-1 space-y-1.5 border-t pt-2">
      <div className="flex items-center justify-between"><div className="text-xs font-medium text-muted-foreground">Tampons importés</div>
        <Button size="xs" variant="outline" onClick={() => file.current?.click()}><Upload /> Importer</Button></div>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(f) }} />
      {list.length === 0 ? <p className="text-[11px] text-muted-foreground">Importez vos propres symboles (PNG, JPG, SVG).</p> :
        <div className="flex flex-wrap gap-1.5">{list.map((c) => (
          <div key={c.id} className="group relative grid h-9 w-9 place-items-center rounded-md border bg-white" title={c.name}>
            <img src={c.src} alt={c.name} className="h-7 w-7 object-contain" />
            <button type="button" aria-label={`Supprimer le tampon ${c.name}`} className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 place-items-center rounded-full bg-destructive text-[10px] leading-none text-destructive-foreground group-hover:grid" onClick={() => set({ symCustom: list.filter((x) => x.id !== c.id) })}>×</button>
          </div>))}</div>}
    </div>
  )
}

export function convexHull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: [number, number][] = [], up: [number, number][] = []
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  return [...lo.slice(0, -1), ...up.slice(0, -1)]
}
