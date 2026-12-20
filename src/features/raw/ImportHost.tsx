import { gridKeyDown } from '@/lib/gridKeys'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { buildDevPlan, calJoursSet, ctxOf, dateFr, dateMs, defaultDevForm, summarizePlan, type DevModel } from '@/core/raw/devImport'
import { fx } from '@/core/raw/devices'
import { buildLabPlan, defaultLabForm, summarizeLabPlan, type LabModel } from '@/core/raw/labPv'
import { ok } from '@/core/geocore'
import { useImportPreview, type LaboChoice, type TerrainChoice } from '@/lib/importFiles'
import { chemToTake, type ChemModel } from '@/lib/chemImport'
import { CoupesSection, useCoupes } from '@/features/pages/CoupesImport'
import { ChemSection } from './ChemSection'
import { useProject } from '@/store/project'
import { cn } from '@/lib/utils'

/** Aperçus de l'import unique, rien n'est créé avant validation :
 *  - « Terrain » : coupes (strates) et essais tirés des relevés d'appareil, validés ensemble ;
 *  - « Laboratoire » : PV de laboratoire et analyses chimiques (agressivité), validés ensemble.
 *  Chaque aperçu validé s'annule d'un seul Ctrl+Z. */
export default function ImportHost() {
  const pending = useImportPreview((s) => s.pending)
  if (!pending) return null
  return pending.kind === 'terrain' ? <TerrainDialog key="t" coupes={pending.coupes} dev={pending.dev} resolve={pending.resolve} /> : <LaboDialog key="l" lab={pending.lab} chem={pending.chem} resolve={pending.resolve} />
}
const Section = ({ title, sub, children }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) => (
  <section className="space-y-2"><h3 className="flex flex-wrap items-baseline gap-x-2 border-b pb-1 text-sm font-semibold">{title}{sub ? <span className="text-xs font-normal text-muted-foreground">{sub}</span> : null}</h3>{children}</section>
)

/* ---------- aperçu « Terrain » : coupes + essais ---------- */
function TerrainDialog({ coupes, dev, resolve }: { coupes: File[] | null; dev: DevModel | null; resolve: (r: TerrainChoice | null) => void }) {
  const project = useProject((s) => s.project)
  const ctx = React.useMemo(() => ctxOf(project), [project])
  const c = useCoupes(coupes)
  const [F, setF] = React.useState(() => (dev ? defaultDevForm(dev) : {}))
  const set = (k: string, v: any) => setF((f) => ({ ...f, [k]: v }))
  const plan = React.useMemo(() => (dev ? buildDevPlan(dev, F, ctx) : []), [dev, F, ctx])
  const sum = React.useMemo(() => (dev ? summarizePlan(plan, ctx) : null), [dev, plan, ctx])
  const showC = !!(coupes?.length || c.rows || c.busy)
  // un seul réglage « créer les sondages absents » pour les coupes et les essais
  React.useEffect(() => { if (dev && showC) setF((f) => ({ ...f, cr: c.create })) }, [c.create, showC, dev])
  const nC = c.rows ? c.nApply : 0, nE = sum?.canImport ? sum.n : 0
  const label = [nC ? `${nC} coupe(s)` : '', nE ? `${nE} essai(s)` : sum?.nCalE ? 'les calibrages' : ''].filter(Boolean).join(' et ')
  const submit = () => { if (dev && +F.cj > 0) calJoursSet(+F.cj); resolve({ coupes: nC ? { rows: c.rows!, create: c.create } : null, dev: dev && sum?.canImport ? F : null }) }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) resolve(null) }}>
      <DialogContent className="max-h-[94vh] max-w-[min(1100px,96vw)] overflow-y-auto">
        <DialogHeader><DialogTitle>Importer des sondages et essais</DialogTitle><DialogDescription>Vérifiez l’aperçu des coupes et des essais, puis validez : tout est importé d’un bloc (un seul Ctrl+Z pour annuler). Une capture d’un tableau de couches peut être collée ici (Ctrl+V).</DialogDescription></DialogHeader>
        {showC && <Section title="Coupes (strates)" sub="couches, outil, position, niveaux d’eau, échantillons, taux de carottage"><CoupesSection c={c} /></Section>}
        {dev && sum && <Section title="Essais" sub="relevés d’appareil : pressiomètre, paramètres de forage et étalonnages, pénétromètre…"><DevSection M={dev} F={F} set={set} plan={plan} sum={sum} ctx={ctx} crShared={showC} /></Section>}
        <DialogFooter><Button variant="outline" onClick={() => resolve(null)}>Annuler</Button><Button disabled={!label} onClick={submit}>{label ? `Importer ${label}` : 'Rien à importer'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- aperçu « Laboratoire » : PV + analyses chimiques ---------- */
function LaboDialog({ lab, chem, resolve }: { lab: LabModel | null; chem: ChemModel | null; resolve: (r: LaboChoice | null) => void }) {
  const project = useProject((s) => s.project)
  const [F, setF] = React.useState(() => (lab ? defaultLabForm(lab) : {}))
  const set = (k: string, v: any) => setF((f) => ({ ...f, [k]: v }))
  const plan = React.useMemo(() => (lab ? buildLabPlan(lab, F, project) : []), [lab, F, project])
  const sum = lab ? summarizeLabPlan(plan) : null
  const [cm, setCm] = React.useState(chem)
  const nL = sum?.n ?? 0, nC = cm ? chemToTake(cm.rows).length : 0
  const label = [nL ? `${nL} essai(s) de laboratoire` : '', nC ? `${nC} analyse(s) chimique(s)` : ''].filter(Boolean).join(' et ')
  return (
    <Dialog open onOpenChange={(o) => { if (!o) resolve(null) }}>
      <DialogContent className="max-h-[94vh] max-w-[min(1180px,96vw)] overflow-y-auto">
        <DialogHeader><DialogTitle>Importer des rapports de laboratoire (PDF)</DialogTitle><DialogDescription>PV d’essais (valeurs recalculées par l’application et comparées au PV) et analyses chimiques d’agressivité (classe XA selon la NF EN 206). Tout est importé d’un bloc (un seul Ctrl+Z pour annuler).</DialogDescription></DialogHeader>
        {lab && sum && <Section title="PV de laboratoire" sub="identification, mécanique"><LabSection M={lab} F={F} set={set} plan={plan} sum={sum} /></Section>}
        {cm && <Section title="Analyses chimiques" sub="agressivité des sols et des eaux vis-à-vis du béton"><ChemSection m={cm} sondages={project.sondages} onRows={(rows) => setCm({ ...cm, rows })} /></Section>}
        <DialogFooter><Button variant="outline" onClick={() => resolve(null)}>Annuler</Button><Button disabled={!label} onClick={() => resolve({ lab: lab && nL ? F : null, chem: cm && nC ? cm.rows : null })}>{label ? `Importer ${label}` : 'Rien à importer'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const TAG: Record<string, string> = { new: 'Nouveau', rep: 'Remplacé', ign: 'Ignoré' }
const TAG_CLS: Record<string, string> = { new: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', rep: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', ign: 'bg-muted text-muted-foreground' }
const Tag = ({ s }: { s: string }) => <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', TAG_CLS[s])}>{TAG[s]}</span>
const Chip = ({ children, cls }: { children: React.ReactNode; cls?: string }) => <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', cls ?? 'bg-muted')}>{children}</span>
const fieldCls = 'h-8 rounded-md border bg-background px-2 text-sm'
const LVL: Record<string, [string, string]> = { err: ['Erreur', 'text-destructive'], warn: ['Attention', 'text-amber-700 dark:text-amber-300'], info: ['Info', 'text-muted-foreground'] }
function Checks({ cks, status }: { cks: { l: string; t: string }[]; status: string }) {
  if (!cks.length) return status === 'ign' ? null : <span className="text-xs text-emerald-700 dark:text-emerald-300">OK</span>
  return <>{cks.map((k, i) => <div key={i} className={cn('text-xs', LVL[k.l][1])}>{LVL[k.l][0]} : {k.t}</div>)}</>
}
const Why = ({ children }: { children?: React.ReactNode }) => (children ? <div className="text-xs text-muted-foreground">{children}</div> : null)
const GroupHead = ({ cols, children }: { cols: number; children: React.ReactNode }) => <tr className="bg-muted/50"><td colSpan={cols} className="space-y-2 px-3 py-2">{children}</td></tr>
const Th = ({ children }: { children: React.ReactNode }) => <th className="whitespace-nowrap px-2 py-1.5 text-left text-xs font-medium text-muted-foreground">{children}</th>

/* ---------- relevés d'appareils ---------- */
function DevSection({ M, F, set, plan, sum, ctx, crShared }: { M: DevModel; F: Record<string, any>; set: (k: string, v: any) => void; plan: any[]; sum: ReturnType<typeof summarizePlan>; ctx: ReturnType<typeof ctxOf>; crShared?: boolean }) {
  const by = new Map(plan.map((en) => [en.id, en]))
  const sondeOf = (v: string) => ctx.sondes.find((s) => s.id === v)
  const sondeTag = (v: string) => {
    if (!v) return '—'
    const s = sondeOf(v)
    if (s) return <><Chip cls="bg-sky-500/15">existante</Chip> {s.nom}</>
    if (v.startsWith('cal:') || v.startsWith('ser:')) return <><Chip cls="bg-emerald-500/15">nouvelle</Chip> Sonde {v.slice(4)}</>
    const l = M.lims[+v.slice(4)]
    return l ? <><Chip cls="bg-emerald-500/15">nouvelle</Chip> PRESSIOLIM {l.serial} · {dateFr(dateMs(l.date))}</> : '—'
  }
  const SondeSelect = ({ name }: { name: string }) => (
    <select className={cn(fieldCls, 'min-w-0 max-w-full')} value={F[name]} onChange={(e) => set(name, e.target.value)}>
      {[...new Set(M.opts.map((o) => o.g))].map((g) => <optgroup key={g} label={g}>{M.opts.filter((o) => o.g === g).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</optgroup>)}
    </select>
  )
  const row = (id: string) => {
    const en = by.get(id)
    if (!en) return null
    const bornes = en.status === 'ign' || en.kind !== 'e' ? '—' : en.status === 'new' ? 'automatiques' : en.same ? (en.man ? <Chip cls="bg-sky-500/15">manuelles conservées</Chip> : 'automatiques') : en.man ? <Chip cls="bg-amber-500/15">remises en automatique</Chip> : 'automatiques'
    const dt = en.date ? (dateFr(dateMs(en.date)) !== '–' ? dateFr(dateMs(en.date)) : en.date) : '—'
    return (
      <tr key={id} className={cn('border-t align-top', en.status === 'ign' && 'opacity-60')}>
        <td className="px-2 py-1.5"><Tag s={en.status} /><Why>{en.note}</Why></td>
        <td className="px-2 py-1.5">{en.kind === 'c' ? <i>Calibrage de sonde</i> : en.kind === 'f' ? <>{en.nm || '—'}<Why>{en.label}</Why></> : en.nm || '—'}</td>
        <td className="px-2 py-1.5 tabular-nums">{en.kind === 'e' ? (ok(en.z) && en.z > 0 ? fx(en.z, 2) : '—') : '—'}</td>
        <td className="px-2 py-1.5">{dt}</td>
        <td className="px-2 py-1.5 tabular-nums">{en.np != null ? en.np : '—'}</td>
        <td className="px-2 py-1.5">{en.kind === 'c' || (en.kind === 'e' && !en.csv) ? sondeTag(en.v) : '—'}</td>
        <td className="px-2 py-1.5">{bornes}</td>
        <td className="px-2 py-1.5"><Checks cks={en.cks} status={en.status} /></td>
      </tr>
    )
  }
  return (
    <>
        <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
          <Chip cls={TAG_CLS.new}>{sum.nNew} nouveau(x)</Chip><Chip cls={TAG_CLS.rep}>{sum.nRep} remplacé(s)</Chip><Chip cls={TAG_CLS.ign}>{sum.nIgn} ignoré(s)</Chip>
          {sum.keep ? <Chip cls="bg-sky-500/15">bornes manuelles conservées : {sum.keep}</Chip> : null}
          {sum.nCalE ? <Chip>{sum.nCalE} calibrage(s)</Chip> : null}{sum.newSondes ? <Chip>{sum.newSondes} sonde(s) créée(s)</Chip> : null}
          {sum.err ? <span className="text-xs text-destructive">{sum.err} erreur(s)</span> : null}{sum.warn ? <span className="text-xs text-amber-700 dark:text-amber-300">{sum.warn} avertissement(s)</span> : null}
        </div>
        {M.warn.length > 0 && <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">{M.warn.map((w, i) => <div key={i}>{w}</div>)}</div>}
        <div className="max-h-[40vh] overflow-auto rounded-md border">
          <table className="w-full text-sm" onKeyDown={(e) => gridKeyDown(e)}>
            <thead className="sticky top-0 bg-background"><tr><Th>Statut</Th><Th>Sondage</Th><Th>Prof. (m)</Th><Th>Date</Th><Th>Paliers</Th><Th>Sonde utilisée</Th><Th>Bornes</Th><Th>Contrôles</Th></tr></thead>
            <tbody>
              {M.G.map((g, gi) => {
                if (g.t === 'p0') return <GroupHead key={gi} cols={8}><div><b>{g.p.fname}</b> <span className="text-xs text-muted-foreground">{g.p.cals.length} étalonnage(s) (tube / air) sans essai : ils alimentent la liste des sondes.</span></div></GroupHead>
                if (g.t === 'p') {
                  const v = F['so_p' + g.j], s = v && sondeOf(v)
                  const noDate = s && !s.calDate && ((s.cal && s.cal.rows) || []).length && !M.lims.some((l, i) => l.sect === 'volume_loss' && F['so_l' + i] === v)
                  return (
                    <React.Fragment key={gi}>
                      <GroupHead cols={8}>
                        <div><b>Pressiomètre · {g.p.fname}</b> <span className="text-xs text-muted-foreground">{g.p.tests.length} essai(s) · série {g.ser}</span></div>
                        <div className="flex flex-wrap gap-3">
                          <label className="flex items-center gap-2 text-xs">Sondage<input className={cn(fieldCls, 'w-36')} value={F['sd_p' + g.j]} onChange={(e) => set('sd_p' + g.j, e.target.value)} /></label>
                          <label className="flex min-w-0 items-center gap-2 text-xs">Sonde utilisée<SondeSelect name={'so_p' + g.j} /></label>
                        </div>
                        {noDate ? <div className="text-xs text-muted-foreground">Date de calibrage de cette sonde inconnue : l’ancienneté du calibrage n’est pas contrôlée.</div> : null}
                      </GroupHead>
                      {g.p.tests.map((_: unknown, n: number) => row('p' + g.j + '.' + n))}
                    </React.Fragment>
                  )
                }
                if (g.t === 'l') {
                  const l = g.l, pl = l.sect === 'pressure_loss'
                  return (
                    <React.Fragment key={gi}>
                      <GroupHead cols={8}>
                        <div><b>Fichier {M.xt(l.fname)} · {l.fname}</b> <span className="text-xs text-muted-foreground">{l.cu || 'PRESSIOLIM'} série {l.serial} · {l.date}</span></div>
                        <div className="text-xs text-muted-foreground">{pl ? 'Perte de pression de la membrane (gonflage à l’air libre) : alimente l’étalonnage « air » de la sonde.' : `Perte de volume (tube de calibrage) : alimente le calibrage (a, Vp) de la sonde, avec la géométrie de la fiche (cellule ${fx(l.fiche.dc, 0)} × ${fx(l.fiche.lc, 0)} mm, cylindre ${fx(l.fiche.di, 0)} mm, perte de membrane ${fx(l.fiche.pmBar, 2)} bar).`}</div>
                        <label className="flex min-w-0 items-center gap-2 text-xs">Sonde à calibrer<SondeSelect name={'so_l' + g.i} /></label>
                      </GroupHead>
                      {row('l' + g.i + '.0')}
                    </React.Fragment>
                  )
                }
                if (g.t === 'f') {
                  const q = g.q, zEnd = q.rows.length ? q.rows[q.rows.length - 1].z : 0, dp = !q.rows.length && !!q.pdg?.length
                  return (
                    <React.Fragment key={gi}>
                      <GroupHead cols={8}>
                        {dp ? <div><b>Pénétromètre dynamique · {q.fname}</b> <span className="text-xs text-muted-foreground">{q.pdg!.length} mesures de Nd10 de {fx(q.pdg![0].z, 2)} à {fx(q.pdg![q.pdg!.length - 1].z, 2)} m{q.date ? ' · ' + q.date : ''}</span></div>
                          : <div><b>{q.rows.length ? 'Paramètres de forage' : 'En-tête de sondage'} · {q.fname}</b> <span className="text-xs text-muted-foreground">{q.rows.length ? `${q.rows.length} mesures de ${fx(q.rows[0].z, 2)} à ${fx(zEnd, 2)} m` : 'sans mesure'}{q.date ? ' · ' + q.date : ''}</span></div>}
                        <div className="flex flex-wrap gap-3">
                          {!dp && <label className="flex items-center gap-2 text-xs">Nature de l’enregistrement
                            <select className={fieldCls} value={F['ro_f' + g.k]} onChange={(e) => set('ro_f' + g.k, e.target.value)}><option value="ess">Forage (essai)</option><option value="d">Étalonnage de début de forage</option><option value="f">Étalonnage de fin de forage</option></select>
                          </label>}
                          <label className="flex items-center gap-2 text-xs">Sondage<input className={cn(fieldCls, 'w-36')} value={F['sd_f' + g.k]} onChange={(e) => set('sd_f' + g.k, e.target.value)} /></label>
                        </div>
                      </GroupHead>
                      {row('f' + g.k + '.0')}
                    </React.Fragment>
                  )
                }
                return (
                  <React.Fragment key={gi}>
                    <GroupHead cols={8}><div><b>Relevés CSV</b> <span className="text-xs text-muted-foreground">{M.csvG.length} série(s) · unité MPa</span></div></GroupHead>
                    {M.csvG.map((_, n) => row('c0.' + n))}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {!crShared && <label className="flex items-center gap-2"><input type="checkbox" checked={!!F.cr} onChange={(e) => set('cr', e.target.checked)} /> Créer les sondages inconnus</label>}
          <label className="flex items-center gap-2">Alerte si le calibrage précède l’essai de plus de <input type="number" min={1} step={1} className={cn(fieldCls, 'w-16')} value={F.cj} onChange={(e) => set('cj', e.target.value)} /> jours</label>
        </div>
    </>
  )
}

/* ---------- PV de laboratoire ---------- */
/** Libellés des valeurs lues dans les PV (clés de pvLu / ovr) et format à la française */
const PV_LAB: Record<string, string> = { lmax: 'Lmax', cu: 'Cu', cc: 'Cc', d10: 'D10', d30: 'D30', d60: 'D60', ip: 'IP', wn: 'wn', ic: 'Ic', wR: 'wR', cp: "c'p", phip: "φ'p", cf: "c'f", phif: "φ'f", sv0: "σ'v0", vit: 'vitesse', i25: 'I(2,5)', i50: 'I(5)', rhod: 'ρd', wConf: 'w de confection', mode: 'compactage', c: "c'", phi: "φ'" }
const pvLab = (k: string) => PV_LAB[k] ?? k
const pvFmt = (v: unknown) => (typeof v === 'number' ? String(v).replace('.', ',') : String(v))
const OUT: Record<string, (o: any) => string> = { granulo: (o) => `< 80 µm ${fx(o.p80, 1)} % · D50 ${fx(o.d50, 3)} mm`, atterberg: (o) => `wL ${fx(o.wL, 1)} · wP ${fx(o.wP, 1)} · IP ${fx(o.IP, 1)}`, w: (o) => `w ${fx(o.w, 1)} %`, boite: (o) => `c' ${fx(o.c, 1)} kPa · φ' ${fx(o.phi, 1)}°`, cbr: (o) => ok(o.IPI) ? `IPI ${fx(o.IPI, 1)} %` : `CBR ${fx(o.CBR, 1)} %` }
function LabSection({ M, F, set, plan, sum }: { M: LabModel; F: Record<string, any>; set: (k: string, v: any) => void; plan: any[]; sum: ReturnType<typeof summarizeLabPlan> }) {
  const by = new Map(plan.map((en) => [en.id, en]))
  return (
    <>
        <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
          <Chip cls={TAG_CLS.new}>{sum.nNew} nouveau(x)</Chip><Chip cls={TAG_CLS.rep}>{sum.nRep} remplacé(s)</Chip><Chip cls={TAG_CLS.ign}>{sum.nIgn} ignoré(s)</Chip>
          {sum.err ? <span className="text-xs text-destructive">{sum.err} erreur(s)</span> : null}{sum.warn ? <span className="text-xs text-amber-700 dark:text-amber-300">{sum.warn} avertissement(s)</span> : null}
        </div>
        {M.bad.length > 0 && <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">Non reconnu : {M.bad.join(', ')}</div>}
        {M.unk.length > 0 && <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">Pages non reconnues, ignorées : {M.unk.join(' · ')}</div>}
        <div className="max-h-[40vh] overflow-auto rounded-md border">
          <table className="w-full text-sm" onKeyDown={(e) => gridKeyDown(e)}>
            <thead className="sticky top-0 bg-background"><tr><Th>Statut</Th><Th>Essai</Th><Th>Sondage</Th><Th>Prof. (m)</Th><Th>Lu dans le PV</Th><Th>Recalcul de l’application</Th><Th>Contrôles</Th></tr></thead>
            <tbody>
              {M.G.map((g, gi) => {
                const h = g.s.h, sg = g.cand.find((c) => c.suggest)?.suggest
                return (
                  <React.Fragment key={gi}>
                    <GroupHead cols={7}>
                      <div><b>{g.pv.fname}</b> <span className="text-xs text-muted-foreground">dossier {h.dossier} · réception {h.recep} · {h.chantier}{h.zEch ? ' · échantillon ' + h.zEch.map((v) => fx(v, 2)).join('–') + ' m' : ''}{h.zPrel ? ' · prélèvement ' + h.zPrel.map((v) => fx(v, 2)).join('–') + ' m' : ''}</span></div>
                      <div className="text-xs text-muted-foreground">{h.desc}</div>
                      <div className="flex flex-wrap gap-3">
                        <label className="flex items-center gap-2 text-xs">Sondage<input className={cn(fieldCls, 'w-36')} value={F['sd_' + gi]} onChange={(e) => set('sd_' + gi, e.target.value)} /></label>
                        <label className="flex items-center gap-2 text-xs">Profondeur retenue (m) : milieu du prélèvement<input className={cn(fieldCls, 'w-24')} inputMode="decimal" value={F['z_' + gi]} onChange={(e) => set('z_' + gi, e.target.value)} /></label>
                      </div>
                      {sg ? <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={!!F['exc_' + gi]} onChange={(e) => set('exc_' + gi, e.target.checked)} /> Reprendre l’exclusion déduite du PV : éprouvette σ’ = {sg.sn.map((v) => fx(v, 0)).join(', ')} kPa, avec le motif « {sg.motif} »</label> : null}
                    </GroupHead>
                    {g.cand.map((c, n) => {
                      const en = by.get(gi + '.' + n)
                      if (!en) return null
                      return (
                        <tr key={n} className={cn('border-t align-top', en.status === 'ign' && 'opacity-60')}>
                          <td className="px-2 py-1.5"><Tag s={en.status} /><Why>{en.note}</Why></td>
                          <td className="px-2 py-1.5">{en.c.label}</td>
                          <td className="px-2 py-1.5">{en.nm || '—'}{en.status !== 'ign' && !en.sd ? <> <Chip cls="bg-emerald-500/15">à créer</Chip></> : null}</td>
                          <td className="px-2 py-1.5 tabular-nums">{ok(en.z) && en.z > 0 ? fx(en.z, 2) : '—'}</td>
                          <td className="px-2 py-1.5 text-xs">{c.lu || '—'}{(() => { const L = en.c.pvLu ?? {}, ks = Object.keys(L), o = Object.keys(en.ovr ?? {}); return ks.length || o.length ? <div className="mt-0.5 text-muted-foreground">Lu dans le PV : {[...ks.map((k) => `${pvLab(k)} ${pvFmt(L[k])}`), ...o.map((k) => `${pvLab(k)} ${pvFmt(en.ovr[k])} (retenue)`)].join(' · ')}</div> : null })()}</td>
                          <td className="px-2 py-1.5 text-xs">{en.out && Object.keys(en.out).length && OUT[en.c.key] ? OUT[en.c.key](en.out) : '—'}</td>
                          <td className="px-2 py-1.5"><Checks cks={en.cks} status={en.status} /></td>
                        </tr>
                      )
                    })}
                    {!g.cand.length && <tr className="border-t opacity-60"><td colSpan={7} className="px-2 py-1.5">Aucun essai exploitable dans ce PV (types lus : {[...new Set(g.s.kinds)].join(', ')}).</td></tr>}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!F.cr} onChange={(e) => set('cr', e.target.checked)} /> Créer les sondages inconnus</label>
    </>
  )
}
