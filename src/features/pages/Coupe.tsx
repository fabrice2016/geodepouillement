import * as React from 'react'
import { useFigs } from '@/lib/figures'
import { Droplets, Download, Maximize2, Minus, Plus, Scissors, Trash2, Layers as LayersIcon, Link2, Merge, Compass, Map as MapIcon } from 'lucide-react'
import { toast } from 'sonner'
import { EquipDraw } from '@/components/EquipDraw'
import { hasEquip } from '@/core/equip'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tip } from '@/components/ui/tooltip'
import { EmptyState, NumInput, Swatch } from '@/components/common'
import { TRACKS, fmtP } from '@/core/catalog'
import { depthMax, groupColor } from '@/core/calc'
import { layerAt, ok, stress } from '@/core/geocore'
import { download, slug, stamp } from '@/lib/io'
import { curvesFor, resolveCssVars, type CurveData } from '@/lib/coupe'
import { useVisible } from '@/lib/useVisible'
import { actions, useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { nomCouche, type Layer } from '@/core/types'
import { useProjetAffiche } from '@/lib/useAffiche'
import { StratCell, unitesStrat } from '@/components/StratCell'
import { NomCoucheToggle } from '@/components/NomCoucheToggle'

/** nom de couche à afficher selon la bascule globale stratigraphie / lithologie */
/** Légende : une entrée par nom affiché (en mode Stratigraphie, une par formation, avec sa couleur unique) */
const legende = (ls: Layer[]) => { const m = new Map<string, Layer>(); ls.forEach((l) => { const k = l.name.trim().toLowerCase(); if (!m.has(k)) m.set(k, l) }); return [...m.values()] }
const useNom = () => { const m = useUI((s) => s.nomCouche ?? 'strat'); return (l?: Layer | null) => nomCouche(l, m) }
import { cn, fmtNum } from '@/lib/utils'
import type { Project, Sondage, Stratum } from '@/core/types'
import { useOrdreProfil } from '@/features/coupe/useOrdreProfil'
import { OuvrageSelect, TypeSelect, useFiltreType } from '@/features/coupe/filtres'
import { ProfilInset } from '@/features/coupe/ProfilInset'

/** Découpe un libellé en lignes d'au plus n caractères (coupure aux espaces) */
const wrapTxt = (t: string, n: number) => t.split(/\s+/).reduce<string[]>((a, w) => { const last = a[a.length - 1]; if (last !== undefined && (last + ' ' + w).length <= n) a[a.length - 1] = last + ' ' + w; else a.push(w); return a }, [])
const AXW = 56, LW = 96, NW = 124, GAP = 10, SNAP = 0.05

export function CoupePage() {
  const { project, list: visibles, active } = useVisible()
  const ui = useUI()
  // coupe multi-sondages : filtre par type de sondage (préfixe du nom), puis ordre du profil tracé sur le plan
  const { filtree } = useFiltreType(visibles, ui.coupeTyp)
  const list = ui.coupeMode === 'multi' ? filtree : visibles
  const wrapRef = React.useRef<HTMLDivElement>(null)
  const [wrapW, setWrapW] = React.useState<number | undefined>(undefined)
  const [wrapH, setWrapH] = React.useState<number | undefined>(undefined)
  React.useEffect(() => {
    const el = wrapRef.current; if (!el) return
    const on = () => { setWrapW(el.clientWidth - 4); setWrapH(el.clientHeight - 4) }
    on(); const ro = new ResizeObserver(on); ro.observe(el); return () => ro.disconnect()
  }, [])
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [hoverZ, setHoverZ] = React.useState<number | null>(null)
  const [selId, setSelId] = React.useState<string | null>(null)
  const multi = ui.coupeMode === 'multi'
  // profil d'alignement : les sondages de la coupe multi-sondages sont rangés le long d'une direction choisie sur le plan
  const prof = ui.coupeProfil ?? { on: false, az: null }
  const profOn = multi && prof.on && list.length > 1
  const { az, ordered } = useOrdreProfil(project, list, profOn)

  if (!project.sondages.length) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<LayersIcon />} title="Rien à afficher" description="Créez des sondages et des strates, ou chargez la démonstration depuis le menu Fichier." /></div>
  if (!active) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<LayersIcon />} title="Aucun sondage dans ce groupe" /></div>

  const zmaxOf = (sd: Sondage) => Math.max(2, Math.ceil(depthMax(sd) + 0.5))
  const fit = () => {
    const h = (wrapRef.current?.clientHeight ?? 600) - 150
    const zm = multi ? Math.max(...list.map(zmaxOf)) : zmaxOf(active)
    ui.set({ coupeScale: Math.max(6, Math.min(60, Math.floor(h / zm))) })
  }

  const exportSvg = () => {
    if (!svgRef.current) return
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--background').trim()
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    rect.setAttribute('width', '100%'); rect.setAttribute('height', '100%'); rect.setAttribute('fill', `hsl(${bg})`)
    clone.insertBefore(rect, clone.firstChild)
    clone.querySelectorAll('[data-ui]').forEach((n) => n.remove())
    let txt = new XMLSerializer().serializeToString(clone)
    txt = resolveCssVars(txt)
    download(txt, `${slug(project.name)}_coupe_${multi ? 'multi' : slug(active.name)}_${stamp()}.svg`, 'image/svg+xml')
    toast.success('Coupe exportée (.svg)')
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Toolbar fit={fit} exportSvg={exportSvg} active={active} />
      <div className={cn('relative grid min-h-0 flex-1 grid-cols-1', !multi && 'lg:grid-cols-[minmax(0,1fr)_300px]')}>
        <div ref={wrapRef} className="min-h-0 overflow-auto scroll-thin bg-muted/20">
          {multi
            ? <MultiView availW={wrapW} availH={wrapH} project={project} list={ordered} locked={profOn} svgRef={svgRef} hoverZ={hoverZ} setHoverZ={setHoverZ} selId={selId} setSelId={setSelId} />
            : <SingleView avail={wrapW} project={project} sd={active} svgRef={svgRef} hoverZ={hoverZ} setHoverZ={setHoverZ} selId={selId} setSelId={setSelId} />}
        </div>
        {multi
          ? selId && <div className="absolute right-3 top-3 z-10 w-72 rounded-xl shadow-lg"><Inspector floating project={project} sd={active} hoverZ={hoverZ} selId={selId} setSelId={setSelId} multi /></div>
          : <Inspector project={project} sd={active} hoverZ={hoverZ} selId={selId} setSelId={setSelId} multi={false} />}
        {profOn && prof.encart !== false && <div className="absolute bottom-3 left-3 z-10"><ProfilInset project={project} list={list} az={az} auto={prof.az === null} setAz={(a) => ui.set({ coupeProfil: { ...prof, az: a } })} onClose={() => ui.set({ coupeProfil: { ...prof, encart: false } })} /></div>}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- barre d'outils */
/** Filtres de la coupe multi-sondages : ouvrage (filtre commun de l'appli) et type de sondage */
function ToolbarFiltres() {
  const { project, list } = useVisible()
  const coupeTyp = useUI((s) => s.coupeTyp)
  const { types, typ } = useFiltreType(list, coupeTyp)
  return <>
    <OuvrageSelect project={project} />
    <TypeSelect types={types} total={list.length} typ={typ} onChange={(t) => useUI.getState().set({ coupeTyp: t })} />
  </>
}

function Toolbar({ fit, exportSvg, active }: { fit: () => void; exportSvg: () => void; active: Sondage }) {
  const nomL = useNom()
  const ui = useUI()
  const { project } = useVisible()
  const PA = useProjetAffiche(project)
  const multi = ui.coupeMode === 'multi'
  const present = React.useMemo(() => new Set(curvesFor(project, active).map((c) => c.c.track)), [project, active])
  const auto = ui.coupeTracks.length === 0
  const shown = (k: string) => (auto ? present.has(k) : ui.coupeTracks.includes(k))
  const toggleTrack = (k: string) => {
    const cur = auto ? TRACKS.filter((t) => present.has(t.key)).map((t) => t.key) : ui.coupeTracks
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]
    ui.set({ coupeTracks: next })
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-4 py-2">
      <ToggleGroup type="single" value={ui.coupeMode} onValueChange={(v) => v && ui.set({ coupeMode: v as 'sondage' | 'multi' })} aria-label="Mode d’affichage">
        <ToggleGroupItem value="sondage">Un sondage</ToggleGroupItem>
        <ToggleGroupItem value="multi">Multi-sondages</ToggleGroupItem>
      </ToggleGroup>
      <ToggleGroup type="single" value={ui.coupeAxis} onValueChange={(v) => v && ui.set({ coupeAxis: v as 'depth' | 'ngf' })} aria-label="Axe vertical">
        <ToggleGroupItem value="depth">m/TN</ToggleGroupItem>
        <ToggleGroupItem value="ngf">NGF</ToggleGroupItem>
      </ToggleGroup>
      <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5">
        <Tip label="Réduire l’échelle"><Button variant="ghost" size="icon-sm" onClick={() => ui.set({ coupeScale: Math.max(6, ui.coupeScale / 1.25) })} aria-label="Réduire"><Minus /></Button></Tip>
        <span className="num w-14 text-center text-xs text-muted-foreground">{Math.round(ui.coupeScale)} px/m</span>
        <Tip label="Agrandir l’échelle"><Button variant="ghost" size="icon-sm" onClick={() => ui.set({ coupeScale: Math.min(120, ui.coupeScale * 1.25) })} aria-label="Agrandir"><Plus /></Button></Tip>
        <Tip label="Ajuster à la hauteur"><Button variant="ghost" size="icon-sm" onClick={fit} aria-label="Ajuster"><Maximize2 /></Button></Tip>
      </div>
      {!multi && (
        <>
          <Popover>
            <PopoverTrigger asChild><Button variant="outline" size="sm" className="h-8">Pistes d’essais <span className="ml-1 rounded bg-primary/10 px-1.5 text-xs text-primary">{TRACKS.filter((t) => shown(t.key) && present.has(t.key)).length}</span></Button></PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-2">
              <div className="flex items-center justify-between px-2 pb-1"><span className="text-xs font-medium text-muted-foreground">Pistes à afficher</span><Button variant="ghost" size="xs" onClick={() => ui.set({ coupeTracks: [] })} disabled={auto}>Auto</Button></div>
              {TRACKS.map((t) => (
                <label key={t.key} className={cn('flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent', !present.has(t.key) && 'opacity-45')}>
                  <Checkbox checked={shown(t.key) && present.has(t.key)} disabled={!present.has(t.key)} onCheckedChange={() => toggleTrack(t.key)} />
                  <span className="h-2 w-2 rounded-full" style={{ background: t.col }} />{t.menu}
                </label>
              ))}
            </PopoverContent>
          </Popover>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={ui.coupeValues} onCheckedChange={(v) => ui.set({ coupeValues: v })} /> Valeurs</label>
        </>
      )}
      {multi && (
        <Select value={ui.coupeLink} onValueChange={(v) => ui.set({ coupeLink: v as 'none' | 'delta' | 'same' })}>
          <SelectTrigger className="h-8 w-52 text-xs" aria-label="Liaison des limites"><Link2 className="mr-1 h-3.5 w-3.5 opacity-60" /><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sondages indépendants</SelectItem>
            <SelectItem value="delta">Limites liées : même décalage</SelectItem>
            <SelectItem value="same">Limites liées : même cote</SelectItem>
          </SelectContent>
        </Select>
      )}
      {multi && <ToolbarFiltres />}
      {multi && (
        <Tip label={ui.coupeProfil?.on ? 'Désactiver le profil : retour à l’ordre initial des sondages' : 'Ranger les sondages le long d’un profil tracé sur le plan d’implantation'}>
          <Button variant={ui.coupeProfil?.on ? 'default' : 'outline'} size="sm" className="h-8" aria-pressed={!!ui.coupeProfil?.on}
            onClick={() => ui.set({ coupeProfil: { ...ui.coupeProfil, az: ui.coupeProfil?.az ?? null, on: !ui.coupeProfil?.on, encart: true } })}><Compass /> Profil sur le plan</Button>
        </Tip>
      )}
      {multi && ui.coupeProfil?.on && ui.coupeProfil.encart === false && (
        <Tip label="Rouvrir l’encart du plan (l’ordre du profil est conservé)">
          <Button variant="outline" size="sm" className="h-8" onClick={() => ui.set({ coupeProfil: { ...ui.coupeProfil, encart: true } })}><MapIcon /> Afficher le plan</Button>
        </Tip>
      )}
      {multi && (
        <ul className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" aria-label="Légende">
          {legende(PA.layers).slice(0, 14).map((l) => <li key={l.id} className="flex items-center gap-1.5 text-xs"><Swatch color={l.color} className="h-3.5 w-3.5" />{l.name}</li>)}
        </ul>
      )}
      <Button variant="outline" size="sm" className="ml-auto h-8" onClick={exportSvg}><Download /> SVG</Button>
    </div>
  )
}

/* ---------------------------------------------------------------- éléments communs */
function Shape({ kind, x, y, color, r = 3.6 }: { kind: string; x: number; y: number; color: string; r?: number }) {
  const common = { fill: color, stroke: 'hsl(var(--background))', strokeWidth: 1 }
  switch (kind) {
    case 'square': return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} {...common} />
    case 'diamond': return <path d={`M${x} ${y - r - 1}L${x + r + 1} ${y}L${x} ${y + r + 1}L${x - r - 1} ${y}Z`} {...common} />
    case 'tri': return <path d={`M${x} ${y - r - 1}L${x + r + 1} ${y + r}L${x - r - 1} ${y + r}Z`} {...common} />
    case 'cross': return <path d={`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`} stroke={color} strokeWidth={2} fill="none" />
    case 'plus': return <path d={`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`} stroke={color} strokeWidth={2} fill="none" />
    default: return <circle cx={x} cy={y} r={r} {...common} />
  }
}

/** Gestionnaires de glissement d'une limite de couche. Ce n'est PAS un hook : appelé pour chaque limite, dont le nombre varie
 *  (scinder / fusionner une strate). Le drapeau `dragging` est un ref unique créé par le composant. */
function boundaryDrag(
  dragging: React.MutableRefObject<boolean>,
  yToZ: (clientY: number) => number,
  onMove: (z: number, e: React.PointerEvent) => void,
) {
  return {
    onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); dragging.current = true },
    onPointerMove: (e: React.PointerEvent) => { if (!dragging.current) return; e.preventDefault(); onMove(yToZ(e.clientY), e) },
    onPointerCancel: () => { dragging.current = false },
    onPointerUp: (e: React.PointerEvent) => { dragging.current = false; try { (e.currentTarget as Element).releasePointerCapture(e.pointerId) } catch { /* ignoré */ } },
  }
}
const snap = (z: number, shift: boolean) => { const s = shift ? 0.01 : SNAP; return Math.round(z / s) * s }
const sortedStrata = (sd: Sondage) => [...sd.strata].sort((a, b) => a.top - b.top)
const elevOf = (project: Project, sd: Sondage, z: number, axis: 'depth' | 'ngf') => (axis === 'ngf' && ok(sd.zt) ? sd.zt - z : z)

/* ---------------------------------------------------------------- un sondage */
/** pistes dont chaque paramètre a sa propre colonne */
const SPLIT = new Set(['forage'])

export function SingleView({ project, sd, svgRef, hoverZ, setHoverZ, selId, setSelId, avail }: { avail?: number; project: Project; sd: Sondage; svgRef: React.RefObject<SVGSVGElement>; hoverZ: number | null; setHoverZ: (z: number | null) => void; selId: string | null; setSelId: (id: string | null) => void }) {
  const nomL = useNom()
  const ui = useUI()
  const pxm = ui.coupeScale
  const curves = React.useMemo(() => curvesFor(project, sd), [project, sd])
  const auto = ui.coupeTracks.length === 0
  const tracks = TRACKS.filter((t) => curves.some((c) => c.c.track === t.key) && (auto || ui.coupeTracks.includes(t.key)))
  const zmax = Math.max(2, Math.ceil(depthMax(sd) + 0.5))
  // colonnes : une par piste ; la piste Forage (paramètres enregistrés) en a une par paramètre, superposées elles sont illisibles
  const cols = tracks.flatMap((t) => {
    const cs = curves.filter((c) => c.c.track === t.key)
    return SPLIT.has(t.key) && cs.length > 1 ? cs.map((c, i) => ({ key: `${t.key}-${c.c.id}`, tr: t, cs: [c], title: i === 0 ? t.title : '', sub: true })) : [{ key: t.key, tr: t, cs, title: t.title, sub: false }]
  })
  const maxLegend = Math.max(1, ...cols.map((c) => c.cs.length))
  const yTop = 52 + maxLegend * 13
  const H = yTop + zmax * pxm + 36
  const eqW = hasEquip(sd.equip) ? 84 : 0
  // les colonnes se partagent la largeur disponible (176 px au minimum, 112 px pour une colonne d'un seul paramètre de forage)
  const fixedW = AXW + LW + NW + 24 + eqW + 20
  const poids = (c: (typeof cols)[number]) => (c.sub ? 0.55 : 1), mini = (c: (typeof cols)[number]) => (c.sub ? 112 : 176)
  const unite = avail && cols.length ? (avail - fixedW - cols.length * GAP) / cols.reduce((a, c) => a + poids(c), 0) : 0
  const CW = cols.map((c) => Math.max(mini(c), Math.floor(poids(c) * unite)))
  const XC = CW.map((_, i) => AXW + LW + NW + 24 + eqW + CW.slice(0, i).reduce((a, w) => a + w + GAP, 0))
  const W = fixedW + CW.reduce((a, w) => a + w + GAP, 0)
  const y = (z: number) => yTop + z * pxm
  const strata = sortedStrata(sd)
  const PA = useProjetAffiche(project) // rendu : nom et couleur de la formation en mode Stratigraphie
  const lay = (id: string) => PA.layers.find((l) => l.id === id)
  const yToZ = (cy: number) => { const r = svgRef.current!.getBoundingClientRect(); return (cy - r.top - yTop) / pxm }
  const [dragId, setDragId] = React.useState<string | null>(null)
  const draggingRef = React.useRef(false)

  const bounds: { upper: Stratum; lower: Stratum | null; z: number }[] = []
  strata.forEach((t, i) => { const n = strata[i + 1]; if (!n || Math.abs(n.top - t.base) < 0.011) bounds.push({ upper: t, lower: n ?? null, z: t.base }) })

  const dragHandlers = (b: (typeof bounds)[number]) => boundaryDrag(draggingRef, yToZ, (z, e) => actions.moveBoundary(sd.id, b.upper.id, b.lower?.id ?? null, snap(z, e.shiftKey)))
  const ticks: number[] = []
  const step = pxm >= 40 ? 0.5 : pxm >= 20 ? 1 : pxm >= 10 ? 2 : 5
  for (let t = 0; t <= zmax; t += step) ticks.push(t)
  const lab = (z: number) => fmtNum(elevOf(project, sd, z, ui.coupeAxis), Number.isInteger(step) ? 0 : 1)

  const onMove = (e: React.PointerEvent) => { const z = yToZ(e.clientY); setHoverZ(z >= 0 && z <= zmax ? z : null) }
  const tipV = ok(hoverZ) ? hoverZ : null
  const fg = useFigs(project.layers.map((l) => l.id))

  return (
    <svg ref={svgRef} width={W} height={H} className="block select-none bg-background" onPointerMove={onMove} onPointerLeave={() => setHoverZ(null)} role="img" aria-label={`Coupe du sondage ${sd.name}`}
      onClick={() => setSelId(null)}>
      {fg.defs}
      <text x={AXW} y={20} fontSize={14} fontWeight={700} fill="hsl(var(--foreground))">{sd.name}</text>
      <text x={AXW + 70} y={20} fontSize={11} fill="hsl(var(--muted-foreground))">{sd.grp ?? ''}{ok(sd.zt) ? ` · tête ${fmtNum(sd.zt)} m NGF` : ''}</text>
      <text x={AXW - 6} y={yTop - 8} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{ui.coupeAxis === 'ngf' && ok(sd.zt) ? 'NGF' : 'm/TN'}</text>

      {/* grille + axe */}
      {ticks.map((t) => (<g key={t}><line x1={AXW - 4} x2={W - 10} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray={Number.isInteger(t) ? undefined : '1 4'} opacity={Number.isInteger(t) ? 0.9 : 0.6} /><text x={AXW - 8} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{lab(t)}</text></g>))}

      <text x={AXW + LW / 2} y={yTop - 8} textAnchor="middle" fontSize={10} fontWeight={600} fill="hsl(var(--muted-foreground))">Lithologie</text>
      <text x={AXW + LW + NW / 2} y={yTop - 8} textAnchor="middle" fontSize={10} fontWeight={600} fill="hsl(var(--muted-foreground))">Faciès</text>
      {/* lithologie */}
      <g>
        {strata.map((t) => {
          const l = lay(t.layerId)
          const isSel = selId === t.id
          return (
            <g key={t.id}>
              <rect x={AXW} y={y(t.top)} width={LW} height={Math.max(1, y(t.base) - y(t.top))} fill={l?.color ?? '#ccc'} stroke="hsl(var(--foreground) / 0.45)" strokeWidth={isSel ? 2 : 0.8}
                onClick={(e) => { e.stopPropagation(); setSelId(t.id) }} onDoubleClick={(e) => { e.stopPropagation(); actions.splitStratum(sd.id, t.id, snap(yToZ(e.clientY), false)) }} style={{ cursor: 'pointer' }} />
              {fg.has(t.layerId) && <rect x={AXW} y={y(t.top)} width={LW} height={Math.max(1, y(t.base) - y(t.top))} fill={fg.fill(t.layerId)} pointerEvents="none" />}
              <rect x={AXW + LW} y={y(t.top)} width={NW} height={Math.max(1, y(t.base) - y(t.top))} fill="hsl(var(--card))" stroke="hsl(var(--foreground) / 0.45)" strokeWidth={0.8} onClick={(e) => { e.stopPropagation(); setSelId(t.id) }} style={{ cursor: 'pointer' }} />
              {(() => { const hh = y(t.base) - y(t.top), L = wrapTxt(nomL(l), 19).slice(0, Math.max(1, Math.floor((hh - 2) / 13))); return hh > 11 ? <text x={AXW + LW + NW / 2} y={(y(t.top) + y(t.base)) / 2 + 4 - (L.length - 1) * 6.5} textAnchor="middle" fontSize={11} fill="hsl(var(--foreground))" pointerEvents="none">{L.map((q, i) => <tspan key={i} x={AXW + LW + NW / 2} dy={i ? 13 : 0}>{q}</tspan>)}</text> : null })()}
            </g>
          )
        })}
        {/* limites déplaçables */}
        {bounds.map((b) => {
          const h = dragHandlers(b)
          return (
            <g key={b.upper.id} data-ui>
              <rect x={AXW - 6} y={y(b.z) - 5} width={LW + 12} height={10} fill="transparent" style={{ cursor: 'row-resize' }} {...h}
                onPointerDown={(e) => { h.onPointerDown(e); setDragId(b.upper.id) }} onPointerUp={(e) => { h.onPointerUp(e); setDragId(null) }}
                onDoubleClick={(e) => { e.stopPropagation(); if (b.lower) actions.mergeWithNext(sd.id, b.upper.id) }}><title>Glisser : déplacer la limite (Maj = 1 cm) · double-clic : fusionner les deux strates</title></rect>
              <rect x={AXW + LW - 3} y={y(b.z) - 3} width={6} height={6} rx={1.5} fill="hsl(var(--primary))" opacity={dragId === b.upper.id ? 1 : 0.55} pointerEvents="none" />
              {dragId === b.upper.id && <text x={AXW + LW + 10} y={y(b.z) + 4} fontSize={11} fontWeight={600} fill="hsl(var(--primary))" pointerEvents="none">{fmtNum(b.z)} m</text>}
            </g>
          )
        })}
      </g>

      {/* équipement du forage */}
      {sd.equip && eqW > 0 && (
        <g>
          <text x={AXW + LW + NW + 14} y={36} fontSize={12} fontWeight={600} fill="#2e9e3e">Équipement</text>
          <rect x={AXW + LW + NW + 10} y={yTop} width={eqW - 4} height={zmax * pxm} fill="hsl(var(--muted))" fillOpacity={0.25} stroke="hsl(var(--border))" />
          <EquipDraw equip={sd.equip} x={AXW + LW + NW + 10} w={eqW - 4} Y={y} z0={0} z1={zmax} u={3.4} id={`c-${sd.id}`} labels={pxm >= 14} />
        </g>
      )}

      {/* pistes */}
      {cols.map((col, ti) => {
        const x0 = XC[ti], TW = CW[ti], cs = col.cs
        return (
          <g key={col.key}>
            {col.title && <text x={x0} y={36} fontSize={12} fontWeight={600} fill={col.tr.col}>{col.title}</text>}
            {cs.map((c, ci) => (
              <g key={c.c.id}>
                <Shape kind={c.shape} x={x0 + 5} y={yTop - 8 - (maxLegend - 1 - ci) * 13 - (maxLegend - cs.length) * 0 - 0} color={c.c.color} r={3} />
                <text x={x0 + 14} y={yTop - 5 - (maxLegend - 1 - ci) * 13} fontSize={9.5} fill="hsl(var(--foreground))">{c.c.label} <tspan fill="hsl(var(--muted-foreground))">{c.log ? c.lo.toExponential(0) : c.lo}–{c.log ? c.hi.toExponential(0) : c.hi} {c.c.unit}</tspan></text>
              </g>
            ))}
            <rect x={x0} y={yTop} width={TW} height={zmax * pxm} fill="hsl(var(--muted))" fillOpacity={0.25} stroke="hsl(var(--border))" />
            {strata.map((t) => <rect key={t.id} x={x0} y={y(t.top)} width={TW} height={Math.max(0, y(t.base) - y(t.top))} fill={lay(t.layerId)?.color ?? '#ccc'} fillOpacity={0.18} />)}
            {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={x0 + f * TW} x2={x0 + f * TW} y1={yTop} y2={yTop + zmax * pxm} stroke="hsl(var(--border))" strokeDasharray="2 4" />)}
            {(() => {
              // placement des étiquettes calculé ici (rendu pur) : marqueurs d'abord, puis étiquettes sans chevauchement
              const occ: Box[] = cs.flatMap((c) => c.c.style === 'line' ? [] : c.pts.map((p) => { const X = pxOf(c, x0, TW)(p.v), Y = y(p.z); return { x0: X - 4, x1: X + 4, y0: Y - 4, y1: Y + 4 } }))
              const labs = cs.map((c) => (ui.coupeValues && c.c.style !== 'line' ? c.pts.map((p) => { const t = fmtP(p.v, c.c.p); const at = placeLabel(occ, pxOf(c, x0, TW)(p.v), y(p.z), t, x0, x0 + TW + 8); return at && { ...at, t } }) : []))
              return cs.map((c, ci) => <CurvePlot key={c.c.id} c={c} x0={x0} w={TW} y={y} labels={labs[ci]} />)
            })()}
          </g>
        )
      })}

      {/* nappe */}
      {ok(sd.nappe) && <g pointerEvents="none"><line x1={AXW - 4} x2={W - 10} y1={y(sd.nappe)} y2={y(sd.nappe)} stroke="#2563eb" strokeWidth={1.6} strokeDasharray="7 4" />
        <path d={`M${AXW - 30} ${y(sd.nappe) - 6} l8 0 l-4 7 z`} fill="#2563eb" /><text x={W - 12} y={y(sd.nappe) - 4} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#2563eb">nappe {fmtNum(sd.nappe)} m/TN</text></g>}

      {/* curseur */}
      {tipV !== null && <g pointerEvents="none" data-ui><line x1={AXW - 4} x2={W - 10} y1={y(tipV)} y2={y(tipV)} stroke="hsl(var(--primary))" strokeWidth={1} opacity={0.8} />
        <rect x={2} y={y(tipV) - 9} width={AXW - 8} height={18} rx={4} fill="hsl(var(--primary))" /><text x={AXW / 2 - 2} y={y(tipV) + 4} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="hsl(var(--primary-foreground))">{lab(tipV)}</text></g>}
    </svg>
  )
}

type Box = { x0: number; x1: number; y0: number; y1: number }
/** Place l'étiquette de valeur à droite, sinon à gauche du point ; l'omet si elle chevauche une autre étiquette de la piste */
function placeLabel(occ: Box[], px: number, py: number, txt: string, xmin: number, xmax: number): { x: number; anchor: 'start' | 'end'; dy: number } | null {
  const w = txt.length * 5.4 + 2
  // à droite, à gauche, puis légèrement décalée vers le haut ou le bas
  for (const dy of [0, -9, 9]) {
    const cands: [number, 'start' | 'end', Box][] = [[px + 6, 'start', { x0: px + 5, x1: px + 6 + w, y0: py + dy - 6, y1: py + dy + 6 }], [px - 6, 'end', { x0: px - 6 - w, x1: px - 5, y0: py + dy - 6, y1: py + dy + 6 }]]
    for (const [x, anchor, b] of cands) {
      if (b.x0 < xmin || b.x1 > xmax) continue
      if (occ.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue
      occ.push(b); return { x, anchor, dy }
    }
  }
  return null
}

const pxOf = (c: CurveData, x0: number, w: number) => (v: number) => x0 + 6 + (((c.log ? Math.log10(v) - Math.log10(c.lo) : v - c.lo) / ((c.log ? Math.log10(c.hi) - Math.log10(c.lo) : c.hi - c.lo) || 1)) * (w - 12))

function CurvePlot({ c, x0, w, y, labels }: { c: CurveData; x0: number; w: number; y: (z: number) => number; labels: ({ x: number; anchor: 'start' | 'end'; dy: number; t: string } | null)[] }) {
  const px = pxOf(c, x0, w)
  const pts = c.pts.map((p) => `${px(p.v).toFixed(1)},${y(p.z).toFixed(1)}`).join(' ')
  const style = c.c.style
  return (
    <g>
      {(style === 'line' || style === 'linepts') && c.pts.length > 1 && <polyline points={pts} fill="none" stroke={c.c.color} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />}
      {style === 'mark' && c.pts.length > 1 && <polyline points={pts} fill="none" stroke={c.c.color} strokeOpacity={0.35} strokeDasharray="3 3" />}
      {(style === 'linepts' || style === 'mark') && c.pts.map((p, i) => (
        <g key={i}><Shape kind={c.shape} x={px(p.v)} y={y(p.z)} color={c.c.color} /><title>{`z = ${fmtNum(p.z)} m · ${c.c.label} = ${fmtP(p.v, c.c.p)} ${c.c.unit}`}</title>
          {labels[i] && <text x={labels[i]!.x} y={y(p.z) + labels[i]!.dy + 3.5} textAnchor={labels[i]!.anchor} fontSize={9.5} fill="hsl(var(--foreground))" style={{ paintOrder: 'stroke' }} stroke="hsl(var(--background))" strokeWidth={3}>{labels[i]!.t}</text>}
        </g>
      ))}
    </g>
  )
}

/* ---------------------------------------------------------------- multi-sondages */
function MultiView({ availW, availH, project, list, locked = false, svgRef, hoverZ, setHoverZ, selId, setSelId }: { project: Project; list: Sondage[]; locked?: boolean; svgRef: React.RefObject<SVGSVGElement>; hoverZ: number | null; setHoverZ: (z: number | null) => void; selId: string | null; setSelId: (id: string | null) => void; availW?: number; availH?: number }) {
  const nomL = useNom()
  const ui = useUI()
  const pxm = ui.coupeScale
  const unit = availW ? (availW - AXW - 30) / list.length : 130
  const CW = Math.max(60, Math.min(220, Math.round(unit * 0.65))), SP = Math.max(30, Math.round(unit * 0.35))
  const ngf = ui.coupeAxis === 'ngf' && list.some((s) => ok(s.zt))
  const zRef = ngf ? Math.max(...list.map((s) => (ok(s.zt) ? s.zt : -Infinity))) : 0
  const top = (sd: Sondage) => (ngf ? zRef - (ok(sd.zt) ? sd.zt : zRef) : 0) // décalage vertical (m) du terrain
  const bottom = Math.max(...list.map((s) => top(s) + depthMax(s) + 0.5))
  const zmax = Math.max(2, Math.ceil(bottom))
  const yTop = 70
  // réordonnancement des colonnes : glisser le nom d'un sondage, ou flèches au survol
  const [hovCol, setHovCol] = React.useState<string | null>(null)
  const [dragCol, setDragCol] = React.useState<{ id: string; x0: number; dx: number } | null>(null)
  const targetOf = (id: string, dx: number) => { const i = list.findIndex((s) => s.id === id); return Math.max(0, Math.min(list.length - 1, Math.round(i + dx / (CW + SP)))) }
  React.useEffect(() => {
    if (availH) ui.set({ coupeScale: Math.max(6, Math.min(120, Math.floor((availH - yTop - 36) / zmax))) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availH, zmax])
  const H = yTop + zmax * pxm + 36
  const W = Math.max(AXW + list.length * (CW + SP) + 20, availW ?? 0)
  const y = (z: number) => yTop + z * pxm
  const xOf = (i: number) => AXW + 10 + i * (CW + SP)
  const PA = useProjetAffiche(project) // rendu : nom et couleur de la formation en mode Stratigraphie
  const lay = (id: string) => PA.layers.find((l) => l.id === id)
  const yToZ = (cy: number) => { const r = svgRef.current!.getBoundingClientRect(); return (cy - r.top - yTop) / pxm }
  const [dragKey, setDragKey] = React.useState<string | null>(null)
  const lab = (z: number) => fmtNum(ngf ? zRef - z : z, 0)

  const move = (sd: Sondage, b: { upper: Stratum; lower: Stratum | null; z: number }, zAbs: number, shift: boolean) => {
    const z = snap(zAbs - top(sd), shift)
    const items = [{ sdId: sd.id, upperId: b.upper.id, lowerId: b.lower?.id ?? null, z }]
    if (ui.coupeLink !== 'none') {
      const rank = sortedStrata(sd).findIndex((t) => t.id === b.upper.id)
      list.forEach((o) => {
        if (o.id === sd.id) return
        const os = sortedStrata(o)
        const u = os[rank]
        if (!u) return
        const l = os[rank + 1] && Math.abs(os[rank + 1].top - u.base) < 0.011 ? os[rank + 1] : null
        const nz = ui.coupeLink === 'delta' ? u.base + (z - b.z) : z + top(sd) - top(o)
        items.push({ sdId: o.id, upperId: u.id, lowerId: l?.id ?? null, z: nz })
      })
    }
    actions.moveBoundaries(items, `multi-${sd.id}-${b.upper.id}`)
  }

  const ticks: number[] = []
  const step = pxm >= 30 ? 1 : pxm >= 14 ? 2 : 5
  for (let t = 0; t <= zmax; t += step) ticks.push(t)

  // zones de corrélation entre colonnes voisines (même couche, même rang d'apparition)
  // zones de corrélation entre colonnes voisines : suites de strates consécutives de même nom affiché (une formation = un bloc
  // en mode Stratigraphie), reliées par nom et rang d'apparition
  const runs = (sd: Sondage) => sortedStrata(sd).reduce<{ id: string; lid: string; name: string; top: number; base: number }[]>((r, t) => {
    const name = (lay(t.layerId)?.name ?? '').trim().toLowerCase(), p = r[r.length - 1]
    if (p && p.name === name && Math.abs(p.base - t.top) < 0.011) p.base = t.base; else r.push({ id: t.id, lid: t.layerId, name, top: t.top, base: t.base })
    return r
  }, [])
  const links = list.slice(0, -1).flatMap((a, i) => {
    const b = list[i + 1]
    const sa = runs(a), sb = runs(b)
    const out: { key: string; lid: string; pts: string; color: string }[] = []
    const seen: Record<string, number> = {}
    sa.forEach((t) => {
      const rk = (seen[t.name] = (seen[t.name] ?? -1) + 1)
      const m = sb.filter((u) => u.name === t.name)[rk]
      if (!m) return
      const x1 = xOf(i) + CW, x2 = xOf(i + 1)
      out.push({ key: `${a.id}-${t.id}`, lid: t.lid, color: lay(t.lid)?.color ?? '#ccc', pts: `${x1},${y(top(a) + t.top)} ${x2},${y(top(b) + m.top)} ${x2},${y(top(b) + m.base)} ${x1},${y(top(a) + t.base)}` })
    })
    return out
  })
  const fg = useFigs(project.layers.map((l) => l.id))

  return (
    <svg ref={svgRef} width={W} height={H} className="block select-none bg-background" role="img" aria-label="Coupe multi-sondages" onClick={() => setSelId(null)}
      onPointerMove={(e) => { const z = yToZ(e.clientY); setHoverZ(z >= 0 && z <= zmax ? z : null) }} onPointerLeave={() => setHoverZ(null)}>
      {fg.defs}
      <text x={AXW - 6} y={yTop - 8} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{ngf ? 'NGF' : 'm/TN'}</text>
      {ticks.map((t) => (<g key={t}><line x1={AXW - 4} x2={W - 10} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" /><text x={AXW - 8} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{lab(t)}</text></g>))}
      {links.map((l) => <g key={l.key}><polygon points={l.pts} fill={l.color} fillOpacity={0.4} stroke="hsl(var(--foreground) / 0.25)" strokeWidth={0.6} />{fg.has(l.lid) && <polygon points={l.pts} fill={fg.fill(l.lid)} opacity={0.55} pointerEvents="none" />}</g>)}
      {list.map((sd, i) => {
        const x = xOf(i)
        const strata = sortedStrata(sd)
        const o = top(sd)
        const bounds: { upper: Stratum; lower: Stratum | null; z: number }[] = []
        strata.forEach((t, k) => { const n = strata[k + 1]; if (!n || Math.abs(n.top - t.base) < 0.011) bounds.push({ upper: t, lower: n ?? null, z: t.base }) })
        return (
          <g key={sd.id}>
            <g onPointerEnter={() => setHovCol(sd.id)} onPointerLeave={() => setHovCol((h) => (h === sd.id ? null : h))}>
              <rect x={x} y={yTop - 46} width={CW} height={24} fill="transparent" />
              {list.length > 1 && !locked && hovCol === sd.id && !dragCol && <>
                {i > 0 && <text x={x + 2} y={yTop - 28} fontSize={13} fill="hsl(var(--muted-foreground))" style={{ cursor: 'pointer' }} onClick={() => actions.moveSondage(sd.id, list[i - 1].id)}><title>Déplacer vers la gauche</title>◀</text>}
                {i < list.length - 1 && <text x={x + CW - 14} y={yTop - 28} fontSize={13} fill="hsl(var(--muted-foreground))" style={{ cursor: 'pointer' }} onClick={() => actions.moveSondage(sd.id, list[i + 1].id)}><title>Déplacer vers la droite</title>▶</text>}
              </>}
              <text x={x + CW / 2 + (dragCol?.id === sd.id ? dragCol.dx : 0)} y={yTop - 28} textAnchor="middle" fontSize={12} fontWeight={700} fill="hsl(var(--foreground))" style={{ cursor: list.length > 1 && !locked ? 'grab' : 'default', touchAction: 'none' }} opacity={dragCol?.id === sd.id ? 0.7 : 1}
                onPointerDown={(e) => { if (list.length < 2 || locked) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); setDragCol({ id: sd.id, x0: e.clientX, dx: 0 }) }}
                onPointerMove={(e) => { setDragCol((d) => (d && d.id === sd.id ? { ...d, dx: e.clientX - d.x0 } : d)) }}
                onPointerUp={() => { const d = dragCol; setDragCol(null); if (d && d.id === sd.id && Math.abs(d.dx) > 6) { const t = list[targetOf(sd.id, d.dx)]; if (t && t.id !== sd.id) actions.moveSondage(sd.id, t.id) } }}
                onPointerCancel={() => setDragCol(null)}><title>{locked ? 'Ordre fixé par le profil sur le plan' : 'Glisser pour réordonner'}</title>{sd.name}</text>
              {dragCol?.id === sd.id && Math.abs(dragCol.dx) > 6 && (() => { const t = targetOf(sd.id, dragCol.dx), xt = xOf(t) + (t > i ? CW + 6 : -6); return <line x1={xt} x2={xt} y1={yTop - 40} y2={yTop + 10} stroke="hsl(var(--primary))" strokeWidth={3} strokeLinecap="round" /> })()}
            </g>
            <circle cx={x + 5} cy={yTop - 38} r={0} />
            {sd.grp && <text x={x + CW / 2} y={yTop - 41} textAnchor="middle" fontSize={9} fill={groupColor(project, sd.grp)} fontWeight={600}>{sd.grp}</text>}
            {ngf && ok(sd.zt) && <text x={x + CW / 2} y={yTop - 14} textAnchor="middle" fontSize={9.5} fill="hsl(var(--muted-foreground))">{fmtNum(sd.zt)}</text>}
            {strata.map((t) => {
              const l = lay(t.layerId)
              return (
                <g key={t.id}>
                  <rect x={x} y={y(o + t.top)} width={CW} height={Math.max(1, y(o + t.base) - y(o + t.top))} fill={l?.color ?? '#ccc'} stroke="hsl(var(--foreground) / 0.45)" strokeWidth={selId === t.id ? 2 : 0.8}
                    onClick={(e) => { e.stopPropagation(); useProject_setActive(sd.id); setSelId(t.id) }} onDoubleClick={(e) => { e.stopPropagation(); actions.splitStratum(sd.id, t.id, snap(yToZ(e.clientY) - o, false)) }} style={{ cursor: 'pointer' }} />
                  {fg.has(t.layerId) && <rect x={x} y={y(o + t.top)} width={CW} height={Math.max(1, y(o + t.base) - y(o + t.top))} fill={fg.fill(t.layerId)} pointerEvents="none" />}
                  {(y(o + t.base) - y(o + t.top)) > 14 && <text x={x + CW / 2} y={(y(o + t.top) + y(o + t.base)) / 2 + 4} textAnchor="middle" fontSize={10} fill="hsl(0 0% 12%)" pointerEvents="none" stroke="rgba(255,255,255,.55)" strokeWidth={3} style={{ paintOrder: 'stroke' }}>{nomL(l).slice(0, 12)}</text>}
                </g>
              )
            })}
            {ok(sd.nappe) && <g pointerEvents="none"><line x1={x - 4} x2={x + CW + 4} y1={y(o + sd.nappe)} y2={y(o + sd.nappe)} stroke="#2563eb" strokeWidth={1.8} strokeDasharray="6 3" /><path d={`M${x - 12} ${y(o + sd.nappe) - 5} l8 0 l-4 7 z`} fill="#2563eb" /></g>}
            {bounds.map((b) => (
              <BoundaryHandle key={b.upper.id} x={x} w={CW} yy={y(o + b.z)} active={dragKey === sd.id + b.upper.id} label={fmtNum(b.z)}
                onStart={() => setDragKey(sd.id + b.upper.id)} onEnd={() => setDragKey(null)} onMove={(cy, shift) => move(sd, b, yToZ(cy), shift)}
                onMerge={() => b.lower && actions.mergeWithNext(sd.id, b.upper.id)} />
            ))}
          </g>
        )
      })}
      {hoverZ !== null && <g pointerEvents="none" data-ui><line x1={AXW - 4} x2={W - 10} y1={y(hoverZ)} y2={y(hoverZ)} stroke="hsl(var(--primary))" opacity={0.8} /><rect x={2} y={y(hoverZ) - 9} width={AXW - 8} height={18} rx={4} fill="hsl(var(--primary))" /><text x={AXW / 2 - 2} y={y(hoverZ) + 4} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="hsl(var(--primary-foreground))">{lab(hoverZ)}</text></g>}
    </svg>
  )
}
const useProject_setActive = (id: string) => useProject.getState().setActive(id)

function BoundaryHandle({ x, w, yy, active, label, onStart, onEnd, onMove, onMerge }: { x: number; w: number; yy: number; active: boolean; label: string; onStart: () => void; onEnd: () => void; onMove: (clientY: number, shift: boolean) => void; onMerge: () => void }) {
  const dragging = React.useRef(false)
  return (
    <g data-ui>
      <rect x={x - 4} y={yy - 5} width={w + 8} height={10} fill="transparent" style={{ cursor: 'row-resize' }}
        onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); dragging.current = true; onStart() }}
        onPointerMove={(e) => { if (dragging.current) { e.preventDefault(); onMove(e.clientY, e.shiftKey) } }}
        onPointerUp={(e) => { dragging.current = false; try { (e.currentTarget as Element).releasePointerCapture(e.pointerId) } catch { /* ignoré */ } onEnd() }}
        onDoubleClick={(e) => { e.stopPropagation(); onMerge() }}><title>Glisser : déplacer la limite · double-clic : fusionner</title></rect>
      <rect x={x + w - 3} y={yy - 3} width={6} height={6} rx={1.5} fill="hsl(var(--primary))" opacity={active ? 1 : 0.5} pointerEvents="none" />
      {active && <text x={x + w + 8} y={yy + 4} fontSize={10.5} fontWeight={600} fill="hsl(var(--primary))" pointerEvents="none">{label} m</text>}
    </g>
  )
}

/* ---------------------------------------------------------------- inspecteur */
function Inspector({ floating, project, sd, hoverZ, selId, setSelId, multi }: { floating?: boolean; project: Project; sd: Sondage; hoverZ: number | null; selId: string | null; setSelId: (id: string | null) => void; multi: boolean }) {
  const nomL = useNom()
  const PA = useProjetAffiche(project)
  const curves = React.useMemo(() => curvesFor(project, sd), [project, sd])
  const sel = project.sondages.flatMap((s) => s.strata.map((t) => ({ s, t }))).find((x) => x.t.id === selId)
  const L = hoverZ !== null && !multi ? layerAt(project, sd, hoverZ) : null
  const st = hoverZ !== null && !multi ? stress(project, sd, hoverZ) : null
  const near = hoverZ !== null && !multi
    ? curves.map((c) => { let best: { z: number; v: number } | null = null; let bd = Infinity; c.pts.forEach((p) => { const d = Math.abs(p.z - hoverZ); if (d < bd) { bd = d; best = p } }); return best && bd <= (c.c.style === 'line' ? 0.12 : 0.6) ? { c, p: best as { z: number; v: number }, d: bd } : null }).filter(Boolean) as { c: CurveData; p: { z: number; v: number }; d: number }[]
    : []
  return (
    <aside className={floating ? 'rounded-xl border bg-card p-2' : 'hidden min-h-0 overflow-y-auto scroll-thin border-l bg-card/40 p-3 lg:block'}>
      {sel && (
        <Card className="mb-3"><CardContent className="space-y-3 p-3">
          <div className="flex items-center justify-between"><span className="text-sm font-semibold">Strate · {sel.s.name}</span><Button variant="ghost" size="xs" onClick={() => setSelId(null)}>Fermer</Button></div>
          <label className="block text-xs text-muted-foreground">Faciès
          <Select value={sel.t.layerId} onValueChange={(v) => actions.updateStratum(sel.s.id, sel.t.id, { layerId: v })}>
            <SelectTrigger className="mt-1 h-9 text-foreground"><SelectValue>{(() => { const l = project.layers.find((q) => q.id === sel.t.layerId); return l ? <span className="flex items-center gap-2"><Swatch color={l.color} />{l.name}</span> : '—' })()}</SelectValue></SelectTrigger>
            <SelectContent>{project.layers.map((l) => <SelectItem key={l.id} value={l.id}><span className="flex items-center gap-2"><Swatch color={l.color} />{l.name}{l.form?.trim() && <span className="text-muted-foreground">· {l.form.trim()}</span>}</span></SelectItem>)}</SelectContent>
          </Select></label>
          <div className="text-xs text-muted-foreground">Stratigraphie
            <StratCell className="mt-1 h-9 text-sm text-foreground" value={sel.t.strat ?? ''} options={unitesStrat(project)} auto={project.layers.find((l) => l.id === sel.t.layerId)?.form?.trim()} onChange={(v) => actions.updateStratum(sel.s.id, sel.t.id, { strat: v })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted-foreground">Toit (m)<NumInput className="mt-1 h-8 border-input" value={sel.t.top} onCommit={(v) => v !== null && actions.updateStratum(sel.s.id, sel.t.id, { top: v })} /></label>
            <label className="text-xs text-muted-foreground">Base (m)<NumInput className="mt-1 h-8 border-input" value={sel.t.base} onCommit={(v) => v !== null && actions.updateStratum(sel.s.id, sel.t.id, { base: v })} /></label>
          </div>
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" className="flex-1" onClick={() => actions.splitStratum(sel.s.id, sel.t.id, (sel.t.top + sel.t.base) / 2)}><Scissors /> Scinder</Button>
            <Button variant="outline" size="sm" className="flex-1" onClick={() => actions.mergeWithNext(sel.s.id, sel.t.id)}><Merge /> Fusionner ↓</Button>
            <Button variant="outline" size="icon" className="text-destructive" aria-label="Supprimer la strate" onClick={() => { actions.deleteStratum(sel.s.id, sel.t.id); setSelId(null) }}><Trash2 /></Button>
          </div>
        </CardContent></Card>
      )}
      {!multi && (
        <Card className="mb-3"><CardContent className="p-3">
          <div className="mb-2 text-xs font-medium text-muted-foreground">Au curseur</div>
          {hoverZ === null ? <p className="text-sm text-muted-foreground">Survolez la coupe pour lire la profondeur, le faciès, les contraintes et les mesures proches.</p> : (
            <div className="space-y-2.5 text-sm">
              <div className="flex items-baseline justify-between"><span className="num text-lg font-semibold">{fmtNum(hoverZ)} m</span>{L && <span className="flex items-center gap-1.5 text-xs"><Swatch color={L.color} />{L.name}</span>}</div>
              {st && <dl className="grid grid-cols-3 gap-1 rounded-md bg-muted/50 p-2 text-center text-xs"><div><dt className="text-muted-foreground">σv0</dt><dd className="num font-medium">{fmtNum(st.sv, 0)}</dd></div><div><dt className="text-muted-foreground">u0</dt><dd className="num font-medium">{fmtNum(st.u, 0)}</dd></div><div><dt className="text-muted-foreground">σ’v0</dt><dd className="num font-medium">{fmtNum(st.eff, 0)}</dd></div><div className="col-span-3 text-[11px] text-muted-foreground">kPa</div></dl>}
              {near.length > 0 && <ul className="space-y-1">{near.map(({ c, p }) => <li key={c.c.id} className="flex items-center gap-2 text-xs"><span className="h-2 w-2 rounded-full" style={{ background: c.c.color }} /><span className="flex-1 truncate">{c.c.label}</span><span className="num font-medium">{fmtP(p.v, c.c.p)}</span><span className="text-muted-foreground">{c.c.unit}</span><span className="num text-[11px] text-muted-foreground">@{fmtNum(p.z, 1)}</span></li>)}</ul>}
            </div>
          )}
        </CardContent></Card>
      )}
      {!floating && <Card><CardContent className="p-3">
        <div className="mb-2 text-xs font-medium text-muted-foreground">Légende</div>
        <NomCoucheToggle className="mb-2 flex flex-wrap items-center gap-y-1" />
        <ul className="space-y-1">{legende(PA.layers.filter((l) => (multi ? true : sd.strata.some((t) => t.layerId === l.id)))).slice(0, 14).map((l) => <li key={l.id} className="flex items-center gap-2 text-xs"><Swatch color={l.color} className="h-3.5 w-3.5" />{l.name}</li>)}</ul>
        <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground"><Droplets className="mt-0.5 h-3 w-3 shrink-0" />Glisser une limite · double-clic dans une strate : la scinder · double-clic sur une limite : fusionner · Maj : pas de 1 cm.</p>
      </CardContent></Card>}
    </aside>
  )
}
