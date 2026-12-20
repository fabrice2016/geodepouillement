import * as React from 'react'
import { Copy, Plus, Trash2, Wand2, Waves } from 'lucide-react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Field, NumInput, DateInput } from '@/components/common'
import { EquipDraw } from '@/components/EquipDraw'
import { EQ_CAPOT, EQ_COL_LABEL, EQ_DEF, EQ_MAT, EQ_TUB, OUTILS, blankEquip, eqColor, eqSubscribe, eqVersion, hasEquip, piezoType, setEqColor } from '@/core/equip'
import { engine } from '@/core/raw/api'
import { RotateCcw } from 'lucide-react'
import { depthMax } from '@/core/calc'
import { actions, useProject } from '@/store/project'
import { cn } from '@/lib/utils'
import type { Equip, Sondage } from '@/core/types'
import { useProjetAffiche } from '@/lib/useAffiche'

const round = (v: number) => Math.round(v * 20) / 20

/** Applique l'outil de forage et son diamètre du sondage à d'autres sondages (un outil non renseigné efface celui des sondages choisis) */
function OutilCopy({ sd }: { sd: Sondage }) {
  const project = useProject((s) => s.project)
  const [open, setOpen] = React.useState(false)
  const others = project.sondages.filter((s) => s.id !== sd.id)
  const [ids, setIds] = React.useState<Set<string>>(new Set())
  React.useEffect(() => { if (open) setIds(new Set(others.filter((s) => !s.outil).map((s) => s.id))) }, [open]) // pré-coche les sondages sans outil : ceux qui en ont un ne sont pas écrasés sans choix // eslint-disable-line react-hooks/exhaustive-deps
  const tog = (id: string) => setIds((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const label = sd.outil ? `${OUTILS[sd.outil.k] ?? sd.outil.k}${sd.outil.d ? ` ø ${sd.outil.d}` : ''}` : 'non renseigné'
  return (
    <>
      <Button size="sm" variant="outline" disabled={!others.length} onClick={() => setOpen(true)}><Copy /> Appliquer à d’autres sondages</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Appliquer l’outil de {sd.name}</DialogTitle><DialogDescription>Outil et diamètre : <b>{label}</b>. Ils remplacent ceux des sondages cochés{sd.outil ? '' : ' (ici non renseigné : ils seront effacés)'}. Les sondages sans outil sont déjà cochés ; cochez les autres pour les remplacer.</DialogDescription></DialogHeader>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sondages<button className="font-medium normal-case tracking-normal text-primary hover:underline" onClick={() => setIds(ids.size === others.length ? new Set() : new Set(others.map((s) => s.id)))}>{ids.size === others.length ? 'Aucun' : 'Tous'}</button></div>
            <div className="max-h-64 overflow-y-auto scroll-thin">{others.map((s) => <label key={s.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={ids.has(s.id)} onCheckedChange={() => tog(s.id)} /><span className="flex-1">{s.name}</span><span className="truncate text-xs text-muted-foreground">{s.outil ? `${OUTILS[s.outil.k] ?? s.outil.k}${s.outil.d ? ` ø ${s.outil.d}` : ''}` : '—'}</span></label>)}</div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Annuler</Button><Button disabled={!ids.size} onClick={() => { const n = actions.copyMeta(sd.id, ['outilk'], [...ids]); toast.success(`Outil appliqué à ${n} sondage(s)`, { description: 'Ctrl+Z pour annuler' }); setOpen(false) }}>Appliquer à {ids.size} sondage(s)</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Équipement de forage d'un sondage : tubage, remplissages, niveaux d'eau, capot, outil — avec aperçu */
export function EquipCard({ sd }: { sd: Sondage }) {
  const project = useProjetAffiche(useProject((s) => s.project)) // couleurs : formation en mode Stratigraphie
  React.useSyncExternalStore(eqSubscribe, eqVersion)
  const setCol = (k: string, v: string) => { setEqColor(k, v); try { engine.coupeApi.setEqCol(k, v); engine.touchAll() } catch { /* ignoré */ } }
  const E: Equip = sd.equip ?? blankEquip()
  const D = Math.max(2, depthMax(sd))
  const patch = (fn: (e: Equip) => void) => useProject.getState().edit((d) => {
    const s = d.sondages.find((x) => x.id === sd.id)
    if (!s) return
    const e = (s.equip ??= blankEquip())
    fn(e)
    if (!hasEquip(e)) delete s.equip
  }, { merge: `equip-${sd.id}` })
  const setOutil = (k: string, dia: string) => useProject.getState().edit((d) => { const s = d.sondages.find((x) => x.id === sd.id); if (!s) return; if (k) s.outil = { k, d: dia }; else delete s.outil }, { merge: `outil-${sd.id}` })
  const Y = (z: number) => 14 + (z / D) * 200
  const ticks: number[] = []
  const st = D > 14 ? 5 : D > 7 ? 2 : 1
  for (let z = 0; z <= D; z += st) ticks.push(z)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><CardTitle className="flex items-center gap-2 text-base"><Waves className="h-4 w-4 text-emerald-600" /> Équipement du forage</CardTitle><CardDescription>Piézomètre, tubage, remplissages de l’annulaire et niveaux d’eau : dessinés dans la coupe et la coupe imprimable.</CardDescription></div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => useProject.getState().edit((d) => { const s = d.sondages.find((x) => x.id === sd.id); if (s) s.equip = piezoType(D) })}><Wand2 /> Piézomètre type</Button>
            {hasEquip(sd.equip) && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => useProject.getState().edit((d) => { const s = d.sondages.find((x) => x.id === sd.id); if (s) delete s.equip })}><Trash2 /> Retirer</Button>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_150px]">
        <div className="space-y-5">
          <Section title="Tubage" onAdd={() => patch((e) => { const l = e.tubes[e.tubes.length - 1]; const a = l ? l.z1 : 0; e.tubes.push({ t: 'plein', z0: a, z1: round(a + Math.max(1, D / 2)), d: '' }) })}>
            {E.tubes.map((t, i) => (
              <Row key={i} onDel={() => patch((e) => { e.tubes.splice(i, 1) })}>
                <Sel value={t.t} opts={EQ_TUB} onChange={(v) => patch((e) => { e.tubes[i].t = v as never })} />
                <Z a={t.z0} b={t.z1} onA={(v) => patch((e) => { e.tubes[i].z0 = v })} onB={(v) => patch((e) => { e.tubes[i].z1 = v })} />
                <Input className="h-8 w-24" placeholder="ø mm" value={t.d ?? ''} onChange={(ev) => patch((e) => { e.tubes[i].d = ev.target.value })} aria-label="Diamètre" />
              </Row>
            ))}
            {!E.tubes.length && <Empty>Aucun tube : ajoutez-en un ou utilisez « Piézomètre type ».</Empty>}
          </Section>
          <Section title="Remplissages de l’annulaire" onAdd={() => patch((e) => { const l = e.fills[e.fills.length - 1]; const a = l ? l.z1 : 0; e.fills.push({ m: 'sable', z0: a, z1: round(Math.max(a + 1, D)) }) })}>
            {E.fills.map((f, i) => (
              <Row key={i} onDel={() => patch((e) => { e.fills.splice(i, 1) })}>
                <Sel value={f.m} opts={Object.fromEntries(Object.entries(EQ_MAT).map(([k, v]) => [k, v.l]))} onChange={(v) => patch((e) => { e.fills[i].m = v as never })} />
                <Z a={f.z0} b={f.z1} onA={(v) => patch((e) => { e.fills[i].z0 = v })} onB={(v) => patch((e) => { e.fills[i].z1 = v })} />
              </Row>
            ))}
            {!E.fills.length && <Empty>Aucun remplissage.</Empty>}
          </Section>
          <Section title="Niveaux d’eau mesurés" onAdd={() => patch((e) => { e.eau.push({ z: round(D / 2), date: '' }) })}>
            {E.eau.map((v, i) => (
              <Row key={i} onDel={() => patch((e) => { e.eau.splice(i, 1) })}>
                <span className="flex items-center gap-1.5"><NumInput className="h-8 w-20 border-input" value={v.z} onCommit={(z) => z !== null && patch((e) => { e.eau[i].z = z })} /><span className="text-xs text-muted-foreground">m</span></span>
                <DateInput className="h-8 w-36" value={v.date} onChange={(d) => patch((e) => { e.eau[i].date = d })} ariaLabel="Date de mesure" />
              </Row>
            ))}
            {!E.eau.length && <Empty>Aucun niveau mesuré (la nappe de la fiche est tracée à part).</Empty>}
          </Section>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Capot"><Select value={E.capot} onValueChange={(v) => patch((e) => { e.capot = v as never })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(EQ_CAPOT).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Outil de forage"><Select value={sd.outil?.k ?? '__none'} onValueChange={(v) => setOutil(v === '__none' ? '' : v, sd.outil?.d ?? '')}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none">(non renseigné)</SelectItem>{Object.entries(OUTILS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Diamètre de l’outil"><Input className="h-9" placeholder="ex. 115 mm" value={sd.outil?.d ?? ''} disabled={!sd.outil} onChange={(ev) => setOutil(sd.outil?.k ?? '', ev.target.value)} /></Field>
          </div>
          <div className="-mt-2 flex justify-end"><OutilCopy sd={sd} /></div>
          <div className="space-y-2"><div className="flex items-center justify-between"><span className="text-sm font-medium">Couleurs</span>
            <Button size="xs" variant="ghost" onClick={() => Object.entries(EQ_DEF).forEach(([k, v]) => setCol(k, v))}><RotateCcw /> Par défaut</Button></div>
            <div className="flex flex-wrap gap-2">{Object.entries(EQ_COL_LABEL).map(([k, l]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg border bg-card px-2 py-1 text-xs"><input type="color" className="h-6 w-8 cursor-pointer rounded border bg-transparent p-0.5" value={eqColor(k)} onChange={(e) => setCol(k, e.target.value)} aria-label={`Couleur : ${l}`} />{l}</label>
            ))}</div>
            <p className="text-[11px] text-muted-foreground">Les couleurs s’appliquent à tous les forages (coupe, aperçu et coupes imprimables).</p></div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={E.fond} onCheckedChange={(v) => patch((e) => { e.fond = v })} /> Fond de tube (sabot)</label>
        </div>
        <div className="rounded-xl bg-muted/30 p-2">
          <svg viewBox="0 0 110 232" className="mx-auto w-full max-w-[150px]" role="img" aria-label="Aperçu de l’équipement">
            <rect width={110} height={232} rx={10} fill="#fff" />
            {ticks.map((z) => <g key={z}><line x1={22} x2={26} y1={Y(z)} y2={Y(z)} stroke="#7c8a84" strokeWidth={0.6} /><text x={20} y={Y(z) + 2.6} fontSize={7} textAnchor="end" fill="#6b7a73">{z}</text></g>)}
            {sd.strata.map((t) => <rect key={t.id} x={27} y={Y(t.top)} width={6} height={Math.max(0, Y(Math.min(t.base, D)) - Y(t.top))} fill={project.layers.find((l) => l.id === t.layerId)?.color ?? '#ddd'} opacity={0.85} />)}
            <EquipDraw equip={E} x={36} w={56} Y={Y} z0={0} z1={D} u={3.2} id="card" labels={false} />
          </svg>
          <div className={cn('mt-1 text-center text-[11px] text-muted-foreground')}>Aperçu · {D.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m</div>
        </div>
      </CardContent>
    </Card>
  )
}
const Section = ({ title, onAdd, children }: { title: string; onAdd: () => void; children: React.ReactNode }) => (
  <div className="space-y-2"><div className="flex items-center justify-between"><span className="text-sm font-medium">{title}</span><Button size="xs" variant="outline" onClick={onAdd}><Plus /> Ajouter</Button></div>{children}</div>
)
const Row = ({ children, onDel }: { children: React.ReactNode; onDel: () => void }) => (
  <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-2 py-1.5">{children}<Button variant="ghost" size="icon-sm" className="ml-auto text-muted-foreground hover:text-destructive" aria-label="Supprimer" onClick={onDel}><Trash2 /></Button></div>
)
const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-1 text-xs text-muted-foreground">{children}</p>
const Sel = ({ value, opts, onChange }: { value: string; opts: Record<string, string>; onChange: (v: string) => void }) => (
  <Select value={value} onValueChange={onChange}><SelectTrigger className="h-8 w-52"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(opts).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
)
const Z = ({ a, b, onA, onB }: { a: number; b: number; onA: (v: number) => void; onB: (v: number) => void }) => (
  <span className="flex items-center gap-1"><NumInput className="h-8 w-16 border-input" value={a} onCommit={(v) => v !== null && onA(v)} /><span className="text-muted-foreground">→</span><NumInput className="h-8 w-16 border-input" value={b} onCommit={(v) => v !== null && onB(v)} /><span className="text-xs text-muted-foreground">m</span></span>
)
