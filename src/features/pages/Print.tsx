import * as React from 'react'
import { typeSondageAuto } from '@/core/typeSondage'
import { ArrowDown, ArrowUp, GripVertical, Download, ImagePlus, Layers, Maximize2, Minus, PanelRightClose, PanelRightOpen, Plus, Printer, RotateCcw, Save, Settings2, Trash2, ChevronDown, ChevronsDownUp, ChevronsUpDown, MousePointerClick, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { EmptyState, NumInput } from '@/components/common'
import { confirm } from '@/components/confirm'
import { depOf, engine, useEngineFor } from '@/core/raw/api'
import { resolveCssVars } from '@/lib/coupe'
import { download, slug, stamp } from '@/lib/io'
import { actions, useProject } from '@/store/project'
import { CP_INIT, useUI, type CoupeCfg } from '@/store/ui'
import { cn } from '@/lib/utils'
import { usePrintInteract } from './PrintInteract'

const EC_LIBS = ['Essai écarté', 'Essai non exploitable', 'Essai inexploitable', 'Essai non représentatif']
import { FigPicker, NameCombo } from './PrintFigs'
import type { Sondage } from '@/core/types'

/* Les pages sont générées par le moteur de l'application d'origine (mise en page, pistes, figurés, en-tête…) : ce composant en pilote les réglages */
const A = () => engine.coupeApi
type Field = [string, string, string, ...unknown[]]
const C_STYLE = ['off', 'order', 'scale', 'orient', 'g', 'tk', 'lit', 'zmin', 'zmax'] as const

export function PrintPage() {
  const project = useProject((s) => s.project)
  const ui = useUI()
  const C: CoupeCfg = { ...CP_INIT, ...ui.cp }
  // un réglage manuel d'échelle, de profondeur ou de format annule l'ajustement par coupe
  const setC = (patch: Partial<CoupeCfg>) => ui.set({ cp: { ...C, ...('scale' in patch && !('fitAuto' in patch) ? { fitAuto: false } : {}), ...patch, ...(('scale' in patch || 'zmin' in patch || 'zmax' in patch || 'orient' in patch) && !('scales' in patch) ? { scales: undefined } : {}) } })
  const sds = project.sondages
  const logo = ui.printLogo
  const wrapRef = React.useRef<HTMLDivElement>(null)

  // sondage actif et sondages cochés
  const act = sds.find((s) => s.id === C.sd) ?? sds.find((s) => s.id === project.activeId) ?? sds[0]
  const pick: Record<string, boolean> = Object.fromEntries(Object.entries(C.pick).filter(([id, v]) => v && sds.some((s) => s.id === id)))
  if (act && !Object.keys(pick).length) pick[act.id] = true
  const cfg = { ...C, sd: act?.id ?? null, pick }

  // les réglages purement d'affichage (sections ouvertes, zoom, panneau, piste en cours de réglage) ne régénèrent pas les pages
  const { open: _o, zoom: _z, hide: _h, edit: _e, model: _m, ...buildCfg } = cfg
  void _o; void _z; void _h; void _e; void _m
  const buildKey = JSON.stringify(buildCfg)
  // pendant un geste continu (glisser p1/p2, une limite…), les pages ne sont régénérées qu'après 150 ms de pause
  const [projB, setProjB] = React.useState(project)
  React.useEffect(() => { if (projB === project) return; const t = setTimeout(() => setProjB(project), 150); return () => clearTimeout(t) }, [project, projB])
  const built = React.useMemo(() => {
    if (!act) return null
    try {
      useEngineFor(projB)
      A().setSeuils(ui.seuils); A().setLogo(logo)
      return A().coupeBuild(JSON.parse(buildKey), true) as { html: string; pages: number; n: number }
    } catch (err) { console.error(err); return null }
  }, [projB, buildKey, logo, ui.seuils]) // eslint-disable-line react-hooks/exhaustive-deps
  // le HTML des pages n'est réinjecté que s'il change (sinon React compare un nouvel objet à chaque rendu)
  const union = React.useMemo(() => { try { useEngineFor(projB); return A().coupeUnion(JSON.parse(buildKey)) as { id: string; grp: string; kind: string; title: string; unit?: string; col?: string; series: unknown[] }[] } catch { return [] } }, [projB, buildKey])
  // nombre de pistes par sondage (liste des coupes) : calculé une fois par état du projet, sans recopier le projet
  const offEKey = JSON.stringify(C.offE)
  const nTracks = React.useMemo(() => { const o: Record<string, number> = {}; useEngineFor(projB); sds.forEach((s) => { try { o[s.id] = (A().coupeTracks(s, false, JSON.parse(offEKey)) as unknown[]).length } catch { /* ignoré */ } }); return o }, [projB, offEKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const pagesHtml = React.useMemo(() => ({ __html: built?.html || '' }), [built])

  const inter = usePrintInteract((id) => { setC({ edit: id, hide: false, open: { ...C.open, trk: true } }); setTimeout(() => document.getElementById('cp-track-edit')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60) },
    (ck, tid, w) => { if (ck === 'trk') { if (tid) setC({ tk: { ...C.tk, [tid]: { ...(C.tk[tid] ?? {}), w } } }) } else setC({ g: { ...C.g, [ck]: w } }); toast.success(`Largeur de colonne : ${w} mm`) })
  const [fitting, setFitting] = React.useState(false)
  const fitRef = React.useRef<(silent?: boolean) => Promise<void>>()
  // une page par coupe : l'échelle de chaque coupe est recalculée dès que le contenu ou la mise en page change (sauf échelle saisie à la main)
  const fitOn = C.fitAuto !== false
  const fitKey = JSON.stringify({ ...buildCfg, scale: 0, scales: 0, fitAuto: 0 })
  React.useEffect(() => { if (!fitOn || !act) return; const t = setTimeout(() => void fitRef.current?.(true), 350); return () => clearTimeout(t) }, [fitOn, fitKey, projB]) // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = React.useState('') // avant tout retour anticipé (règle des hooks)
  if (!sds.length || !act) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<Layers />} title="Aucune coupe à imprimer" description="Créez des sondages avec des strates, ou chargez la démonstration." /></div>

  const oi = (id: string) => { const i = C.order.indexOf(id); return i < 0 ? 999 : i }
  const tracks = [...union].sort((a, b) => oi(a.id) - oi(b.id))
  const nPick = Object.keys(pick).length

  const toggle = (k: 'off' | 'offE', id: string) => setC({ [k]: { ...C[k], [id]: !C[k][id] } } as Partial<CoupeCfg>)
  const setG = (k: string, v: unknown) => setC({ g: { ...C.g, [k]: v } })
  const setTk = (id: string, k: string, v: unknown) => setC({ tk: { ...C.tk, [id]: { ...(C.tk[id] ?? {}), [k]: v } } })
  const move = (id: string, d: number) => { const ids = tracks.map((t) => t.id); const i = ids.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; setC({ order: ids }) }
  const fit = async (silent = false) => {
    if (fitting) return
    setFitting(true)
    const tick = () => new Promise<void>((r) => setTimeout(r, 0))
    await tick()
    // le nombre de pages décroît quand l'échelle augmente : recherche dichotomique (5 constructions au lieu de 21)
    const sc = [...Array.from({ length: 20 }, (_, i) => i + 5), ...Array.from({ length: 16 }, (_, i) => 25 + i * 5), ...Array.from({ length: 10 }, (_, i) => 110 + i * 10), 225, 250, 300, 350, 400, 500, 600, 750, 1000, 1500, 2000] // 1/5 … 1/2000, pas de plus en plus large
    const base = JSON.parse(JSON.stringify(cfg))
    const scales: Record<string, number> = {}
    let fail = 0
    useEngineFor(project)
    for (const id of Object.keys(pick)) {
      // le nombre de pages décroît quand l'échelle augmente : recherche dichotomique de la plus grande échelle (1/x le plus petit) qui tient
      const fits = (s: number) => { try { return A().coupeBuild({ ...base, pick: { [id]: true }, scales: undefined, scale: s }, false).pages <= 1 } catch { return false } }
      let lo = 0, hi = sc.length - 1, best = -1
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (fits(sc[mid])) { best = mid; hi = mid - 1 } else lo = mid + 1 }
      if (best < 0) fail++; else scales[id] = sc[best]
      await tick()
    }
    setFitting(false)
    if (!Object.keys(scales).length) { if (!silent) toast.error('Impossible de tenir sur une page'); return }
    ui.set({ cp: { ...C, scales, scale: Math.max(...Object.values(scales)) } })
    const v = [...new Set(Object.values(scales))].sort((a, b) => a - b)
    if (!silent || fail) toast[fail ? 'warning' : 'success'](silent ? `${fail} coupe(s) ne tiennent pas sur une page.` : `Une page par coupe : échelle 1/${v.join(', 1/')} selon la profondeur`, { description: !silent && fail ? `${fail} coupe(s) ne tiennent pas sur une page.` : undefined })
  }
  fitRef.current = fit
  const exportSvg = () => {
    const nodes = Array.from(document.querySelectorAll('#print-area .cpage svg')) as SVGSVGElement[]
    if (!nodes.length) return
    const w = +(nodes[0].getAttribute('data-w') ?? 297), h = +(nodes[0].getAttribute('data-h') ?? 210)
    const out = nodes.map((n, i) => { const c = n.cloneNode(true) as SVGSVGElement; c.querySelectorAll('.cpdrag').forEach((q) => q.remove()); c.setAttribute('x', '0'); c.setAttribute('y', String(i * (h + 5))); c.setAttribute('width', String(w)); c.setAttribute('height', String(h)); return new XMLSerializer().serializeToString(c) })
    download(resolveCssVars(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${nodes.length * (h + 5)}" width="${w}mm" height="${nodes.length * (h + 5)}mm">${out.join('')}</svg>`), `${slug(project.name)}_coupes_${stamp()}.svg`, 'image/svg+xml'); toast.success('Coupes exportées (.svg)')
  }
  // sections ouvertes par défaut (1, 2 et 4) : l'état effectif tient compte de ces défauts
  const SEC = ['print', 'scale', 'head', 'trk', 'lith', 'look', 'ents', 'models'], SEC_DEF: Record<string, boolean> = { print: true, scale: true, trk: true }
  const isOpen = (k: string) => C.open[k] ?? !!SEC_DEF[k]
  const allOpen = SEC.every(isOpen)
  const setAll = (v: boolean) => setC({ open: Object.fromEntries(SEC.map((k) => [k, v])) })
  const zoomPage = () => { const el = wrapRef.current; if (!el) return; const r = cfg.orient === 'l' ? 210 / 297 : 297 / 210; const z = Math.max(0.3, Math.min(1.6, (el.clientHeight - 24) / ((el.clientWidth - 24) * r))); setC({ zoom: +z.toFixed(2) }) }

  const section = (key: string, title: string, body: React.ReactNode, dflt = false) => (
    <Collapsible key={key} open={C.open[key] ?? (dflt || !!SEC_DEF[key])} onOpenChange={(o) => setC({ open: { ...C.open, [key]: o } })} className="rounded-xl border bg-card">
      <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold [&[data-state=open]>svg]:rotate-180">{title}<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform" /></CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t px-4 py-3">{body}</CollapsibleContent>
    </Collapsible>
  )

  /* --- champ générique (reprend les définitions CP_GF_* et CP_TF du moteur) --- */
  const fld = (scope: 'g' | 'tk', id: string, f: Field, cur: Record<string, unknown>, def: Record<string, unknown> | null) => {
    const [k, l, t, a, b, c] = f as [string, string, string, unknown, unknown, unknown]
    const v = cur[k], dv = def ? def[k] : undefined, val = v === undefined ? dv : v
    const set = (x: unknown) => (scope === 'g' ? setG(k, x) : setTk(id, k, x))
    if (t === 'range') { const x = val === undefined ? 1 : (val as number); return <label key={k} className="grid gap-1 text-xs text-muted-foreground"><span className="flex justify-between"><span>{l}</span><b className="num text-foreground">{String(x).replace('.', ',')}</b></span><Slider min={a as number} max={b as number} step={c as number} value={[x]} onValueChange={(q) => set(q[0])} /></label> }
    if (t === 'num' || t === 'numo') return <label key={k} className="grid gap-1 text-xs text-muted-foreground">{l}<NumInput className="h-8 border-input text-left" value={val === undefined || val === null ? null : (val as number)} decimals={3} placeholder="auto" min={t === 'num' ? (a as number | undefined) : undefined} max={t === 'num' ? (b as number | undefined) : undefined} onCommit={(x) => set(x)} /></label>
    if (t === 'color') return <label key={k} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">{l}<input type="color" className="h-7 w-10 cursor-pointer rounded border bg-transparent p-0.5" value={(val as string) || (a as string) || '#888888'} onChange={(e) => set(e.target.value)} /></label>
    if (t === 'text') return <label key={k} className="grid gap-1 text-xs text-muted-foreground">{l}<Input className="h-8" value={(val as string) ?? ''} onChange={(e) => set(e.target.value)} /></label>
    if (t === 'ck' || t === 'ck1') return <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={val === undefined ? t === 'ck1' : !!val} onCheckedChange={(c) => set(!!c)} />{l}</label>
    if (t === 'sel') return <label key={k} className="grid gap-1 text-xs text-muted-foreground">{l}<Select value={String(val)} onValueChange={(x) => set(x)}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent>{(a as [string, string][]).map((o) => <SelectItem key={o[0]} value={o[0]}>{o[1]}</SelectItem>)}</SelectContent></Select></label>
    return null
  }
  const group = (groups: [string, Field[]][]) => groups.map(([name, fs]) => <div key={name} className="space-y-2"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{name}</div>{fs.map((f) => fld('g', f[0], f, C.g, A().CP_DEF))}</div>)

  const m = act.meta ?? {}
  const metaIn = (f: string, label: string, extra?: React.ComponentProps<typeof Input>) => <label key={f} className="grid gap-1 text-xs text-muted-foreground">{label}<Input className="h-8" value={m[f] ?? ''} onChange={(e) => actions.setMeta(act.id, f, e.target.value)} {...extra} /></label>
  const editT = tracks.find((t) => t.id === C.edit)
  const lays = (() => { try { return A().coupeLayers(JSON.parse(JSON.stringify(cfg))) as { id: string; name: string; color: string }[] } catch { return [] } })()
  const es = depOf(project).essais.filter((e) => e.sd === act.id).sort((a, b) => a.z - b.z)
  const models = ui.printModels

  const grpTracks: Record<string, typeof tracks> = {}
  tracks.forEach((t) => { const g = A().CP_GRP[t.grp]; (grpTracks[g] ||= []).push(t) })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <style>{`@page { size: A4 ${cfg.orient === 'l' ? 'landscape' : 'portrait'}; margin: 0 }`}</style>
      <div className="flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2">
        <span className="mr-2 text-sm text-muted-foreground"><b className="font-semibold text-foreground">{nPick}</b> coupe(s) · <b className="font-semibold text-foreground">{built?.pages ?? 0}</b> page(s)</span>
        <Button size="sm" onClick={() => window.print()}><Printer /> PDF / Imprimer</Button>
        <Button size="sm" variant="outline" onClick={exportSvg}><Download /> SVG</Button>
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="Zoom arrière" onClick={() => setC({ zoom: Math.max(0.3, +((C.zoom || 1) - 0.1).toFixed(2)) })}><Minus /></Button>
          <span className="num w-12 text-center text-xs">{Math.round((C.zoom || 1) * 100)} %</span>
          <Button variant="ghost" size="icon-sm" aria-label="Zoom avant" onClick={() => setC({ zoom: Math.min(2, +((C.zoom || 1) + 0.1).toFixed(2)) })}><Plus /></Button>
          <Button variant="ghost" size="xs" onClick={() => setC({ zoom: 1 })}>Largeur</Button>
          <Button variant="ghost" size="xs" onClick={zoomPage}>Page entière</Button>
        </div>
        <Button size="sm" variant="outline" onClick={() => void fit()} disabled={fitting} title="Adapte l'échelle de profondeur pour que chaque coupe cochée tienne sur une page"><Maximize2 /> {fitting ? 'Calcul…' : 'Ajuster sur une page'}</Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setC({ hide: !C.hide })}>{C.hide ? <PanelRightOpen /> : <PanelRightClose />}{C.hide ? 'Afficher' : 'Masquer'} le panneau</Button>
      </div>
      <div className={cn('grid min-h-0 flex-1', C.hide ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_380px]')}>
        <div ref={wrapRef} className="min-h-0 overflow-auto bg-muted/30 p-3 scroll-thin">
          {built?.html && <p className="mx-auto mb-2 flex max-w-3xl items-center justify-center gap-1.5 rounded-md bg-card/80 px-3 py-1.5 text-center text-xs text-muted-foreground"><MousePointerClick className="h-3.5 w-3.5 shrink-0" />Aperçu interactif : glissez une limite de couche, la nappe ou le bord d’un en-tête de colonne (largeur) ; cliquez une couche, la nappe, un point ou une étiquette d’essai, ou un en-tête de piste pour le modifier.</p>}
          <div id="print-area" className="cpages" style={{ ['--z' as string]: C.zoom || 1, touchAction: 'none' }} {...inter.handlers} dangerouslySetInnerHTML={pagesHtml} />
          {inter.dialog}
          {!built?.html && <EmptyState icon={<Layers />} title="Cochez au moins une coupe à afficher" />}
        </div>
        {!C.hide && (
          <aside className="min-h-0 space-y-2 overflow-y-auto border-l bg-card/30 p-3 scroll-thin">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Réglages de la coupe</span>
              <Button size="xs" variant="ghost" className="text-muted-foreground" title={allOpen ? 'Replier toutes les sections' : 'Déplier toutes les sections'} onClick={() => setAll(!allOpen)}>{allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}{allOpen ? 'Tout replier' : 'Tout déplier'}</Button>
            </div>

            {section('print', '1 · Coupes à imprimer', <>
              <div className="flex gap-1.5"><Button size="xs" variant="outline" onClick={() => setC({ pick: Object.fromEntries(sds.map((s) => [s.id, true])) })}>Tout cocher</Button><Button size="xs" variant="outline" onClick={() => setC({ pick: {} })}>Aucun</Button><Button size="xs" variant="outline" onClick={() => setC({ pick: Object.fromEntries(sds.map((s) => [s.id, !pick[s.id]])) })}>Inverser</Button></div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto scroll-thin">
                {sds.map((s, i) => <div key={s.id} draggable onDragStart={(e) => { e.dataTransfer.setData('text/sondage', s.id); e.dataTransfer.effectAllowed = 'move' }} onDragOver={(e) => { if (e.dataTransfer.types.includes('text/sondage')) e.preventDefault() }} onDrop={(e) => { const id = e.dataTransfer.getData('text/sondage'); if (id && id !== s.id) { e.preventDefault(); actions.moveSondage(id, s.id) } }} className={cn('group flex items-center gap-2 rounded-md px-1.5 py-1 text-sm', s.id === act.id && 'bg-primary/10')}><GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-muted-foreground/50" aria-hidden /><Checkbox checked={!!pick[s.id]} onCheckedChange={(c) => setC({ pick: { ...pick, [s.id]: !!c } })} /><button className="flex-1 text-left hover:underline" onClick={() => setC({ sd: s.id })} title="Régler cette coupe (en-tête, essais)">{s.name}</button><span className="text-xs text-muted-foreground">{C.scales?.[s.id] ? `1/${C.scales[s.id]} · ` : ''}{nTracks[s.id] ?? ''} pistes</span><span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100"><button type="button" className="rounded p-0.5 hover:bg-accent disabled:opacity-30" disabled={i === 0} aria-label={`Monter ${s.name}`} onClick={() => actions.moveSondage(s.id, -1)}><ArrowUp className="h-3.5 w-3.5" /></button><button type="button" className="rounded p-0.5 hover:bg-accent disabled:opacity-30" disabled={i === sds.length - 1} aria-label={`Descendre ${s.name}`} onClick={() => actions.moveSondage(s.id, 1)}><ArrowDown className="h-3.5 w-3.5" /></button></span></div>)}
              </div>
              <p className="text-xs text-muted-foreground">Coupes imprimées : <b>{nPick}</b> sur {sds.length} · {built?.pages ?? 0} page(s). Cliquer un nom pour régler son en-tête.</p>
              <Button variant="outline" className="w-full" onClick={() => window.print()}><Printer /> Imprimer / PDF ({nPick} coupe{nPick > 1 ? 's' : ''})</Button>
            </>, true)}

            {section('scale', '2 · Échelle et page', <div className="grid gap-3">
              <label className="flex items-center gap-2 text-sm"><Switch checked={fitOn} onCheckedChange={(v) => { setC({ fitAuto: v }); if (v) void fit(true) }} />Une page par coupe (échelle automatique)</label>
              <label className="grid gap-1 text-xs text-muted-foreground">Échelle verticale 1/<Input className="h-8" type="number" min={10} max={10000} list="cp-scales" value={C.scale} onChange={(e) => setC({ scale: +e.target.value || 100 })} /><datalist id="cp-scales">{[20, 25, 50, 75, 100, 150, 200, 250, 500, 1000].map((v) => <option key={v} value={v} />)}</datalist></label>
              <label className="grid gap-1 text-xs text-muted-foreground">Profondeur de début (m, vide = 0)<NumInput className="h-8 border-input text-left" value={C.zmin} placeholder="0" onCommit={(v) => setC({ zmin: v })} /></label>
              <label className="grid gap-1 text-xs text-muted-foreground">Profondeur de fin (m, vide = auto)<NumInput className="h-8 border-input text-left" value={C.zmax} placeholder="auto" onCommit={(v) => setC({ zmax: v })} /></label>
              <label className="grid gap-1 text-xs text-muted-foreground">Format<Select value={C.orient} onValueChange={(v) => setC({ orient: v as 'l' | 'p' })}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="l">A4 paysage</SelectItem><SelectItem value="p">A4 portrait</SelectItem></SelectContent></Select></label>
              <label className="grid gap-1 text-xs text-muted-foreground">Marges (mm)<NumInput className="h-8 border-input text-left" value={(C.g.margin as number | undefined) ?? A().CP_DEF.margin} decimals={0} min={4} max={20} onCommit={(v) => setG('margin', v ?? 8)} /></label>
              <label className="grid gap-1 text-xs text-muted-foreground">Pas des graduations (m, 0 = auto)<NumInput className="h-8 border-input text-left" value={(C.g.step as number | undefined) ?? A().CP_DEF.step} decimals={2} min={0} onCommit={(v) => setG('step', v ?? 0)} /></label>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={C.all} onCheckedChange={(c) => setC({ all: !!c })} />inclure les essais non retenus</label>
              <label className="grid gap-1 text-xs text-muted-foreground">Essais écartés (libellé écrit à leur profondeur)
                <Select value={C.ecart || '__non'} onValueChange={(v) => setC({ ecart: v === '__non' ? '' : v })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__non">Ne pas les afficher</SelectItem>
                    {EC_LIBS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                    <SelectItem value="__autre">Autre libellé…</SelectItem>
                  </SelectContent>
                </Select>
                {C.ecart === '__autre' && <Input className="h-8 text-foreground" value={C.ecartTxt ?? ''} placeholder="ex. Essai non exploitable (fuite de la sonde)" onChange={(e) => setC({ ecartTxt: e.target.value })} />}
              </label>
              <Button size="xs" variant="outline" className="w-fit" onClick={() => setC({ zmin: null, zmax: null })}>Profondeur auto</Button>
            </div>, true)}

            {section('head', `3 · En-tête (${act.name})`, <div className="grid gap-3">
              {metaIn('type', 'Type de sondage (titre de l’en-tête)', { placeholder: typeSondageAuto(act), title: 'Vide = déduit du symbole sur le plan, du nom, de l’outil ou des essais' })}
              {metaIn('machine', 'Machine')}
              <div className="grid gap-1.5"><span className="text-xs text-muted-foreground">Outil de forage</span>
                <div className="grid grid-cols-3 gap-1.5">{Object.entries(A().FTOOLS as Record<string, { l: string; d: string }>).map(([k, t]) => { const on = act.outil?.k === k; return <button key={k} type="button" aria-pressed={on} title={t.l} onClick={() => useProject.getState().edit((d) => { const s = d.sondages.find((x) => x.id === act.id); if (!s) return; if (on) delete s.outil; else s.outil = { k, d: s.outil?.d ?? '' } })} className={cn('flex flex-col items-center gap-1 rounded-lg border px-1 py-1.5 text-[11px] leading-tight transition', on ? 'border-primary bg-primary/10' : 'hover:bg-accent')}><svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: t.d }} /><span className="text-center">{t.l}</span></button> })}</div>
                <Input className="h-8" placeholder="ou saisir un autre outil" aria-label="Outil de forage" value={m.outil ?? ''} onChange={(e) => actions.setMeta(act.id, 'outil', e.target.value)} /></div>
              {metaIn('diam', 'Diamètre de l’outil', { placeholder: '64 mm' })}
              {metaIn('debut', 'Date de début', { type: 'datetime-local', step: 1 })}
              {metaIn('fin', 'Date de fin', { type: 'datetime-local', step: 1 })}
              <HeadApply act={act} />
              <div className="flex items-center gap-2">{logo ? <img src={logo} alt="Logo" className="h-9 max-w-[110px] rounded border bg-white object-contain p-0.5" /> : <span className="text-xs text-muted-foreground">Aucun logo</span>}
                <label className="inline-flex"><input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => ui.set({ printLogo: String(fr.result) }); fr.readAsDataURL(f); e.target.value = '' }} /><span className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-medium hover:bg-accent"><ImagePlus className="h-3.5 w-3.5" /> Logo…</span></label>
                {logo && <Button size="xs" variant="ghost" onClick={() => ui.set({ printLogo: '' })}>Retirer</Button>}</div>
              <div className="space-y-2 border-t pt-3"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Éléments affichés</div>{(A().CP_GF_HEAD as Field[]).map((f) => fld('g', f[0], f, C.g, A().CP_DEF))}</div>
            </div>)}

            {section('trk', '4 · Pistes', <div className="space-y-2">
              <Input className="h-8" type="search" placeholder="Filtrer…" aria-label="Filtrer les pistes" value={q} onChange={(e) => setQ(e.target.value)} />
              {editT && (
                <div id="cp-track-edit" className="space-y-2 rounded-lg border border-primary/40 bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-sm font-semibold">Piste : {editT.title}<Button variant="ghost" size="icon-sm" aria-label="Fermer" onClick={() => setC({ edit: null })}><X /></Button></div>
                  {((A().CP_TF.common as Field[]).filter((f) => !((f[0] === 'col' || f[0] === 'op') && !editT.col && !editT.series.length) && !(['min', 'max', 'tick'].includes(f[0]) && ['text', 'obs', 'ann', 'interp'].includes(editT.kind)) && !(f[0] === 'hatch' && !editT.col))).map((f) => fld('tk', editT.id, f, C.tk[editT.id] ?? {}, { ...((A().CP_TDEF ?? {})[editT.kind] ?? {}), col: editT.col, title: editT.title, unit: editT.unit }))}
                  {((A().CP_TF[editT.kind] ?? []) as Field[]).map((f) => fld('tk', editT.id, f, C.tk[editT.id] ?? {}, (A().CP_TDEF ?? {})[editT.kind] ?? null))}
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="xs" variant="outline" onClick={() => { const { [editT.id]: _x, ...rest } = C.tk; void _x; setC({ tk: rest }) }}>Réinitialiser cette piste</Button>
                    {(() => {
                      // style seulement : titre, unité, couleur, échelles et décimales restent propres à chaque paramètre
                      const KEEP = ['title', 'unit', 'col', 'min', 'max', 'tick', 'dec']
                      const others = tracks.filter((t) => t.id !== editT.id && t.grp === editT.grp)
                      if (!others.length) return null
                      const src = C.tk[editT.id] ?? {}
                      const keysOf = (kind: string) => ['w', 'hatch', 'op', ...((A().CP_TF[kind] ?? []) as Field[]).map((f) => f[0] as string)].filter((k) => !KEEP.includes(k))
                      return <Button size="xs" variant="outline" title="Recopie le style (remplissage, opacité, lignes, badge, épaisseur, largeur, hachures) ; titre, unité, couleur et échelles ne changent pas" onClick={() => {
                        const tk = { ...C.tk }
                        others.forEach((t) => { const cur: Record<string, unknown> = { ...(tk[t.id] ?? {}) }; keysOf(t.kind).forEach((k) => { if (k === 'w' || keysOf(editT.kind).includes(k)) { if (src[k] === undefined) delete cur[k]; else cur[k] = src[k] } }); tk[t.id] = cur })
                        setC({ tk }); toast.success(`Style appliqué à ${others.length} piste(s) du groupe « ${A().CP_GRP[editT.grp]} »`)
                      }}>Appliquer à toutes les pistes du groupe</Button>
                    })()}
                  </div>
                </div>
              )}
              <div className="max-h-[420px] space-y-0.5 overflow-y-auto scroll-thin">
                <div className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Colonnes</div>
                {['ax', 'co', 'li', 'nm', 'ea', 'ec', 'tc'].map((k) => <label key={k} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={!C.off[k]} onCheckedChange={() => toggle('off', k)} />{(A().CP_LABEL as Record<string, string>)[k]}</label>)}
                {Object.entries(grpTracks).map(([g, ts]) => {
                  const shown = ts.filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()))
                  if (!shown.length) return null
                  return <div key={g}><div className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g}</div>
                    {shown.map((t) => <div key={t.id} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-accent"><label className="flex min-w-0 flex-1 items-center gap-2 text-sm"><Checkbox checked={!C.off[t.id]} onCheckedChange={() => toggle('off', t.id)} /><span className="truncate">{t.title}{t.unit && t.kind !== 'multi' && t.kind !== 'ann' ? ' ' + t.unit : ''}</span></label>
                      <Button variant="ghost" size="icon-sm" aria-label={`Personnaliser ${t.title}`} title="Personnaliser la piste" onClick={() => setC({ edit: C.edit === t.id ? null : t.id })}><Settings2 /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label="Monter" onClick={() => move(t.id, -1)}><ArrowUp /></Button><Button variant="ghost" size="icon-sm" aria-label="Descendre" onClick={() => move(t.id, 1)}><ArrowDown /></Button></div>)}
                  </div>
                })}
              </div>
            </div>, true)}

            {section('lith', '5 · Lithologie et figurés', <div className="space-y-3">
              {(A().CP_GF_LIT as Field[]).map((f) => fld('g', f[0], f, C.g, A().CP_DEF))}
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Couches ({lays.length})</div>
              {lays.map((l) => { const lc = C.lit[l.id] ?? {}; return (
                <div key={l.id} className="space-y-1.5 rounded-lg border p-2">
                  <div className="flex items-center gap-1.5"><input type="color" className="h-8 w-9 cursor-pointer rounded border bg-transparent p-0.5" value={lc.col || l.color || '#dddddd'} aria-label={`Couleur de ${l.name}`} onChange={(e) => setC({ lit: { ...C.lit, [l.id]: { ...lc, col: e.target.value } } })} /><NameCombo value={lc.name ?? l.name} color={lc.col || l.color || undefined} onType={(v) => setC({ lit: { ...C.lit, [l.id]: { ...lc, name: v } } })} onPick={(n, k) => setC({ lit: { ...C.lit, [l.id]: { ...lc, name: n, fig: k } } })} onBlurFig={(n) => { if (!lc.fig || lc.fig === 'none') { const k = A().cpAutoFig(n); if (k) setC({ lit: { ...C.lit, [l.id]: { ...lc, name: n, fig: k } } }) } }} /></div>
                  <FigPicker value={lc.fig || 'none'} color={lc.col || l.color || undefined} onChange={(v) => setC({ lit: { ...C.lit, [l.id]: { ...lc, fig: v, ...(v !== 'none' ? { name: (A().CP_FIGS as Record<string, { l: string }>)[v].l } : {}) } } })} />
                </div>) })}
              <div className="flex flex-wrap gap-1.5"><Button size="xs" variant="outline" onClick={() => { const lit = { ...C.lit }; lays.forEach((l) => { const f = A().cpAutoFig(l.name); if (f) lit[l.id] = { ...(lit[l.id] ?? {}), fig: f, name: (A().CP_FIGS as Record<string, { l: string }>)[f].l } }); setC({ lit }) }}>Figurés automatiques</Button><Button size="xs" variant="outline" onClick={() => { const lit = { ...C.lit }; Object.keys(lit).forEach((id) => { const L = project.layers.find((x) => x.id === id); lit[id] = { ...lit[id], fig: 'none', name: L?.name } }); setC({ lit }) }}>Retirer les figurés</Button></div>
              <p className="text-xs text-muted-foreground">Choisir un figuré renomme la couche en conséquence ; à la saisie du nom, des propositions (formations courantes, Infoterre) apparaissent et appliquent leur figuré.</p>
            </div>)}

            {section('look', '6 · Apparence', <div className="space-y-4">{group(A().CP_GF_LOOK as [string, Field[]][])}</div>)}

            {section('ents', `7 · Essais de ${act.name} (${es.length - es.filter((e) => C.offE[e.id]).length}/${es.length})`, <div className="max-h-64 space-y-0.5 overflow-y-auto scroll-thin">
              {es.length ? es.map((e) => <label key={e.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={!C.offE[e.id]} onCheckedChange={() => toggle('offE', e.id)} /><span className={cn('h-2 w-2 rounded-full', e.statut === 'retenu' ? 'bg-success' : e.statut === 'ecarte' ? 'bg-muted-foreground/40' : 'bg-warning')} />{e.z.toLocaleString('fr-FR')} m · {e.key}</label>) : <span className="text-xs text-muted-foreground">aucun essai</span>}
            </div>)}

            {section('models', '8 · Modèles', <div className="space-y-3">
              <Select value={C.model || '__none'} onValueChange={(v) => { const mod = models[v]; if (v === '__none') { setC({ model: '' }); return } if (mod) ui.set({ cp: { ...C, ...(mod as Partial<CoupeCfg>), model: v } }) }}><SelectTrigger className="h-8"><SelectValue placeholder="— choisir —" /></SelectTrigger><SelectContent><SelectItem value="__none">— choisir —</SelectItem>{Object.keys(models).map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent></Select>
              <div className="flex gap-1.5"><Button size="sm" className="flex-1" onClick={() => { const n = window.prompt('Nom du modèle :', C.model || '')?.trim(); if (!n) return; ui.set({ printModels: { ...models, [n]: Object.fromEntries(C_STYLE.map((k) => [k, JSON.parse(JSON.stringify(C[k] ?? null))])) }, cp: { ...C, model: n } }); toast.success(`Modèle « ${n} » enregistré`) }}><Save /> Sauvegarder</Button>
                <Button size="sm" variant="outline" className="flex-1" disabled={!C.model || !models[C.model]} onClick={async () => { if (!(await confirm(`Supprimer le modèle « ${C.model} » ?`, '', { action: 'Supprimer', danger: true }))) return; const { [C.model]: _x, ...rest } = models; void _x; ui.set({ printModels: rest, cp: { ...C, model: '' } }) }}><Trash2 /> Supprimer</Button></div>
              <p className="text-xs text-muted-foreground">Un modèle mémorise pistes, ordre, échelle, format, figurés et tout le style.</p>
              <Button size="sm" variant="outline" className="w-full" onClick={async () => { if (await confirm('Réinitialiser tout le style de la coupe ?', 'Texte, grille, pistes, couleurs et figurés.', { action: 'Réinitialiser', danger: true })) setC({ g: {}, tk: {}, lit: {} }) }}><RotateCcw /> Réinitialiser tout le style</Button>
            </div>)}
          </aside>
        )}
      </div>
    </div>
  )
}
export type { Sondage }

const HEAD_KEYS: [string, string, boolean][] = [['type', 'Type de sondage', false], ['machine', 'Machine', true], ['outilk', 'Type d’outil', true], ['outil', 'Outil (texte)', true], ['diam', 'Diamètre', true], ['debut', 'Date de début', false], ['fin', 'Date de fin', false]]
/** Recopie des renseignements d'en-tête du sondage affiché vers les autres (tous, ou ceux cochés dans la liste) */
function HeadApply({ act }: { act: Sondage }) {
  const project = useProject((s) => s.project)
  const pick = useUI((s) => s.cp.pick)
  const [keys, setKeys] = React.useState<Set<string>>(new Set(HEAD_KEYS.filter((k) => k[2]).map((k) => k[0])))
  const checked = project.sondages.filter((s) => s.id !== act.id && pick?.[s.id]).map((s) => s.id)
  const run = (ids?: string[]) => { const n = actions.copyMeta(act.id, [...keys], ids); toast.success(`En-tête de ${act.name} appliqué à ${n} sondage(s)`, { description: 'Ctrl+Z pour annuler' }) }
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-2.5">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Appliquer à d’autres sondages</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1">{HEAD_KEYS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-xs"><Checkbox checked={keys.has(k)} onCheckedChange={(c) => setKeys((o) => { const n = new Set(o); c ? n.add(k) : n.delete(k); return n })} />{l}</label>)}</div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="xs" variant="outline" disabled={!keys.size || project.sondages.length < 2} onClick={() => run()}>À tous les sondages</Button>
        <Button size="xs" variant="outline" disabled={!keys.size || !checked.length} onClick={() => run(checked)}>Aux {checked.length} coché(s)</Button>
      </div>
    </div>
  )
}
