import * as React from 'react'
import { Box, ChevronDown, Download, Maximize2, Minimize2, Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { EmptyState, NumInput } from '@/components/common'
import { depthMax } from '@/core/calc'
import { PALETTES, paramOptions, setPalette, type ParamOpt } from '@/features/iso/field'
import { FitSvg } from '@/components/FitSvg'
import { CoupeView } from '@/features/iso/CoupeView'
import { PlanView } from '@/features/iso/PlanView'
import { PiezoView } from '@/features/iso/PiezoView'
import { StratiView } from '@/features/iso/StratiView'
import { exportImage, exportSvg } from '@/features/iso/shared'
import type { SceneApi } from '@/features/iso/Scene3D'
import { Vol3DSvg, type Vol3DApi } from '@/features/iso/Vol3DSvg'
import { useVisible } from '@/lib/useVisible'
import { useOrdreProfil } from '@/features/coupe/useOrdreProfil'
import { OuvrageSelect, TypeSelect, useFiltreType } from '@/features/coupe/filtres'
import { ProfilBouton, ProfilEncart } from '@/features/coupe/ProfilControls'
import { ChevronsDownUp, ChevronsUpDown, PanelRightClose, PanelRightOpen, RotateCcw } from 'lucide-react'
import { download, slug, stamp } from '@/lib/io'
import { useUI, ISO_INIT, type IsoCfg } from '@/store/ui'
import { Avance } from '@/components/Avance'
import { cn, fmtNum } from '@/lib/utils'
import { useProjetAffiche } from '@/lib/useAffiche'

const Scene3D = React.lazy(() => import('@/features/iso/Scene3D'))
const VolumeReal = React.lazy(() => import('@/features/iso/VolumeReal'))

function Sec({ id, title, cfg, set, children, hint }: { id: string; title: string; cfg: IsoCfg; set: (p: Partial<IsoCfg>) => void; children: React.ReactNode; hint?: string }) {
  return (
    <Collapsible open={cfg.open[id] ?? false} onOpenChange={(o) => set({ open: { ...cfg.open, [id]: o } })} className="rounded-xl border bg-card">
      <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold [&[data-state=open]>svg]:rotate-180">{title}<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform" /></CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t px-4 py-3">{hint && <p className="text-xs text-muted-foreground">{hint}</p>}{children}</CollapsibleContent>
    </Collapsible>
  )
}
const Row = ({ label, children, val }: { label: string; children: React.ReactNode; val?: React.ReactNode }) => <label className="grid gap-1.5 text-xs text-muted-foreground"><span className="flex justify-between"><span>{label}</span>{val !== undefined && <b className="num shrink-0 whitespace-nowrap text-foreground">{val}</b>}</span>{children}</label>
const Sw = ({ label, v, on }: { label: string; v: boolean; on: (b: boolean) => void }) => <label className="flex items-center justify-between gap-3 text-sm">{label}<Switch checked={v} onCheckedChange={on} /></label>
const Sel = ({ v, on, opts }: { v: string; on: (v: string) => void; opts: [string, string][] }) => <Select value={v} onValueChange={on}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent>{opts.map(([k, l]) => <SelectItem key={k || '_'} value={k || '__all'}>{l}</SelectItem>)}</SelectContent></Select>

/** Paramètre vide : coupe stratigraphique sans valeurs (aucune mesure n'est lue pour un essai inexistant) */
const SANS_PARAM = { id: '', test: '__aucun', param: { id: '', l: 'aucun paramètre', u: '' } as unknown as ParamOpt['param'], label: 'la stratigraphie', unit: '', n: 0 } satisfies ParamOpt

export function IsoPage() {
  const { project: projetBrut, list: tousVisibles } = useVisible()
  const project = useProjetAffiche(projetBrut) // rendu : nom et couleur de la formation en mode Stratigraphie
  const uiIso = useUI((s) => s.iso)
  const cfg: IsoCfg = React.useMemo(() => ({ ...ISO_INIT, ...uiIso }), [uiIso]) // référence stable : les vues ne se redessinent que si un réglage change
  // ordre du profil tracé sur le plan (page Coupe) : la coupe iso de A à B et les rideaux 3D le suivent
  // filtre par type de sondage (préfixe du nom) : toutes les vues (coupe, plan, 3D, isopièzes)
  const { types, typ, filtree: visibles } = useFiltreType(tousVisibles, cfg.typ)
  const { on: profilOn, ordered: all } = useOrdreProfil(project, visibles)
  const set = (p: Partial<IsoCfg>) => useUI.getState().set({ iso: { ...cfg, ...p } })
  setPalette(cfg.pal, cfg.palRev) // palette des iso-valeurs, lue par ramp() pendant le rendu des vues
  const [hide, setHide] = React.useState(false)
  const [play, setPlay] = React.useState(false)
  const [fit, setFit] = React.useState(true)
  const svgRef = React.useRef<SVGSVGElement>(null)
  const area = React.useRef<HTMLDivElement>(null)
  const [box, setBox] = React.useState<{ w: number; h: number } | null>(null)
  React.useEffect(() => {
    const el = area.current; if (!el) return
    const m = () => setBox({ w: Math.floor(el.clientWidth - 24 - 18), h: Math.floor(el.clientHeight - 24 - 28 - 18) })
    m(); const ro = new ResizeObserver(m); ro.observe(el)
    return () => ro.disconnect()
  }, [hide])
  const scene = React.useRef<SceneApi | null>(null)
  const vol3 = React.useRef<Vol3DApi | null>(null), vue3d = React.useRef<HTMLDivElement>(null)

  // profil : sondages de A à B (ordre de la liste)
  const ia = Math.max(0, all.findIndex((s) => s.id === cfg.pa)), ib = (() => { const k = all.findIndex((s) => s.id === cfg.pb); return k < 0 ? all.length - 1 : k })()
  const list = React.useMemo(() => (cfg.view === 'coupe' && all.length ? all.slice(Math.min(ia, ib), Math.max(ia, ib) + 1) : all), [all, cfg.view, ia, ib])
  const opts = React.useMemo(() => paramOptions(project, list), [project, list])
  const opt = opts.find((o) => o.id === cfg.param) ?? opts[0]
  const zmax = Math.ceil(Math.max(5, ...all.map(depthMax)))

  React.useEffect(() => {
    if (!play) return
    const t = setInterval(() => { const next = cfg.sz + 0.25 > zmax ? 0 : cfg.sz + 0.25; useUI.getState().set({ iso: { ...{ ...ISO_INIT, ...useUI.getState().iso }, sz: next } }) }, 350)
    return () => clearInterval(t)
  }, [play, cfg.sz, zmax])

  if (!all.length) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<Box />} title="Aucun sondage" description="Chargez des sondages avec des mesures pour interpoler un paramètre entre les sondages." /></div>
  const lay = project.layers.filter((l) => all.some((s) => s.strata.some((t) => t.layerId === l.id)))
  // listes de l'interface : une entrée par nom affiché (en mode Formation, tous les faciès d'une formation ensemble)
  const grp = new Map<string, { nom: string; color: string; ids: string[] }>()
  for (const l of lay) { const k = l.name.trim().toLowerCase(), g = grp.get(k); if (g) g.ids.push(l.id); else grp.set(k, { nom: l.name, color: l.color, ids: [l.id] }) }
  const groupes = [...grp.values()]
  const motF = useUI.getState().nomCouche !== 'litho' && projetBrut.layers.some((l) => l.form?.trim()) ? 'formation' : 'faciès' // libellés selon « Noms affichés »
  const filtreFac = cfg.layer ? groupes.find((g) => g.ids.join(',') === cfg.layer || g.ids.includes(cfg.layer)) : undefined
  const view = cfg.view
  const sliceOn = cfg.slice || (cfg.view === '3d' && (cfg.v3 === 'slab' || cfg.v3 === 'cont'))
  React.useEffect(() => { if (!sliceOn) setPlay(false) }, [sliceOn]) // la lecture s'arrête quand on désactive la tranche
  const fitH = fit && box && box.h > 200 ? box.h : undefined, fitW = fit && box && box.w > 300 ? box.w : undefined
  const real = view === '3d' && cfg.v3 === 'vol' && cfg.vreal, vol2d = view === '3d' && cfg.v3 === 'vol' && !cfg.vreal
  const exp = (f: 'svg' | 'png') => {
    if (vol2d) { exportSvg(vol3.current?.svg() ?? null, 'volume_3d', f, project); return }
    if (view === '3d') { // image WebGL + échelle de couleurs dessous (la légende affichée par-dessus la vue n'est pas dans le canvas)
      const u = scene.current?.png(), cv = vue3d.current?.querySelector('canvas'); if (!u || !cv) return
      exportImage(u, cv.clientWidth, cv.clientHeight, real ? 'bloc_3d' : '3d', project, { titre: `Iso-valeurs en 3D · ${project.name}`, legendes: [vue3d.current?.querySelector('[data-echelle]') ?? null] }); return
    }
    exportSvg(svgRef.current, view === 'piezo' ? 'isopiezes' : view === 'plan' ? 'iso_plan' : 'iso_coupe', f, project)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2">
        <Tabs value={view} onValueChange={(v) => set({ view: v as IsoCfg['view'] })}><TabsList><TabsTrigger value="coupe">Coupe</TabsTrigger><TabsTrigger value="plan">Plan</TabsTrigger><TabsTrigger value="3d">3D</TabsTrigger><TabsTrigger value="piezo">Isopièzes</TabsTrigger></TabsList></Tabs>
        {(view === 'coupe' || view === '3d') && (() => {
          // axe vertical : profondeur sous la tête ou cote NGF (têtes renseignées) ; le champ interpolé continu reste en m/TN
          const champ = view === 'coupe' && !!opt && cfg.rep === 'champ'
          return <ToggleGroup type="single" value={cfg.ngf && !champ ? 'ngf' : 'depth'} onValueChange={(v) => v && set({ ngf: v === 'ngf' })} disabled={champ} aria-label="Axe vertical" title={champ ? 'Le champ interpolé continu est tracé en m/TN : passez en « Coupe stratigraphique corrélée » pour les cotes NGF' : 'Profondeur sous la tête (m/TN) ou cote NGF (sondages dont la tête est renseignée)'}>
            <ToggleGroupItem value="depth">m/TN</ToggleGroupItem>
            <ToggleGroupItem value="ngf">NGF</ToggleGroupItem>
          </ToggleGroup>
        })()}
        <OuvrageSelect project={project} />
        <TypeSelect types={types} total={tousVisibles.length} typ={typ} onChange={(t) => set({ typ: t, pa: '', pb: '' })} />
        {view !== 'plan' && view !== 'piezo' && <ProfilBouton />}
        <div className="w-72"><Sel v={opt?.id ?? '__all'} on={(v) => v !== '__all' && set({ param: v })} opts={opts.length ? opts.map((o) => [o.id, `${o.label}${o.unit ? ` (${o.unit})` : ''} · ${o.n}`]) : [['', 'Aucun paramètre (≥ 3 valeurs)']]} /></div>
        {view === '3d' && <div className="flex gap-1">{(['iso', 'front', 'side', 'top'] as const).map((k) => <Button key={k} size="xs" variant="outline" onClick={() => (vol2d ? vol3.current : scene.current)?.view(k)}>{{ iso: 'Iso', front: 'Face', side: 'Côté', top: 'Dessus' }[k]}</Button>)}</div>}
        <div className="ml-auto flex gap-1.5">
          {view !== '3d' && <Button size="sm" variant="ghost" aria-pressed={fit} onClick={() => setFit((v) => !v)} title={fit ? 'Afficher à la taille réelle (défilement)' : 'Ajuster à la fenêtre'}>{fit ? <Minimize2 /> : <Maximize2 />}{fit ? 'Taille réelle' : 'Ajuster à la fenêtre'}</Button>}
          {(view !== '3d' || vol2d) && <Button size="sm" variant="outline" onClick={() => exp('svg')}><Download /> SVG</Button>}
          <Button size="sm" variant="outline" onClick={() => exp('png')}><Download /> PNG</Button>
          {real && <Button size="sm" variant="outline" title="Modèle 3D à l'échelle réelle, à ouvrir dans Blender" onClick={() => { void scene.current?.glb?.().then((b) => { if (b) download(b, `${slug(project.name)}_3d_${stamp()}.glb`, 'model/gltf-binary') }) }}><Box /> glTF</Button>}
          <Button size="sm" variant="ghost" onClick={() => setHide((h) => !h)}>{hide ? <PanelRightOpen /> : <PanelRightClose />}{hide ? 'Afficher' : 'Masquer'} le panneau</Button>
        </div>
      </div>
      <div className={cn('relative grid min-h-0 flex-1', hide ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_340px]')}>
        {view !== 'plan' && view !== 'piezo' && <ProfilEncart project={project} list={visibles} className="absolute bottom-3 left-3" />}
        <div ref={area} className="min-h-0 overflow-auto bg-muted/30 p-3 scroll-thin" id="print-area">
          {fit && !box && view !== '3d' ? <div className="p-10 text-center text-sm text-muted-foreground" role="status">Mise en page…</div>
            : view === 'piezo' ? <FitSvg fit={fit} className={cn('rounded-xl border bg-card p-2', fit ? 'flex h-[calc(100%-1.75rem)] min-h-[320px] overflow-auto scroll-thin' : 'inline-block min-w-full')}><PiezoView ref={svgRef} project={project} list={list} fitW={fitW} fitH={fitH} mode={cfg.pz} fill={cfg.pzfill} /></FitSvg>
          : !opt && view === 'coupe' ? <>
              <p className="mb-2 rounded-lg border border-dashed bg-card px-3 py-2 text-xs text-muted-foreground" role="status">Aucun paramètre n’a au moins 3 mesures sur ces sondages : coupe stratigraphique seule, sans champ de valeurs.</p>
              <FitSvg fit={fit} className={cn('rounded-xl border bg-card p-2', fit ? 'flex h-[calc(100%-4.5rem)] min-h-[320px] overflow-auto scroll-thin' : 'inline-block min-w-full')}><StratiView ref={svgRef} project={project} list={list} opt={SANS_PARAM} cfg={cfg} fitW={fitW} fitH={fitH} /></FitSvg>
            </>
          : !opt ? <EmptyState icon={<Box />} title="Pas assez de valeurs" description="Il faut au moins 3 mesures du même paramètre pour interpoler. L’onglet Coupe montre quand même la coupe stratigraphique." />
            : view === 'coupe' ? <FitSvg fit={fit} className={cn('rounded-xl border bg-card p-2', fit ? 'flex h-[calc(100%-1.75rem)] min-h-[320px] overflow-auto scroll-thin' : 'inline-block min-w-full')}>{cfg.rep === 'strati' ? <StratiView ref={svgRef} project={project} list={list} opt={opt} cfg={cfg} fitW={fitW} fitH={fitH} /> : <CoupeView ref={svgRef} project={project} list={list} opt={opt} cfg={cfg} fitW={fitW} fitH={fitH} />}</FitSvg>
            : view === 'plan' ? <FitSvg fit={fit} className={cn('rounded-xl border bg-card p-2', fit ? 'flex h-[calc(100%-1.75rem)] min-h-[320px] overflow-auto scroll-thin' : 'inline-block min-w-full')}><PlanView ref={svgRef} project={project} list={list} opt={opt} cfg={cfg} fitW={fitW} fitH={fitH} /></FitSvg>
            : real ? <div ref={vue3d} className="contents"><React.Suspense fallback={<div className="p-10 text-center text-sm text-muted-foreground">Chargement de la 3D…</div>}><VolumeReal project={project} list={list} opt={opt} cfg={cfg} api={scene} /></React.Suspense></div>
            : vol2d ? <Vol3DSvg project={project} list={list} opt={opt} cfg={cfg} api={vol3} />
            : <div ref={vue3d} className="contents"><React.Suspense fallback={<div className="p-10 text-center text-sm text-muted-foreground">Chargement de la 3D…</div>}><Scene3D project={project} list={list} opt={opt} cfg={cfg} api={scene} /></React.Suspense></div>}
          <p className="mt-2 text-xs text-muted-foreground">Interpolation indicative entre les sondages : à contrôler avec la coupe géologique.</p>
        </div>
        {!hide && (
          <aside className="min-h-0 space-y-2 overflow-y-auto border-l bg-card/30 p-3 scroll-thin">
            {(() => { const allOpen = ['data', 'champ', 'tranche', 'vue', ...(view === '3d' ? ['c3'] : []), ...(view === 'plan' ? ['plan'] : [])].every((k) => cfg.open[k]); return (
              <div className="flex items-center gap-1 px-1 pb-1"><span className="mr-auto text-xs font-semibold uppercase tracking-wide text-muted-foreground">Réglages</span>
                <Button size="xs" variant="ghost" className="text-muted-foreground" title={allOpen ? 'Replier toutes les sections' : 'Déplier toutes les sections'} onClick={() => { set({ open: allOpen ? {} : { data: true, champ: true, tranche: true, plan: true, c3: true, vue: true } }); const ids = ['iso-data', 'iso-champ', 'iso-3d', 'iso-3d-reel'], av = useUI.getState().avance ?? []; useUI.getState().set({ avance: allOpen ? av.filter((x) => !ids.includes(x)) : [...new Set([...av, ...ids])] }) }}>{allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}{allOpen ? 'Tout replier' : 'Tout déplier'}</Button>
                <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => useUI.getState().set({ iso: { ...ISO_INIT, view: cfg.view } })}><RotateCcw /> Réinitialiser</Button></div>) })()}

            <Sec id="data" title="Données" cfg={cfg} set={set}>
              <Row label={motF === 'formation' ? 'Formation : limite les valeurs à une formation' : 'Faciès : limite les valeurs à un faciès'}><Sel v={filtreFac ? filtreFac.ids.join(',') : '__all'} on={(v) => set({ layer: v === '__all' ? '' : v })} opts={[['', motF === 'formation' ? 'Toutes les formations' : 'Tous les faciès'], ...groupes.map((g) => [g.ids.join(','), g.nom] as [string, string])]} /></Row>
              {view === 'coupe' && <>
                <Row label="Profil de"><Sel v={all[ia].id} on={(v) => set({ pa: v })} opts={all.map((s) => [s.id, s.name])} /></Row>
                <Row label="à"><Sel v={all[ib].id} on={(v) => set({ pb: v })} opts={all.map((s) => [s.id, s.name])} /></Row>
                {profilOn && <p className="text-[11px] leading-snug text-muted-foreground">Sondages rangés selon le profil tracé sur le plan (page Coupe, « Profil sur le plan »).</p>}
                <Sw label="Distances réelles (sinon équidistants)" v={cfg.real} on={(b) => set({ real: b })} />
                <Row label="Représentation"><Sel v={cfg.rep} on={(v) => set({ rep: v as IsoCfg['rep'] })} opts={[['strati', 'Coupe stratigraphique corrélée'], ['champ', 'Champ interpolé continu']]} /></Row>
                {cfg.rep === 'strati' && <>
                  <Sw label="Cotes NGF (têtes renseignées)" v={cfg.ngf} on={(b) => set({ ngf: b })} />
                  <Avance id="iso-data"><Row label="Faciès non corrélés entre deux sondages"><Sel v={cfg.wm} on={(v) => set({ wm: v as IsoCfg['wm'] })} opts={[['hatch', 'Hachurées'], ['wedge', 'Biseaux (mi-distance)'], ['off', 'Masquées']]} /></Row></Avance>
                </>}
              </>}
            </Sec>

            <Sec id="champ" title="Champ de valeurs" cfg={cfg} set={set}>
              <Row label="Palette de couleurs">
                <div className="grid gap-1">
                  {Object.entries(PALETTES).map(([k, q]) => (
                    <button key={k} onClick={() => set({ pal: k })} className={cn('flex items-center gap-2 rounded-md border px-2 py-1 text-left text-xs hover:bg-accent', cfg.pal === k && 'border-primary ring-1 ring-primary/30')}>
                      <span className="h-3 w-24 shrink-0 rounded-sm" style={{ background: `linear-gradient(90deg,${(cfg.palRev ? [...q.stops].reverse() : q.stops).join(',')})` }} />{q.l}
                    </button>
                  ))}
                  <label className="mt-1 flex items-center justify-between text-xs">Inverser (fortes valeurs à gauche)<Switch checked={cfg.palRev} onCheckedChange={(v) => set({ palRev: v })} /></label>
                </div>
              </Row>
              {view !== 'plan' && <Row label="Mode de rendu"><Sel v={cfg.fmode} on={(v) => set({ fmode: v as IsoCfg['fmode'] })} opts={[['smooth', 'Dégradé'], ['bands', 'Bandes'], ...(view === 'coupe' ? [['layer', 'Par couche (moyenne)'] as [string, string]] : [])]} /></Row>}
              {view === 'plan' && <Row label="Rendu des contours"><Sel v={cfg.cmode} on={(v) => set({ cmode: v as IsoCfg['cmode'] })} opts={[['bands', 'Bandes'], ['smooth', 'Surface continue'], ['lines', 'Lignes seules']]} /></Row>}
              {(cfg.fmode === 'bands' || view === 'plan' || view === 'coupe') && <Row label="Niveaux (classes et isolignes)" val={cfg.nlev}><Slider min={3} max={40} step={1} value={[cfg.nlev]} onValueChange={(v) => set({ nlev: v[0] })} /></Row>}
              {view === 'coupe' && <Sw label="Points de mesure" v={cfg.pts} on={(b) => set({ pts: b })} />}
              {view === 'coupe' && <Sw label="Étiquettes des valeurs" v={!!cfg.ptVal} on={(b) => set({ ptVal: b, ...(b && !cfg.pts ? { pts: true } : {}) })} />}
              {view === 'coupe' && cfg.rep === 'champ' && <>
                <Sw label="Isolignes" v={cfg.lines} on={(b) => set({ lines: b })} />
                <Sw label="Courbes des valeurs" v={cfg.curves} on={(b) => set({ curves: b })} />
              </>}
              <Avance id="iso-champ">
              <Row label="Opacité" val={`${Math.round(cfg.fop * 100)} %`}><Slider min={0.1} max={1} step={0.05} value={[cfg.fop]} onValueChange={(v) => set({ fop: v[0] })} /></Row>
              {view !== 'plan' && <>
                <Row label="Interpolation entre sondages"><Sel v={cfg.fint} on={(v) => set({ fint: v as IsoCfg['fint'] })} opts={[['lin', 'Linéaire (2 voisins)'], ['idw', 'Pondérée 1/d² (tous)']]} /></Row>
                {cfg.rep === 'strati' && cfg.fmode !== 'layer' && <Row label="Lissage vertical (atténue les pics entre mesures ; 0 = linéaire)" val={(cfg.liss ?? 0) ? `${fmtNum(cfg.liss ?? 0, 2)} m` : 'non'}><Slider min={0} max={2} step={0.25} value={[cfg.liss ?? 0]} onValueChange={(v) => set({ liss: v[0] })} /></Row>}
                <Row label="Portée verticale : distance au-delà de laquelle une mesure n'est plus extrapolée" val={`${cfg.fdist} m`}><Slider min={0.25} max={6} step={0.25} value={[cfg.fdist]} onValueChange={(v) => set({ fdist: v[0] })} /></Row>
              </>}
              {view === 'coupe' && cfg.rep === 'champ' && <>
                <Row label="Portée horizontale" val={`× ${cfg.rxf}`}><Slider min={0.25} max={3} step={0.25} value={[cfg.rxf]} onValueChange={(v) => set({ rxf: v[0] })} /></Row>
              </>}
              </Avance>
            </Sec>

            <Sec id="tranche" title="Tranche de profondeur" cfg={cfg} set={set} hint="Ne retient que les mesures situées à une profondeur donnée (z ± h). En 3D : plan de coupe horizontal.">
              <Sw label="Activer la tranche" v={cfg.slice || (view === '3d' && (cfg.v3 === 'slab' || cfg.v3 === 'cont'))} on={(b) => { set({ slice: b }); if (!b) setPlay(false) }} />
              <Row label="Profondeur" val={`${fmtNum(cfg.sz, 2)} m`}>
                <div className="flex items-center gap-2"><Button size="icon-sm" variant="outline" aria-label={play ? 'Pause' : 'Balayer'} onClick={() => { setPlay((p) => !p); if (!cfg.slice) set({ slice: true }) }}>{play ? <Pause /> : <Play />}</Button><Slider min={0} max={zmax} step={0.1} value={[cfg.sz]} onValueChange={(v) => set({ sz: v[0], slice: true })} /><NumInput className="h-8 w-20 border-input" value={cfg.sz} decimals={2} onCommit={(v) => set({ sz: Math.max(0, v ?? 0), slice: true })} /></div>
              </Row>
              <Row label="Demi-épaisseur ±"><Sel v={String(cfg.sh)} on={(v) => set({ sh: +v })} opts={[0.25, 0.5, 1, 2, 3].map((h) => [String(h), `${h} m`] as [string, string])} /></Row>
            </Sec>

            {view === 'piezo' && <Sec id="piezo" title="Isopièzes" cfg={cfg} set={set} hint="Les isopièzes et le champ de flèches viennent d’une surface lisse passant par les niveaux de nappe mesurés. Les flèches montrent le sens de l’écoulement (vers les niveaux les plus bas) ; leur couleur et leur longueur donnent le gradient hydraulique.">
              <Row label="Affichage"><Sel v={cfg.pz} on={(v) => set({ pz: v as IsoCfg['pz'] })} opts={[['both', 'Isopièzes + flèches'], ['iso', 'Isopièzes seules'], ['arrows', 'Champ de flèches seul']]} /></Row>
              <Sw label="Fond coloré (niveau de nappe)" v={cfg.pzfill} on={(b) => set({ pzfill: b })} />
            </Sec>}

            {view === 'plan' && <Sec id="plan" title="Plan" cfg={cfg} set={set}>
              <Row label="Étiquettes"><Sel v={cfg.lab} on={(v) => set({ lab: v as IsoCfg['lab'] })} opts={[['none', 'Aucune'], ['name', 'Nom'], ['value', 'Valeur'], ['both', 'Nom + valeur']]} /></Row>
              <Sw label="Emprises des groupes" v={cfg.hulls} on={(b) => set({ hulls: b })} />
            </Sec>}

            {view === 'coupe' && <Sec id="vue" title="Vue" cfg={cfg} set={set}><Row label="Échelle verticale" val={`${cfg.pxm} px/m`}><Slider min={6} max={30} step={1} value={[cfg.pxm]} onValueChange={(v) => set({ pxm: v[0] })} /></Row></Sec>}

            {view === '3d' && <Sec id="c3" title="Rendu 3D" cfg={cfg} set={set}>
              <Row label="Représentation"><Sel v={cfg.v3} on={(v) => set({ v3: v as IsoCfg['v3'] })} opts={[['vol', 'Volume des faciès'], ['tubes', 'Tubes colorés par la valeur'], ['fence', 'Champ en rideaux'], ['slab', 'Plan de coupe horizontal'], ['cont', 'Contours continus (isolignes)'], ['curves', 'Courbes de valeurs']]} /></Row>
              <Row label="Exagération verticale" val={`× ${cfg.ve}`}><Slider min={1} max={10} step={0.5} value={[cfg.ve]} onValueChange={(v) => set({ ve: v[0] })} /></Row>
              {cfg.v3 === 'vol' && <>
                <Row label="Style du rendu"><Sel v={cfg.vreal ? 'real' : 'tech'} on={(v) => set({ vreal: v === 'real' })} opts={[['tech', 'Technique (SVG, exportable)'], ['real', 'Réaliste (WebGL : matières, ombres)']]} /></Row>
                {cfg.vreal && <>
                  <Avance id="iso-3d-reel" label="Découpe et sol">
                  <Row label="Découpe du bloc" val={(cfg.vcut ?? 100) >= 100 ? 'aucune' : `${cfg.vcut} %`}><Slider min={10} max={100} step={1} value={[cfg.vcut ?? 100]} onValueChange={(v) => set({ vcut: v[0] })} /></Row>
                  {cfg.vcol === 'layer' && <Sw label="Terrain en herbe (sinon sol de la 1er faciès)" v={cfg.vgrass} on={(b) => set({ vgrass: b })} />}
                  </Avance>
                  <p className="text-[11px] text-muted-foreground">Parois habillées du figuré géologique de chaque faciès (celui des coupes, sinon déduit de son nom) ; matière générique pour une couche sans figuré. Le champ du paramètre colore le bloc comme en 3D ; les couches décochées sont retirées. La découpe garde la partie ouest du bloc : la face coupée montre les couches et le champ. Export PNG, ou glTF pour Blender.</p>
                </>}
                {!cfg.vreal && <Sw label="Afficher les tubes des sondages" v={cfg.tubes} on={(b) => set({ tubes: b })} />}
                <Row label="Couleur du volume"><Sel v={cfg.vcol} on={(v) => set({ vcol: v as IsoCfg['vcol'] })} opts={[['layer', 'Couleur des faciès'], ['param', 'Champ volumique du paramètre']]} /></Row>
                {false && cfg.vcol === 'param' && <Row label="Interpolation du champ"><Sel v={cfg.vfield} on={(v) => set({ vfield: v as IsoCfg['vfield'] })} opts={[['cont', 'Continue (tout le massif)'], ['layer', 'Couche par faciès']]} /></Row>}
                {cfg.vcol === 'param' && <p className="text-[11px] text-muted-foreground">{true ? 'Valeur interpolée dans chaque faciès selon la position relative (toit → base) : 3 sondages les plus proches (1/d²), ou 4 en IDW ; mode « par faciès » = moyenne de la couche. Réglages dans « Champ de valeurs ».' : cfg.vfield === 'layer' ? 'Valeur interpolée couche par faciès (1/d²) ; au-delà de la portée verticale, la couche reste grisée.' : 'Profils des sondages interpolés horizontalement (1/d²) puis verticalement : champ continu dans tout le bloc.'}</p>}
                <div className="space-y-2 rounded-lg border border-[#2563eb]/25 bg-[#2563eb]/5 p-2">
                  <div className="text-xs font-medium text-[#1d4ed8]">Nappe</div>
                  <Sw label="Surface de la nappe" v={cfg.wSurf} on={(b) => set({ wSurf: b })} />

                </div>
                <Avance id="iso-3d"><Row label="Opacité des faciès" val={`${Math.round(cfg.vop * 100)} %`}><Slider min={0.1} max={1} step={0.05} value={[cfg.vop]} onValueChange={(v) => set({ vop: v[0] })} /></Row></Avance>
                <div className="space-y-1"><div className="text-xs text-muted-foreground">{motF === 'formation' ? 'Formations affichées' : 'Faciès affichés'}</div>{groupes.map((g) => { const vus = g.ids.filter((id) => !cfg.volHide.includes(id)).length; return <label key={g.ids[0]} className="flex items-center gap-2 text-sm"><Checkbox checked={vus === g.ids.length ? true : vus ? 'indeterminate' : false} onCheckedChange={(c) => set({ volHide: c ? cfg.volHide.filter((x) => !g.ids.includes(x)) : [...cfg.volHide.filter((x) => !g.ids.includes(x)), ...g.ids] })} /><i className="h-2.5 w-2.5 rounded-sm border" style={{ background: g.color }} />{g.nom}</label> })}</div>
              </>}
              {cfg.v3 === 'curves' && <Row label="Amplitude des courbes" val={`× ${cfg.cw}`}><Slider min={0.3} max={2.5} step={0.1} value={[cfg.cw]} onValueChange={(v) => set({ cw: v[0] })} /></Row>}
              <Sw label="Noms des sondages" v={cfg.names} on={(b) => set({ names: b })} />
              <Sw label="Altitudes NGF (têtes renseignées)" v={cfg.ngf} on={(b) => set({ ngf: b })} />
            </Sec>}
          </aside>
        )}
      </div>
    </div>
  )
}
