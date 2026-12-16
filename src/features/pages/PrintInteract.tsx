import * as React from 'react'
import { ExternalLink, Scissors, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { NumInput, DateInput } from '@/components/common'
import { CAT, STATUTS, computeEssai, depOf, engine, type Essai, type RawResult, type Statut } from '@/core/raw/api'
import { SpecChart, type Handle, type Spec } from '@/features/raw/SpecChart'
import { applyBorne } from '@/features/raw/pressio'
import { Switch } from '@/components/ui/switch'
import { ok } from '@/core/geocore'
import { actions, useProject } from '@/store/project'
import { rawActions } from '@/store/raw'
import { CP_INIT, useUI } from '@/store/ui'
import { FigPicker, NameCombo } from './PrintFigs'
import { cn, fmtNum } from '@/lib/utils'

/**
 * Interactions sur les pages des coupes imprimables (aperçu à l'écran uniquement) :
 * glisser une limite de couche ou la nappe, cliquer une couche, la nappe, un point ou une étiquette d'essai,
 * un en-tête de piste. Les pages portent data-sd, data-z0, data-top et data-mm (mm par mètre).
 */
type Pop = { k: 'layer'; sd: string; tId: string } | { k: 'name' | 'fig'; sd: string; tId: string; lid: string } | { k: 'nappe'; sd: string } | { k: 'essai'; id: string } | null

const depthAt = (svg: SVGSVGElement, clientY: number) => {
  const pt = svg.createSVGPoint(); pt.x = 0; pt.y = clientY
  const y = pt.matrixTransform(svg.getScreenCTM()!.inverse()).y
  const z0 = +(svg.dataset.z0 ?? 0), top = +(svg.dataset.top ?? 0), mm = +(svg.dataset.mm ?? 10)
  return { z: z0 + (y - top) / mm, y }
}

const xAt = (svg: SVGSVGElement, clientX: number) => {
  const pt = svg.createSVGPoint(); pt.x = clientX; pt.y = 0
  return pt.matrixTransform(svg.getScreenCTM()!.inverse()).x
}

/** onCol : nouvelle largeur (mm) d'une colonne — clé de style (wLi, wNm, wAx…) ou piste (ck = 'trk', tid) */
export function usePrintInteract(onTrack: (id: string) => void, onCol?: (ck: string, tid: string, w: number) => void) {
  const [pop, setPop] = React.useState<Pop>(null)
  const drag = React.useRef<{ g: SVGGElement; svg: SVGSVGElement; kind: 'lim' | 'nap' | 'col'; i: number; sd: string; y0: number; x0: number; moved: boolean; z: number; w: number; lab: SVGTextElement } | null>(null)

  const onPointerDown = (ev: React.PointerEvent) => {
    const t = ev.target as Element
    const g = t.closest('.cpdrag') as SVGGElement | null
    const svg = t.closest('svg') as SVGSVGElement | null
    if (!g || !svg?.dataset.sd) return
    ev.preventDefault(); ev.stopPropagation()
    ;(ev.currentTarget as Element).setPointerCapture(ev.pointerId)
    const { y } = depthAt(svg, ev.clientY)
    const lab = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    lab.setAttribute('font-size', '2.6'); lab.setAttribute('font-weight', '700'); lab.setAttribute('fill', '#1d4ed8'); lab.setAttribute('paint-order', 'stroke'); lab.setAttribute('stroke', '#fff'); lab.setAttribute('stroke-width', '.6')
    svg.appendChild(lab)
    g.classList.add('on')
    drag.current = { g, svg, kind: g.dataset.dk === 'nap' ? 'nap' : g.dataset.dk === 'col' ? 'col' : 'lim', i: +(g.dataset.i ?? 0), sd: svg.dataset.sd, y0: y, x0: xAt(svg, ev.clientX), moved: false, z: 0, w: +(g.dataset.w ?? 0), lab }
  }
  const onPointerMove = (ev: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    if (d.kind === 'col') {
      const x = xAt(d.svg, ev.clientX), dx = x - d.x0
      if (!d.moved && Math.abs(dx) < 0.6) return
      d.moved = true
      const w0 = +(d.g.dataset.w ?? 0), w = Math.max(6, Math.round(w0 + dx))
      d.w = w
      d.g.setAttribute('transform', `translate(${w - w0} 0)`)
      const bb = d.g.getBBox()
      d.lab.setAttribute('x', String(bb.x + 2)); d.lab.setAttribute('y', String(bb.y + bb.height / 2 + 1))
      d.lab.textContent = `${w} mm`
      return
    }
    const { z, y } = depthAt(d.svg, ev.clientY)
    if (!d.moved && Math.abs(y - d.y0) < 0.8) return
    d.moved = true
    const zz = Math.max(0, Math.round(z / (ev.shiftKey ? 0.01 : 0.05)) * (ev.shiftKey ? 0.01 : 0.05))
    d.z = zz
    d.g.setAttribute('transform', `translate(0 ${y - d.y0})`)
    const bb = d.g.getBBox()
    d.lab.setAttribute('x', String(bb.x + bb.width + 1.5)); d.lab.setAttribute('y', String(y + 1))
    d.lab.textContent = `${fmtNum(zz, 2)} m`
  }
  const onPointerUp = () => {
    const d = drag.current; drag.current = null
    if (!d) return
    d.lab.remove(); d.g.classList.remove('on'); d.g.removeAttribute('transform')
    if (d.kind === 'col') { if (d.moved && onCol) onCol(d.g.dataset.ck ?? '', d.g.dataset.tid ?? '', d.w); return }
    const sd = useProject.getState().project.sondages.find((s) => s.id === d.sd); if (!sd) return
    if (!d.moved) { if (d.kind === 'nap') setPop({ k: 'nappe', sd: sd.id }); return }
    if (d.kind === 'nap') { actions.updateSondage(sd.id, { nappe: d.z }); toast.success(`Nappe à ${fmtNum(d.z, 2)} m (Ctrl+Z pour annuler)`); return }
    const st = [...sd.strata].sort((a, b) => a.top - b.top), up = st[d.i], lo = st[d.i + 1]
    if (up) { actions.moveBoundary(sd.id, up.id, lo?.id ?? null, d.z); toast.success(`Limite déplacée à ${fmtNum(d.z, 2)} m (Ctrl+Z pour annuler)`) }
  }
  const onClick = (ev: React.MouseEvent) => {
    const t = ev.target as Element
    const svg = t.closest('svg') as SVGSVGElement | null
    if (!svg?.dataset.sd || t.closest('.cpdrag')) return
    const e = t.closest('[data-e]') as Element | null
    if (e) { setPop({ k: 'essai', id: e.getAttribute('data-e')! }); return }
    const trk = t.closest('[data-trk]') as Element | null
    if (trk) { onTrack(trk.getAttribute('data-trk')!); return }
    const l = t.closest('[data-l]') as Element | null
    if (l) {
      const sd = useProject.getState().project.sondages.find((s) => s.id === svg.dataset.sd); if (!sd) return
      const { z } = depthAt(svg, ev.clientY)
      const st = [...sd.strata].sort((a, b) => a.top - b.top)
      const q = st.find((s) => s.layerId === l.getAttribute('data-l') && z >= s.top - 0.01 && z <= s.base + 0.01) ?? st.find((s) => s.layerId === l.getAttribute('data-l'))
      if (q) setPop({ k: t.closest('[data-nm]') ? 'name' : 'fig', sd: sd.id, tId: q.id, lid: q.layerId })
      return
    }
    if (t.closest('[data-eqm]')) { useProject.getState().setActive(svg.dataset.sd); useUI.getState().setPage('sondages'); toast.info('Équipement : modifiez-le dans la fiche du sondage') }
  }
  const dialog = <PrintPopups pop={pop} close={() => setPop(null)} />
  return { handlers: { onPointerDown, onPointerMove, onPointerUp, onClick }, dialog }
}

function PrintPopups({ pop: p0, close }: { pop: Pop; close: () => void }) {
  const [more, setMore] = React.useState<Pop>(null)
  React.useEffect(() => { if (!p0) setMore(null) }, [p0])
  const pop = more ?? p0
  const open = !!pop
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className={pop?.k === 'essai' ? 'max-h-[92vh] max-w-3xl overflow-y-auto scroll-thin' : 'max-w-md'}>
        {pop?.k === 'layer' && <LayerPop sdId={pop.sd} tId={pop.tId} close={close} />}
        {(pop?.k === 'name' || pop?.k === 'fig') && <LithPop pop={pop} close={close} more={() => setMore({ k: 'layer', sd: pop.sd, tId: pop.tId })} />}
        {pop?.k === 'nappe' && <NappePop sdId={pop.sd} close={close} />}
        {pop?.k === 'essai' && <EssaiPop id={pop.id} close={close} />}
      </DialogContent>
    </Dialog>
  )
}

function LayerPop({ sdId, tId, close }: { sdId: string; tId: string; close: () => void }) {
  const project = useProject((s) => s.project)
  const sd = project.sondages.find((s) => s.id === sdId)
  const t = sd?.strata.find((q) => q.id === tId)
  if (!sd || !t) return <p className="text-sm">Strate introuvable.</p>
  const L = project.layers.find((l) => l.id === t.layerId)
  return (
    <>
      <DialogHeader><DialogTitle>Couche · {sd.name}</DialogTitle><DialogDescription>Modification de la strate {fmtNum(t.top, 2)} → {fmtNum(t.base, 2)} m. Les limites voisines suivent.</DialogDescription></DialogHeader>
      <div className="grid gap-3">
        <label className="grid gap-1 text-xs text-muted-foreground">Lithologie
          <Select value={t.layerId} onValueChange={(v) => actions.updateStratum(sd.id, t.id, { layerId: v })}><SelectTrigger className="h-9 text-sm text-foreground"><SelectValue /></SelectTrigger>
            <SelectContent>{project.layers.map((l) => <SelectItem key={l.id} value={l.id}><span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm border" style={{ background: l.color }} />{l.name}</span></SelectItem>)}</SelectContent></Select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs text-muted-foreground">Toit (m)<NumInput className="h-9 border-input text-left text-sm text-foreground" value={t.top} decimals={2} onCommit={(v) => v !== null && actions.updateStratum(sd.id, t.id, { top: v })} /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">Base (m)<NumInput className="h-9 border-input text-left text-sm text-foreground" value={t.base} decimals={2} onCommit={(v) => v !== null && actions.updateStratum(sd.id, t.id, { base: v })} /></label>
        </div>
        {L && <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Couleur de « {L.name} » (tout le projet)<input type="color" className="h-8 w-12 cursor-pointer rounded border bg-transparent p-0.5" value={L.color} onChange={(e) => actions.updateLayer(L.id, { color: e.target.value })} /></label>}
      </div>
      <DialogFooter className="gap-2 sm:justify-between">
        <span className="flex gap-1.5">
          <Button size="sm" variant="outline" onClick={() => { actions.splitStratum(sd.id, t.id, (t.top + t.base) / 2); toast.success('Strate scindée') }}><Scissors /> Scinder</Button>
          <Button size="sm" variant="outline" className="text-destructive" onClick={() => { actions.deleteStratum(sd.id, t.id); close() }}><Trash2 /> Supprimer</Button>
        </span>
        <Button size="sm" onClick={close}>Terminé</Button>
      </DialogFooter>
    </>
  )
}

function NappePop({ sdId, close }: { sdId: string; close: () => void }) {
  const sd = useProject((s) => s.project.sondages.find((x) => x.id === sdId))
  if (!sd) return null
  return (
    <>
      <DialogHeader><DialogTitle>Nappe · {sd.name}</DialogTitle><DialogDescription>Niveau d’eau mesuré dans le sondage (sert aussi au calcul de u₀ et σ′v₀).</DialogDescription></DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs text-muted-foreground">Profondeur (m/TN)<NumInput className="h-9 border-input text-left text-sm text-foreground" value={sd.nappe ?? null} decimals={2} placeholder="aucune" onCommit={(v) => actions.updateSondage(sd.id, { nappe: v ?? undefined })} /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">Date du relevé<DateInput className="text-foreground" value={sd.nappeDate} onChange={(v) => actions.updateSondage(sd.id, { nappeDate: v })} ariaLabel="Date du relevé" /></label>
      </div>
      {ok(sd.nappe) && ok(sd.zt) && <p className="text-xs text-muted-foreground">≈ {fmtNum((sd.zt as number) - (sd.nappe as number), 2)} m NGF</p>}
      <DialogFooter className="gap-2 sm:justify-between"><Button size="sm" variant="outline" className="text-destructive" onClick={() => { actions.updateSondage(sd.id, { nappe: undefined }); close() }}><Trash2 /> Pas de nappe</Button><Button size="sm" onClick={close}>Terminé</Button></DialogFooter>
    </>
  )
}

function EssaiPop({ id, close }: { id: string; close: () => void }) {
  const project = useProject((s) => s.project)
  const e = depOf(project).essais.find((x) => x.id === id)
  if (!e) return <p className="text-sm">Essai introuvable (valeur saisie directement dans les mesures).</p>
  const C = CAT[e.key], R = computeEssai(project, e), sd = project.sondages.find((s) => s.id === e.sd)
  const kpis = R.kpis && R.kpis.length ? R.kpis : C.sorties.map((s) => ({ l: s.l, v: typeof R.out?.[s.k] === 'number' ? fmtNum(R.out[s.k] as number, s.d) : '—', u: s.u }))
  return (
    <>
      <DialogHeader><DialogTitle>{C.label} · {sd?.name} · {fmtNum(e.z, 2)} m</DialogTitle><DialogDescription>{C.norme}</DialogDescription></DialogHeader>
      {e.key === 'pressio' && <PressioCurveMini e={e} R={R} />}
      <div className={cn('grid gap-2', e.key === 'pressio' ? 'grid-cols-4' : 'grid-cols-2')}>{kpis.slice(0, e.key === 'pressio' ? 4 : 6).map((k) => <div key={k.l} className="rounded-lg border px-3 py-2"><div className="text-[11px] text-muted-foreground">{k.l}</div><div className="text-base font-semibold tabular-nums">{k.v}<span className="ml-1 text-xs font-normal text-muted-foreground">{k.u}</span></div></div>)}</div>
      {R.flags.filter((f) => f.l !== 'info').length > 0 && <ul className="space-y-1 text-xs text-warning">{R.flags.filter((f) => f.l !== 'info').map((f, i) => <li key={i}>• {f.t}</li>)}</ul>}
      <div className="grid gap-3">
        <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Profondeur (m)<NumInput className="h-8 w-24 border-input text-left text-sm text-foreground" value={e.z} decimals={2} onCommit={(v) => v !== null && rawActions.patch(e.id, (d) => { d.z = v })} /></label>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Statut
          <ToggleGroup type="single" value={e.statut} onValueChange={(v) => v && rawActions.patch(e.id, (d) => { d.statut = v as Statut })}>
            {(Object.keys(STATUTS) as Statut[]).map((s) => <ToggleGroupItem key={s} value={s} className={cn('h-7 text-xs', s === 'retenu' && 'data-[state=on]:text-success', s === 'revoir' && 'data-[state=on]:text-warning')}>{STATUTS[s]}</ToggleGroupItem>)}
          </ToggleGroup></div>
        <p className="text-[11px] text-muted-foreground">Un essai écarté disparaît de la coupe, des mesures et de la synthèse.</p>
      </div>
      <DialogFooter className="gap-2"><Button size="sm" variant="outline" onClick={() => { useUI.getState().set({ rawSel: e.id }); useUI.getState().setPage('bruts'); close() }}><ExternalLink /> Ouvrir la fiche de l’essai</Button><Button size="sm" onClick={close}>Terminé</Button></DialogFooter>
    </>
  )
}

/** Courbe pressiométrique corrigée avec les repères p1, p2 et pf glissables (même calcul que la fiche de l'essai) */
function PressioCurveMini({ e, R }: { e: Essai; R: RawResult }) {
  const spec = React.useMemo(() => { try { return (engine.METHODES.pressio.vues(e, R) as Spec[]).find((q) => q.id === 'vp') } catch { return undefined } }, [e, R])
  const [snap, setSnap] = React.useState(false)
  if (!spec) return <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Pas encore de courbe : relevés insuffisants.</p>
  const move = (id: 'i1' | 'i2' | 'pf', val: number, libre: boolean) => rawActions.patch(e.id, (d) => applyBorne(d, R, id, val, libre, snap ? 'always' : libre ? 'never' : 'near'), 'lazy')
  return (
    <div className="rounded-lg border p-2">
      <SpecChart spec={spec} width={700} onHandle={(h: Handle, x: number) => { if (h.cont) move(h.id as 'i1' | 'i2' | 'pf', x, h.id !== 'pf') }} />
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
        <span>Glissez p1, p2 et pf sur la courbe ; la coupe se met à jour.{R.manuel ? ' Réglage manuel.' : ''}</span>
        <span className="flex items-center gap-3">
          <label className="flex items-center gap-1.5"><Switch checked={snap} onCheckedChange={setSnap} /> Aimanter aux paliers</label>
          {R.manuel && <Button size="xs" variant="outline" onClick={() => rawActions.patch(e.id, (d) => { d.bornes = { auto: true, pf: null } })}>Revenir au calcul automatique</Button>}
        </span>
      </div>
    </div>
  )
}

/** Nom et figuré d'une lithologie, réglés pour la coupe (même réglage que « 5 · Lithologie et figurés ») */
function LithPop({ pop, close, more }: { pop: Extract<Pop, { k: 'name' | 'fig' }>; close: () => void; more: () => void }) {
  const project = useProject((s) => s.project)
  const lit = useUI((s) => s.cp.lit) ?? {}
  const L = project.layers.find((l) => l.id === pop.lid)
  const sd = project.sondages.find((x) => x.id === pop.sd)
  if (!L || !sd) return <p className="text-sm">Couche introuvable.</p>
  const lc = lit[L.id] ?? {}
  const set = (patch: { col?: string; name?: string; fig?: string }) => { const u = useUI.getState(); u.set({ cp: { ...CP_INIT, ...u.cp, lit: { ...(u.cp.lit ?? {}), [L.id]: { ...((u.cp.lit ?? {})[L.id] ?? {}), ...patch } } } }) }
  const figName = (k: string) => (engine.coupeApi.CP_FIGS as Record<string, { l: string }>)[k]?.l
  return (
    <>
      <DialogHeader><DialogTitle>{pop.k === 'name' ? 'Nom de la couche' : 'Figuré de la lithologie'} · {lc.name ?? L.name}</DialogTitle><DialogDescription>Réglage de la coupe imprimée (le référentiel du projet n’est pas modifié). Choisir un figuré renomme la couche ; à la saisie du nom, des propositions appliquent leur figuré.</DialogDescription></DialogHeader>
      <div className="grid gap-3">
        <label className="grid gap-1 text-xs text-muted-foreground">Nom
          <div className="flex items-center gap-1.5"><NameCombo value={lc.name ?? L.name} color={lc.col || L.color} onType={(v) => set({ name: v })} onPick={(n, k) => set({ name: n, fig: k })}
            onBlurFig={(n) => { if (!lc.fig || lc.fig === 'none') { const k = engine.coupeApi.cpAutoFig(n); if (k) set({ name: n, fig: k }) } }} /></div></label>
        <label className="grid gap-1 text-xs text-muted-foreground">Figuré
          <FigPicker value={lc.fig || 'none'} color={lc.col || L.color} onChange={(v) => set({ fig: v, ...(v !== 'none' && figName(v) ? { name: figName(v) } : {}) })} /></label>
        <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Couleur<input type="color" className="h-8 w-12 cursor-pointer rounded border bg-transparent p-0.5" value={lc.col || L.color || '#dddddd'} onChange={(e) => set({ col: e.target.value })} /></label>
      </div>
      <DialogFooter className="gap-2 sm:justify-between"><Button size="sm" variant="outline" onClick={more}>Modifier la strate…</Button><Button size="sm" onClick={close}>Terminé</Button></DialogFooter>
    </>
  )
}
