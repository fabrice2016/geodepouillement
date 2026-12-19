import * as React from 'react'
import { ChevronDown, ImagePlus, Layers, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Field, NumInput } from '@/components/common'
import { pdfjs } from '@/lib/pdfText'
import { crsLabel, isGeoref, toPlanXY } from '@/lib/geo'
import { actions, useProject } from '@/store/project'
import { fromLonLat, fromPlanXY, planCrs } from '@/lib/geo'
import { posOf } from '@/features/pages/Plan'
import type { PlanBg } from '@/store/ui'
import type { PlanImg, PlanImgPt } from '@/core/types'
import { BASES, OVERLAYS } from './sources'
import { creditsOf, planImgMatrix } from './Basemap'
import { CalibMap } from './CalibMap'
import { FeuilleInfo } from '@/features/geol/FeuilleInfo'

const MAXPX = 2400

/** Choix du fond de carte, regroupé (actuel / archives historiques) */
export function BaseItems() {
  return <><SelectItem value="none">Aucun</SelectItem>{[...new Set(BASES.map((b) => b.group))].map((g) => <SelectGroup key={g}><SelectLabel>{g}</SelectLabel>{BASES.filter((b) => b.group === g).map((b) => <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>)}</SelectGroup>)}</>
}

/** Image (PNG, JPG ou première page d'un PDF) réduite et convertie en data-URL JPEG */
async function readPlan(file: File): Promise<{ src: string; w: number; h: number }> {
  let bmp: CanvasImageSource, w: number, h: number
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const doc = await (await pdfjs()).getDocument({ data: await file.arrayBuffer() }).promise
    const pg = await doc.getPage(1), v0 = pg.getViewport({ scale: 1 }), s = MAXPX / Math.max(v0.width, v0.height)
    const v = pg.getViewport({ scale: s }), cv = document.createElement('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height)
    await pg.render({ canvasContext: cv.getContext("2d")!, viewport: v } as never).promise
    bmp = cv; w = cv.width; h = cv.height
  } else {
    const im = await createImageBitmap(file); bmp = im; w = im.width; h = im.height
  }
  const k = Math.min(1, MAXPX / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k)
  const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(bmp, 0, 0, cv.width, cv.height)
  return { src: cv.toDataURL('image/jpeg', 0.86), w: cv.width, h: cv.height }
}

function Calib({ img, crs, onClose }: { img: Omit<PlanImg, 'a' | 'b'> & Partial<Pick<PlanImg, 'a' | 'b'>>; crs: string; onClose: () => void }) {
  const [pts, setPts] = React.useState<Partial<PlanImgPt>[]>(() => { const l = img.pts?.length ? img.pts : [img.a ?? {}, img.b ?? {}]; return l.map((q) => ({ ...q })) })
  const [next, setNext] = React.useState(0)
  const unit = crs === 'wgs84' ? '°' : 'm'
  const lab = crs === 'wgs84' ? ['Longitude', 'Latitude'] : ['X', 'Y']
  const full = (p: Partial<PlanImgPt>) => ['px', 'py', 'x', 'y'].every((k) => Number.isFinite((p as Record<string, number>)[k]))
  const done = pts.filter(full) as PlanImgPt[]
  // dès qu'un point devient complet, on passe au premier point encore incomplet
  const set = (i: number, p: Partial<PlanImgPt>) => {
    const q = pts.map((o, j) => (j === i ? { ...o, ...p } : o)); setPts(q)
    if (full(q[i]) && !full(pts[i])) { const j = q.findIndex((o) => !full(o)); if (j >= 0) setNext(j) }
  }
  const ok2 = done.length >= 2 && done.some((p) => p.px !== done[0].px || p.py !== done[0].py)
  const cand = ok2 ? ({ ...img, a: done[0], b: done[1], pts: done } as PlanImg) : null
  const M = cand ? planImgMatrix(cand, (x, y) => toPlanXY(crs, x, y)) : null
  // écart de chaque point de calage par rapport à l'ajustement (m)
  const err = (p: Partial<PlanImgPt>) => { if (!M || !full(p)) return null; const w = toPlanXY(crs, p.x!, p.y!); if (!w) return null; const zr = p.px!, zi = -p.py!; return Math.hypot(M.mr * zr - M.mi * zi + M.tx - w[0], M.mr * zi + M.mi * zr + M.ty - w[1]) }
  const geo = isGeoref(crs)
  const project = useProject((s) => s.project)
  const home = (() => {
    const g = project.adresseGeo, pc = planCrs(crs)
    if (g) { const p = fromLonLat(pc, g.lon, g.lat); if (p) return { x: p[0], y: p[1], sc: 2 } }
    const l = project.sondages.map((s) => ({ s, ...posOf(project, s) })).filter((p) => !p.auto)
    return l.length ? { x: l.reduce((t, p) => t + p.x, 0) / l.length, y: l.reduce((t, p) => t + p.y, 0) / l.length, sc: 2 } : null
  })()
  const marks = pts.map((p, i) => ({ p, i })).filter(({ p }) => Number.isFinite(p.x) && Number.isFinite(p.y)).map(({ p, i }) => ({ x: p.x as number, y: p.y as number, label: String(i + 1) }))
  const imgBox = (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground">Plan : cliquez le point {next + 1}</div>
      <div className="relative max-h-[52vh] overflow-auto rounded-lg border bg-muted/30">
        <div className="relative cursor-crosshair" onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(next, { px: ((e.clientX - r.left) / r.width) * img.w, py: ((e.clientY - r.top) / r.height) * img.h }) }}>
          <img src={img.src} alt="Plan à caler" className="block w-full select-none" draggable={false} />
          {pts.map((p, i) => Number.isFinite(p.px) && Number.isFinite(p.py) ? <span key={i} className={`pointer-events-none absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-[11px] font-bold text-primary-foreground shadow ${i === next ? 'bg-destructive' : 'bg-primary'}`} style={{ left: `${(p.px! / img.w) * 100}%`, top: `${(p.py! / img.h) * 100}%` }}>{i + 1}</span> : null)}
        </div>
      </div>
    </div>
  )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={`max-h-[94vh] overflow-y-auto ${geo ? 'max-w-6xl' : 'max-w-3xl'}`}>
        <DialogHeader><DialogTitle>Caler le plan de masse</DialogTitle><DialogDescription>Choisissez le point actif, cliquez-le sur le plan, puis cliquez le même endroit sur la carte (angle de bâtiment, borne…) : les coordonnées se remplissent seules. Ajoutez autant de points que souhaité : le calage est ajusté par moindres carrés et l’écart de chaque point est affiché.</DialogDescription></DialogHeader>
        {geo ? <div className="grid gap-3 lg:grid-cols-2">{imgBox}<div className="space-y-1"><div className="text-xs font-medium text-muted-foreground">Carte : cliquez le point {next + 1}</div><CalibMap crs={crs} home={home && (crs === 'wgs84' ? (() => { const w = fromPlanXY(crs, home.x, home.y); return w ? { x: w[0], y: w[1], sc: home.sc } : null })() : home)} marks={marks} onPick={(x, y) => set(next, { x, y })} /></div></div> : imgBox}
        <p className="text-xs text-muted-foreground">Point actif : {next + 1} (un nouveau clic remplace sa position). Repère du projet : {crsLabel(crs)}.{!geo && ' Choisissez un repère géoréférencé (Lambert-93, CC, WGS84) pour pointer sur une carte.'}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {pts.map((p, i) => { const e = err(p); return (
            <div key={i} className={`cursor-pointer space-y-2 rounded-lg border p-3 ${next === i ? 'border-primary ring-1 ring-primary' : ''}`} onClick={() => setNext(i)}>
              <div className="flex items-center gap-2 text-sm font-semibold">Point {i + 1}{next === i ? ' (actif)' : ''}
                {e !== null && <span className={`ml-auto text-xs font-normal ${e > 2 ? 'text-destructive' : 'text-muted-foreground'}`} title="Écart entre la position saisie et le calage ajusté">écart {e.toFixed(2)} m</span>}
                {pts.length > 2 && <Button size="icon-sm" variant="ghost" className={e === null ? 'ml-auto' : ''} aria-label={`Supprimer le point ${i + 1}`} onClick={(ev) => { ev.stopPropagation(); setPts((q) => q.filter((_, j) => j !== i)); setNext(Math.max(0, Math.min(next, pts.length - 2))) }}><Trash2 /></Button>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={`${lab[0]} (${unit})`}><NumInput className="h-9" decimals={crs === 'wgs84' ? 7 : 2} value={p.x} onCommit={(v) => set(i, { x: v ?? undefined })} /></Field>
                <Field label={`${lab[1]} (${unit})`}><NumInput className="h-9" decimals={crs === 'wgs84' ? 7 : 2} value={p.y} onCommit={(v) => set(i, { y: v ?? undefined })} /></Field>
              </div></div>
          ) })}
        </div>
        <Button size="sm" variant="outline" className="self-start" onClick={() => { setPts((q) => [...q, {}]); setNext(pts.length) }}><Plus /> Ajouter un point de calage</Button>
        <DialogFooter><Button variant="outline" onClick={onClose}>Annuler</Button><Button disabled={!ok2} onClick={() => { actions.setPlanImg({ ...img, a: { ...done[0] }, b: { ...done[1] }, pts: done.map((q) => ({ ...q })) }); toast.success(`Plan de masse calé (${done.length} points)`); onClose() }}>Enregistrer le calage</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Panneau « Fond de plan » : fonds IGN / OpenStreetMap, couches Géorisques et BRGM, plan de masse importé */
export function PlanBgPanel({ bg, setBg, crs, planImg }: { bg: PlanBg; setBg: (p: Partial<PlanBg>) => void; crs: string; planImg?: PlanImg }) {
  const hasCharm = useProject((st) => !!st.project.geolCharm)
  const geo = isGeoref(crs)
  const [draft, setDraft] = React.useState<(Omit<PlanImg, 'a' | 'b'> & Partial<Pick<PlanImg, 'a' | 'b'>>) | null>(null)
  const file = React.useRef<HTMLInputElement>(null)
  const groups = [...new Set(OVERLAYS.map((o) => o.group))]
  const toggle = (id: string, on: boolean) => setBg({ over: on ? [...bg.over, id] : bg.over.filter((x) => x !== id) })
  return (
    <Card><CardContent className="space-y-3 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold"><Layers className="h-4 w-4" /> Fond de plan</div>
      {!geo && <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">Les cartes en ligne demandent un repère géoréférencé : choisissez Lambert-93, CC ou WGS84 dans <b>Couches & paramètres › Projet</b>. Le plan de masse importé fonctionne dans tous les repères.</p>}
      <Field label="Fond de carte">
        <Select value={bg.base} onValueChange={(v) => setBg({ base: v })} disabled={!geo}>
          <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
          <SelectContent><BaseItems /></SelectContent>
        </Select>
      </Field>
      {geo && bg.base !== 'none' && <Field label="Comparer avec (rideau glissant)">
        <Select value={bg.cmp ?? 'none'} onValueChange={(v) => setBg({ cmp: v, cmpX: bg.cmpX ?? 0.5 })}>
          <SelectTrigger className="h-9" aria-label="Fond comparé"><SelectValue /></SelectTrigger>
          <SelectContent><BaseItems /></SelectContent>
        </Select>
      </Field>}
      {geo && bg.base !== 'none' && bg.cmp && bg.cmp !== 'none' && <p className="text-[11px] leading-snug text-muted-foreground">Le fond comparé s’affiche à gauche du rideau : faites glisser la poignée sur le plan.</p>}
      {geo && <div className="space-y-2">
        {groups.map((g) => {
          const items = OVERLAYS.filter((o) => o.group === g), n = items.filter((o) => bg.over.includes(o.id)).length
          return (
            <Collapsible key={g} defaultOpen={n > 0} className="rounded-md border">
              <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>{g}</span><span className="flex items-center gap-1.5">{n > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">{n}</span>}<ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" /></span>
              </CollapsibleTrigger>
              <CollapsibleContent className="px-2.5 pb-1.5">{items.map((o) => <label key={o.id} className="flex cursor-pointer items-center gap-2 py-0.5 text-sm"><Checkbox checked={bg.over.includes(o.id)} onCheckedChange={(c) => toggle(o.id, !!c)} />{o.label}</label>)}</CollapsibleContent>
            </Collapsible>
          )
        })}
        {(bg.over.some((o) => o === 'geol' || o === 'geol-scan') || hasCharm) && <FeuilleInfo />}
        <div className="space-y-1"><div className="flex justify-between text-xs text-muted-foreground"><span>Opacité du fond</span><span>{Math.round(bg.op * 100)} %</span></div><Slider min={0.2} max={1} step={0.05} value={[bg.op]} onValueChange={(v) => setBg({ op: v[0] })} /></div>
        <div className="space-y-1"><div className="flex justify-between text-xs text-muted-foreground"><span>Opacité des couches</span><span>{Math.round(bg.opOver * 100)} %</span></div><Slider min={0.2} max={1} step={0.05} value={[bg.opOver]} onValueChange={(v) => setBg({ opOver: v[0] })} /></div>
      </div>}
      <div className="space-y-2 border-t pt-3">
        <div className="text-xs font-medium text-muted-foreground">Plan de masse (image ou PDF)</div>
        <input ref={file} type="file" accept="image/*,application/pdf" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
          try { const r = await readPlan(f); setDraft({ name: f.name, ...r }) } catch { toast.error('Fichier illisible', { description: 'Utilisez un PNG, un JPG ou un PDF.' }) }
        }} />
        {planImg ? <>
          <div className="flex items-center gap-2 text-sm"><Switch checked={bg.img} onCheckedChange={(v) => setBg({ img: v })} /><span className="min-w-0 flex-1 truncate" title={planImg.name}>{planImg.name}</span></div>
          <div className="flex flex-wrap gap-1.5"><Button size="xs" variant="outline" onClick={() => setDraft(planImg)}>Recaler</Button><Button size="xs" variant="outline" onClick={() => file.current?.click()}>Remplacer</Button><Button size="xs" variant="ghost" onClick={() => actions.setPlanImg(undefined)}><Trash2 /> Retirer</Button></div>
        </> : <Button size="sm" variant="outline" onClick={() => file.current?.click()}><ImagePlus /> Importer un plan de masse</Button>}
      </div>
      {geo && bg.base !== 'none' || bg.over.length ? <p className="text-[11px] leading-snug text-muted-foreground">{creditsOf(bg)}. Fonds chargés depuis internet (services publics), repris dans l’export SVG.</p> : null}
    </CardContent>{draft && <Calib img={draft} crs={crs} onClose={() => setDraft(null)} />}</Card>
  )
}
