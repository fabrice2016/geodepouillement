import * as React from 'react'
import { AlertTriangle, ClipboardPaste, Info, Copy, Droplets, FileUp, Plus, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { DateInput, EmptyState, Field, NumInput, PageHeader, RefBadge, TextInput } from '@/components/common'
import { confirm } from '@/components/confirm'
import { XYChart } from '@/features/raw/charts'
import { uid } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import {
  EAU_TYPE, EAU_TYPES, blankEssai, chargeVariable, fmtKe, kClasse, kMmH, lefranc, lugeon, mariotte, piezo, resultat, syncEauMesures, unitsOf, zOf,
  type EauType, type EssaiEau,
  CALC_DEF,
} from '@/core/eau'
import { readEauBooksEx, type Book, type EssaiLu } from '@/core/eauImport'
import { parseNum } from '@/lib/io'
import { cn, fmtNum } from '@/lib/utils'
import { useProject } from '@/store/project'

const C1 = '#2563eb', C2 = '#dc2626', C3 = '#059669', CS = '#65a30d'

/** k en puissance de 10 lisible : 2,48·10⁻⁵ */
function KVal({ v, d = 2, className }: { v: number | null | undefined; d?: number; className?: string }) {
  if (v === null || v === undefined || !isFinite(v)) return <span className={className}>—</span>
  const [m, e] = v.toExponential(d).split('e')
  return <span className={cn('tabular-nums', className)}>{m.replace('.', ',')}·10<sup>{String(+e)}</sup></span>
}

const nomSd = (p: Project, e: EssaiEau) => p.sondages.find((s) => s.id === e.sdId)?.name ?? e.sdNom ?? '—'
const lithAt = (p: Project, sd: Sondage | undefined, z: number | null) => {
  if (!sd || z === null) return ''
  const t = sd.strata.find((q) => z >= q.top - 1e-9 && z <= q.base + 1e-9) ?? sd.strata.filter((q) => z >= q.top).pop()
  return p.layers.find((l) => l.id === t?.layerId)?.name ?? ''
}
const cleNom = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_\-.]/g, '').toLowerCase()

/** Modification d'un essai, annulable (Ctrl+Z) ; les résultats sont reportés dans les Mesures */
function editE(id: string, fn: (e: EssaiEau) => void, merge?: string) {
  useProject.getState().edit((d) => {
    const e = d.eau?.find((x) => x.id === id)
    if (!e) return
    fn(e as EssaiEau)
    syncEauMesures(d as unknown as Parameters<typeof syncEauMesures>[0])
  }, merge ? { merge: id + merge } : undefined)
}

/** Lecture d'un collage (Excel, CSV) : deux colonnes numériques par ligne, virgule décimale acceptée */
export function parsePaste(txt: string): [number, number][] {
  const out: [number, number][] = []
  for (const line of txt.split(/\r?\n/)) {
    const cells = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : line.trim().split(/\s+/)
    const nums = cells.map((c) => parseNum(c.trim())).filter((v): v is number => v !== null)
    if (nums.length >= 2) out.push([nums[0], nums[1]])
  }
  return out
}

export function EauPage() {
  const project = useProject((s) => s.project)
  const list = project.eau ?? []
  const [selId, setSel] = React.useState<string | null>(null)
  const sel = list.find((e) => e.id === selId) ?? list[0] ?? null
  const fileRef = React.useRef<HTMLInputElement>(null)

  const ajouter = (type: EauType) => {
    const id = uid('E')
    const sd = project.sondages.find((s) => s.id === project.activeId) ?? null
    useProject.getState().edit((d) => { (d.eau ??= []).push(blankEssai(type, id, sd?.id ?? null)) })
    setSel(id)
    toast.success(`${EAU_TYPE[type].label} ajouté${sd ? ` au sondage ${sd.name}` : ''}`)
  }

  const importer = async (files: FileList | null) => {
    if (!files?.length) return
    const XLSX = await import('xlsx')
    const lus: { e: EssaiLu; f: string }[] = [], rejet: string[] = [], ecarts: string[] = []
    for (const f of Array.from(files)) {
      try {
        const b = XLSX.read(await f.arrayBuffer()) as unknown as Book
        const { essais: es, ignores } = readEauBooksEx(b)
        ignores.forEach((m) => ecarts.push(`${f.name} : ${m}`))
        if (es.length) es.forEach((e) => lus.push({ e, f: f.name })); else rejet.push(f.name)
      } catch { rejet.push(f.name) }
    }
    if (fileRef.current) fileRef.current.value = ''
    if (!lus.length) { toast.error('Aucune fiche d’essai d’eau reconnue', { description: [rejet.join(', '), ...ecarts].filter(Boolean).join(' · '), duration: 15000 }); return }
    const ids: string[] = []
    let rattache = 0
    useProject.getState().edit((d) => {
      d.eau ??= []
      for (const { e } of lus) {
        if (!e) continue
        const sd = e.sdNom ? d.sondages.find((s) => cleNom(s.name) === cleNom(e.sdNom!)) : undefined
        if (sd) rattache++
        const id = uid('E'); ids.push(id)
        d.eau.push({ ...e, id, sdId: sd?.id ?? null, ...(sd ? { sdNom: undefined } : {}) } as EssaiEau)
      }
      syncEauMesures(d as unknown as Parameters<typeof syncEauMesures>[0])
    })
    setSel(ids[0] ?? null)
    const n = lus.length
    toast.success(`${n} essai${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}`, { description: [`${rattache} rattaché(s) à un sondage du projet.`, rejet.length ? `Non reconnu(s) : ${rejet.join(', ')}.` : '', ecarts.length ? `Non importé(s) : ${ecarts.join(' ; ')}.` : '', 'Les interprétations faites à l’import sont rappelées dans chaque essai. Ctrl+Z pour annuler.'].filter(Boolean).join(' '), duration: ecarts.length ? 20000 : 6000 })
  }

  const actions = (
    <>
      {list.some((e) => e.type !== 'piezo') && <Button variant="outline" onClick={() => copyRecap(project, list)}><Copy /> Copier pour Word</Button>}
      <Button variant="outline" onClick={() => fileRef.current?.click()}><FileUp /> Importer des fiches Excel</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button><Plus /> Nouvel essai</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuLabel>Type d’essai</DropdownMenuLabel>
          {EAU_TYPES.map((t) => (
            <DropdownMenuItem key={t.type} onSelect={() => ajouter(t.type)} className="flex-col items-start gap-0.5">
              <span className="font-medium">{t.label}</span><span className="text-xs text-muted-foreground">{t.hint}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )

  return (
    <div className="space-y-4 p-3">
      <PageHeader title="Essais d’eau" description="Dépouillement des essais de perméabilité in situ : Porchet à niveau variable (forage ou fouille), Matsuo en fouille avec enregistreur, charge constante au tube gradué, Lefranc à débit constant (NF EN ISO 22282-2), Lugeon, et suivi piézométrique. Les fiches Excel internes sont lues directement ; le coefficient k retenu est reporté dans les Mesures du sondage (profils, synthèse par couche)." actions={actions} />
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.xlsm,.xlsb" multiple className="hidden" onChange={(e) => void importer(e.target.files)} />
      {!list.length ? (
        <EmptyState icon={<Droplets />} title="Aucun essai d’eau" description="Importez vos fiches Excel (Matsuo avec enregistreur, PV Porchet MOD_CTS_TEC_079 / 080, débit constant NF EN ISO 22282-2), ou créez un essai et saisissez ou collez les relevés depuis Excel.">
          <Button onClick={() => fileRef.current?.click()}><FileUp /> Importer des fiches Excel</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline"><Plus /> Nouvel essai</Button></DropdownMenuTrigger>
            <DropdownMenuContent>{EAU_TYPES.map((t) => <DropdownMenuItem key={t.type} onSelect={() => ajouter(t.type)}>{t.label}</DropdownMenuItem>)}</DropdownMenuContent>
          </DropdownMenu>
        </EmptyState>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[16rem_minmax(0,1fr)]">
            <ListeEssais project={project} list={list} sel={sel?.id ?? null} onSel={setSel} />
            {sel && <Editeur key={sel.id} project={project} e={sel} onDelete={() => setSel(null)} />}
          </div>
          <Recap project={project} list={list} sel={sel?.id ?? null} onSel={setSel} />
        </>
      )}
    </div>
  )
}

/* ───────────── Liste ───────────── */

function ListeEssais({ project, list, sel, onSel }: { project: Project; list: EssaiEau[]; sel: string | null; onSel: (id: string) => void }) {
  const groupes = React.useMemo(() => {
    const m = new Map<string, EssaiEau[]>()
    list.forEach((e) => { const k = nomSd(project, e); m.set(k, [...(m.get(k) ?? []), e]) })
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }))
  }, [project, list])
  return (
    <nav aria-label="Essais d’eau" className="max-h-[calc(100vh-10rem)] space-y-3 overflow-y-auto rounded-xl border bg-card p-2 shadow-sm scroll-thin xl:sticky xl:top-2 xl:self-start">
      {groupes.map(([sd, es]) => (
        <div key={sd}>
          <div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{sd}</div>
          {es.map((e) => {
            const r = resultat(e), z = zOf(e)
            return (
              <button key={e.id} onClick={() => onSel(e.id)} aria-current={sel === e.id}
                className={cn('flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent', sel === e.id && 'bg-accent font-medium')}>
                <span className="min-w-0"><span className="block truncate">{EAU_TYPE[e.type].court}{e.nom ? ` · ${e.nom}` : ''}</span>
                  <span className="block text-xs text-muted-foreground">{z !== null ? `${fmtNum(z, 2)} m` : e.type === 'piezo' ? `${e.rel?.length ?? 0} relevé(s)` : 'profondeur ?'}</span></span>
                <span className="shrink-0 text-xs">{e.type === 'lugeon' ? (r.UL ? `${fmtNum(r.UL, 1)} UL` : '—') : e.type === 'piezo' ? '' : <KVal v={r.k} d={1} />}</span>
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

/* ───────────── Éditeur ───────────── */

type Param = { k: string; l: string; u?: string; d?: number }
type Opt = { k: string; l: string; def: string; items: [string, string][] }

function paramsOf(e: EssaiEau): { params: Param[]; opts: Opt[] } {
  const unit: Opt[] = [
    { k: 'tu', l: 'Unité de temps', def: unitsOf(e).tu, items: [['s', 'secondes'], ['min', 'minutes'], ['h', 'heures']] },
    { k: 'hu', l: 'Unité des lectures', def: unitsOf(e).hu, items: [['mm', 'mm'], ['cm', 'cm'], ['m', 'm']] },
  ]
  const lecture: Opt = { k: 'lecture', l: 'Lecture', def: 'h', items: [['h', 'hauteur d’eau au-dessus du fond'], ['prof', 'profondeur du niveau d’eau sous le TN']] }
  const calc: Opt = { k: 'calc', l: 'k retenu', def: CALC_DEF, items: [['moy', 'moyenne des k par intervalle (fiche)'], ['reg', 'régression ln(h + C) = f(t)'], ['t0', 'moyenne des k depuis T₀ sur [T₁ ; T₂]']] }
  const calcT0 = (e.opt.calc || calc.def) === 't0'
  const pT0: Param[] = [{ k: 'T0', l: calcT0 ? 'T₀ début de l’essai' : 'T₀ début de l’essai (méthode « depuis T₀ »)', u: unitsOf(e).tu }]
  switch (e.type) {
    case 'porchet': return {
      params: [{ k: 'P', l: 'Profondeur de l’essai', u: 'm' }, ...(e.opt.forme === 'rect' ? [{ k: 'l', l: 'Largeur', u: 'cm', d: 1 }, { k: 'L', l: 'Longueur', u: 'cm', d: 1 }] : [{ k: 'D', l: 'Diamètre', u: 'cm', d: 1 }]), { k: 'sat', l: 'Temps de saturation', u: 'min', d: 0 }, ...pT0],
      opts: [{ k: 'forme', l: 'Forme', def: 'circ', items: [['circ', 'forage circulaire'], ['rect', 'fouille rectangulaire']] }, lecture, ...unit, calc],
    }
    case 'matsuo': return { params: [{ k: 'L', l: 'Longueur de la fouille', u: 'm' }, { k: 'l', l: 'Largeur de la fouille', u: 'm' }, { k: 'P', l: 'Profondeur de la fouille / TA', u: 'm' }, { k: 'sat', l: 'Temps de saturation', u: 'min', d: 0 }, { k: 'satDeb', l: 'Début de la saturation', u: unitsOf(e).tu }, { k: 'satFin', l: 'Fin de la saturation', u: unitsOf(e).tu }, ...pT0], opts: [lecture, ...unit, calc] }
    case 'mariotte': return { params: [{ k: 'P', l: 'Profondeur du forage', u: 'm' }, { k: 'D', l: 'Diamètre de la cavité D', u: 'mm', d: 0 }, { k: 'di', l: 'Diamètre intérieur du tube di', u: 'mm', d: 1 }, { k: 'H', l: 'Hauteur d’eau dans la cavité H', u: 'cm', d: 1 }], opts: [] }
    case 'lefranc': return {
      params: [{ k: 'Ht', l: 'Hauteur du tube Ht', u: 'm' }, { k: 'Hc', l: 'Profondeur de la cavité / TN Hc', u: 'm' }, { k: 'D', l: 'Diamètre de la cavité D', u: 'mm', d: 0 }, { k: 'L', l: 'Longueur de la cavité L', u: 'm' }, { k: 'gam', l: 'Gamelle IDF (1 à 7)', d: 0 }, { k: 'bou', l: 'Bouchon (1 à 6)', d: 0 }, { k: 'Q', l: 'ou débit Q (sans gamelle)', u: 'l/h', d: 0 }],
      opts: [{ k: 'kRet', l: 'k retenu', def: '', items: [['', 'automatique'], ['desc', 'phase de descente'], ['inj', 'phase d’injection'], ['perm', 'régime permanent']] }],
    }
    case 'lugeon': return {
      params: [{ k: 'z1', l: 'Toit de la passe', u: 'm' }, { k: 'z2', l: 'Base de la passe', u: 'm' }, { k: 'hm', l: 'Hauteur du manomètre / TN', u: 'm' }, { k: 'zw', l: 'Profondeur de la nappe (vide si absente)', u: 'm' }, { k: 'pdc', l: 'Pertes de charge', u: 'bar' }],
      opts: [{ k: 'ulRet', l: 'UL retenu', def: '', items: [['', 'selon le régime (Houlsby)'], ['moy', 'moyenne des paliers'], ['max', 'maximum'], ['min', 'minimum']] }],
    }
    case 'piezo': return { params: [{ k: 'capot', l: 'Hauteur du repère au-dessus du TN', u: 'm' }], opts: [] }
  }
}

function Editeur({ project, e, onDelete }: { project: Project; e: EssaiEau; onDelete: () => void }) {
  const sd = project.sondages.find((s) => s.id === e.sdId)
  const z = zOf(e)
  const lithAuto = lithAt(project, sd, z)
  const r = React.useMemo(() => resultat(e), [e])
  const { params, opts } = paramsOf(e)
  const t = EAU_TYPE[e.type]
  const SANS = '__sans__'
  const res = e.type !== 'piezo' ? <Resultat e={e} k={r.k} UL={r.UL} methode={r.methode} warn={r.warn} /> : null

  const supprimer = async () => {
    if (!(await confirm('Supprimer cet essai ?', 'Les relevés et la valeur reportée dans les Mesures seront supprimés (annulable avec Ctrl+Z).', { action: 'Supprimer', danger: true }))) return
    useProject.getState().edit((d) => {
      const e0 = d.eau?.find((x) => x.id === e.id)
      if (e0) e0.report = false
      syncEauMesures(d as unknown as Parameters<typeof syncEauMesures>[0])
      d.eau = d.eau?.filter((x) => x.id !== e.id)
      if (!d.eau?.length) delete d.eau
    })
    onDelete()
  }
  const creerSondage = () => {
    const nom = e.sdNom?.trim(); if (!nom) return
    const id = uid('S')
    useProject.getState().edit((d) => {
      d.sondages.push({ id, name: nom, strata: [], data: {} })
      const x = d.eau?.find((q) => q.id === e.id); if (x) { x.sdId = id; delete x.sdNom }
      syncEauMesures(d as unknown as Parameters<typeof syncEauMesures>[0])
    })
    toast.success(`Sondage ${nom} créé et rattaché`)
  }

  return (
    <div className="min-w-0 space-y-4">
      <section className="rounded-xl border bg-card p-3 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-sm font-semibold">{t.label}</h2>
          {e.type !== 'piezo' && <label className="flex items-center gap-2 text-xs text-muted-foreground"><Checkbox checked={e.report !== false} onCheckedChange={(v) => editE(e.id, (x) => { x.report = !!v })} />
            {e.type === 'lugeon' ? 'Reporter UL dans les Mesures' : 'Reporter k dans les Mesures'}{t.key ? ` (essai « ${t.key === 'nasberg' ? 'Nasberg / Porchet' : t.key === 'matsuo' ? 'Matsuo' : t.key === 'lefranc' ? 'Lefranc' : 'Lugeon'} »)` : ''}</label>}
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={supprimer}><Trash2 /> Supprimer</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Sondage">
            <Select value={e.sdId ?? SANS} onValueChange={(v) => editE(e.id, (x) => { x.sdId = v === SANS ? null : v; if (v !== SANS) delete x.sdNom })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SANS}>{e.sdNom ? `Non rattaché (${e.sdNom})` : 'Non rattaché'}</SelectItem>
                {project.sondages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Désignation (passe, n° d’essai)"><TextInput className="border-input" value={e.nom ?? ''} onCommit={(v) => editE(e.id, (x) => { x.nom = v.trim() || undefined })} placeholder="Essai 1" /></Field>
          <Field label="Date d’essai"><DateInput className="h-8" value={e.date} onChange={(v) => editE(e.id, (x) => { x.date = v })} /></Field>
          <Field label="Opérateur"><TextInput className="border-input" value={e.operateur ?? ''} onCommit={(v) => editE(e.id, (x) => { x.operateur = v.trim() || undefined })} /></Field>
          <Field label="Lithologie au droit de l’essai" className="sm:col-span-2" hint={lithAuto && !e.lith ? `Couche du sondage à ${fmtNum(z, 2)} m : ${lithAuto}` : undefined}>
            <TextInput className="border-input" value={e.lith ?? ''} placeholder={lithAuto || 'Nature du sol'} onCommit={(v) => editE(e.id, (x) => { x.lith = v.trim() || undefined })} />
          </Field>
          <Field label="Remarque" className="sm:col-span-2"><TextInput className="border-input" value={e.remarque ?? ''} onCommit={(v) => editE(e.id, (x) => { x.remarque = v.trim() || undefined })} /></Field>
        </div>
        {!e.sdId && e.sdNom && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4" /> Le sondage « {e.sdNom} » de la fiche n’existe pas dans le projet : la valeur n’est pas reportée dans les Mesures.
            <Button size="xs" variant="outline" className="ml-auto" onClick={creerSondage}><UserPlus /> Créer le sondage {e.sdNom}</Button>
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card p-3 shadow-sm">
        <h3 className="mb-2 text-sm font-semibold">Dispositif et paramètres</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {params.map((p) => (
            <Field key={p.k} label={`${p.l}${p.u ? ` (${p.u})` : ''}`}>
              <NumInput className="border-input text-left" value={e.g[p.k] ?? null} decimals={p.d ?? 2} placeholder={p.k === 'T0' && r.T0 != null && e.pts.length ? `${fmtNum(r.T0, 2)} (auto)` : undefined} onCommit={(v) => editE(e.id, (x) => { x.g[p.k] = v })} />
            </Field>
          ))}
          {opts.map((o) => (
            <Field key={o.k} label={o.l}>
              <Select value={(e.opt[o.k] ?? o.def) || ' '} onValueChange={(v) => editE(e.id, (x) => { if (v.trim()) x.opt[o.k] = v; else delete x.opt[o.k]; if (o.k === 'tu' || o.k === 'forme') x.win = null })}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>{o.items.map(([v, l]) => <SelectItem key={v || 'auto'} value={v || ' '}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ))}
          {(e.type === 'porchet' || e.type === 'matsuo' || e.type === 'mariotte') && r.win && <WinFields e={e} k="win" w={r.win} a={e.type === 'porchet' || e.type === 'matsuo' ? 'T₁ début de l’intervalle' : 't₁ début de l’intervalle'} b={e.type === 'porchet' || e.type === 'matsuo' ? 'T₂ fin de l’intervalle' : 't₂ fin de l’intervalle'} u={e.type === 'mariotte' ? 'min' : unitsOf(e).tu} />}
          {e.type === 'lefranc' && r.win && <WinFields e={e} k="win" w={r.win} a="Injection : t₁" b="Injection : t₂" u="min" />}
          {e.type === 'lefranc' && r.win2 && (e.pts2?.length ?? 0) > 0 && <WinFields e={e} k="win2" w={r.win2} a="Descente : t₁" b="Descente : t₂" u="min" />}
          {e.type === 'piezo' && <Field label="Cote du TN (NGF, sondage)"><div className="flex h-8 items-center px-2 text-sm tabular-nums">{sd?.zt !== undefined ? fmtNum(sd.zt, 2) : <span className="text-muted-foreground">à renseigner sur le sondage</span>}</div></Field>}
        </div>
        {(r.auto.length > 0 || (e.imp?.length ?? 0) > 0) && (
          <div className="mt-3 grid gap-2 text-[11px] leading-snug md:grid-cols-2">
            {r.auto.length > 0 && <div className="rounded-md bg-sky-500/10 px-2.5 py-1.5 text-sky-900 dark:text-sky-200">
              <div className="mb-0.5 font-semibold">Choix automatiques (saisissez la valeur pour les remplacer)</div>
              <ul className="space-y-0.5">{r.auto.map((w) => <li key={w} className="flex gap-1.5"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</li>)}</ul>
            </div>}
            {(e.imp?.length ?? 0) > 0 && <div className="rounded-md bg-muted px-2.5 py-1.5">
              <div className="mb-0.5 flex items-center gap-2 font-semibold">Interprétation à l’import <button type="button" className="ml-auto font-normal text-muted-foreground underline-offset-2 hover:underline" onClick={() => editE(e.id, (x) => { delete x.imp })}>Masquer (vérifié)</button></div>
              <ul className="space-y-0.5">{e.imp!.map((w) => <li key={w} className="flex gap-1.5"><FileUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />{w}</li>)}</ul>
            </div>}
          </div>
        )}
      </section>

      {e.type === 'porchet' || e.type === 'matsuo' ? <CorpsChargeVar e={e} res={res} />
        : e.type === 'mariotte' ? <CorpsMariotte e={e} res={res} />
        : e.type === 'lefranc' ? <CorpsLefranc e={e} res={res} />
        : e.type === 'lugeon' ? <CorpsLugeon e={e} res={res} />
        : <CorpsPiezo e={e} sd={sd} />}

    </div>
  )
}

/** Saisie numérique d'un intervalle de calcul ; champ vidé : retour à l'intervalle automatique */
function WinFields({ e, k, w, a, b, u }: { e: EssaiEau; k: 'win' | 'win2'; w: [number, number]; a: string; b: string; u: string }) {
  const set = (i: 0 | 1) => (v: number | null) => editE(e.id, (x) => { if (v === null) { x[k] = null; return } const n: [number, number] = [...(x[k] ?? w)] as [number, number]; n[i] = v; x[k] = n })
  const auto = !e[k]
  return (
    <>
      <Field label={`${a} (${u})${auto ? ' · auto' : ''}`}><NumInput className="border-input text-left" value={e[k]?.[0] ?? null} placeholder={`${fmtNum(w[0], 2)} (auto)`} onCommit={set(0)} /></Field>
      <Field label={`${b} (${u})${auto ? ' · auto' : ''}`}><NumInput className="border-input text-left" value={e[k]?.[1] ?? null} placeholder={`${fmtNum(w[1], 2)} (auto)`} onCommit={set(1)} /></Field>
    </>
  )
}

/* ───────────── Relevés ───────────── */

function Releves({ title, rows, cols, onChange, extra, hi }: {
  title: string; rows: [number, number][]; cols: [string, string]; onChange: (rows: [number, number][]) => void
  extra?: { l: string; v: (i: number) => React.ReactNode }; hi?: (i: number) => boolean
}) {
  const [paste, setPaste] = React.useState(false)
  const [txt, setTxt] = React.useState('')
  const lourd = rows.length > 150 // enregistrement continu : tableau en lecture seule
  const set = (i: number, j: 0 | 1, v: number | null) => { const n = rows.map((r) => [...r] as [number, number]); n[i][j] = v ?? NaN; onChange(n.filter((r) => isFinite(r[0]) || isFinite(r[1]))) }
  const add = () => { const l = rows[rows.length - 1], p = rows[rows.length - 2]; onChange([...rows, [l ? (p ? 2 * l[0] - p[0] : l[0] + 1) : 0, NaN]]) }
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <h3 className="mr-auto text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">· {rows.length} lecture(s)</span></h3>
        <Button size="xs" variant="outline" onClick={() => { setTxt(''); setPaste(true) }}><ClipboardPaste /> Coller</Button>
        {!lourd && <Button size="xs" variant="outline" onClick={add}><Plus /> Ligne</Button>}
      </div>
      <div className="max-h-[26rem] overflow-y-auto scroll-thin">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 text-xs text-muted-foreground [&_th]:bg-card [&_th]:shadow-[inset_0_-1px_0_hsl(var(--border))]"><tr><th className="px-2 py-1 text-right font-medium">{cols[0]}</th><th className="px-2 py-1 text-right font-medium">{cols[1]}</th>{extra && <th className="px-2 py-1 text-right font-medium">{extra.l}</th>}{!lourd && <th className="w-8" />}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={cn('border-t', hi?.(i) === false && 'text-muted-foreground/70')}>
                {lourd ? <><td className="px-2 py-0.5 text-right tabular-nums">{fmtNum(r[0], r[0] % 1 ? 2 : 0)}</td><td className="px-2 py-0.5 text-right tabular-nums">{fmtNum(r[1], 4)}</td></>
                  : <><td className="p-0"><NumInput value={isFinite(r[0]) ? r[0] : null} decimals={3} onCommit={(v) => set(i, 0, v)} ariaLabel={`${cols[0]} ligne ${i + 1}`} /></td>
                    <td className="p-0"><NumInput value={isFinite(r[1]) ? r[1] : null} decimals={4} onCommit={(v) => set(i, 1, v)} ariaLabel={`${cols[1]} ligne ${i + 1}`} /></td></>}
                {extra && <td className="px-2 py-0.5 text-right text-xs">{extra.v(i)}</td>}
                {!lourd && <td><Button variant="ghost" size="icon-sm" aria-label={`Supprimer la ligne ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="px-3 py-6 text-center text-xs text-muted-foreground">Aucune lecture : ajoutez des lignes ou collez deux colonnes depuis Excel.</p>}
      </div>
      <Dialog open={paste} onOpenChange={setPaste}>
        <DialogContent>
          <DialogHeader><DialogTitle>Coller les relevés</DialogTitle><DialogDescription>Deux colonnes : {cols[0]} puis {cols[1]} (copiées depuis Excel, séparées par tabulation, point-virgule ou espace). Les lignes sans deux nombres sont ignorées.</DialogDescription></DialogHeader>
          <Textarea autoFocus rows={10} value={txt} onChange={(ev) => setTxt(ev.target.value)} className="font-mono text-xs" placeholder={'0\t12,5\n1\t12,1\n2\t11,8'} />
          <DialogFooter>
            <span className="mr-auto self-center text-xs text-muted-foreground">{parsePaste(txt).length} ligne(s) reconnue(s)</span>
            <Button variant="outline" onClick={() => { const p = parsePaste(txt); if (p.length) { onChange([...rows, ...p]); setPaste(false) } }}>Ajouter à la suite</Button>
            <Button onClick={() => { const p = parsePaste(txt); if (p.length) { onChange(p); setPaste(false) } }}>Remplacer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const Card = ({ title, children, sub }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) => (
  <div className="rounded-xl border bg-card p-3 shadow-sm"><h3 className="text-sm font-semibold">{title}</h3>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}<div className="mt-2">{children}</div></div>
)
const lineOf = (a: number, b: number, x0: number, x1: number) => [{ x: x0, y: a * x0 + b }, { x: x1, y: a * x1 + b }]
const snap = (v: number) => Math.round(v * 100) / 100

/* Porchet à niveau variable, Matsuo */
function CorpsChargeVar({ e, res }: { e: EssaiEau; res?: React.ReactNode }) {
  const r = React.useMemo(() => chargeVariable(e), [e])
  const { tu, hu } = unitsOf(e)
  const prof = (e.opt.lecture || 'h') === 'prof'
  const fh = hu === 'mm' ? 1000 : hu === 'cm' ? 100 : 1
  const pts = e.pts.filter((p) => isFinite(p[0]) && isFinite(p[1])).sort((a, b) => a[0] - b[0])
  const inW = (t: number) => t >= r.win[0] - 1e-9 && t <= r.win[1] + 1e-9
  const setWin = (i: 0 | 1) => (x: number) => editE(e.id, (q) => { const w: [number, number] = [...r.win]; w[i] = snap(x); q.win = w }, 'win')
  const t0m = (e.opt.calc || CALC_DEF) === 't0'
  const setT0 = (x: number) => editE(e.id, (q) => { q.g.T0 = snap(x) }, 'T0')
  const sat = e.type === 'matsuo' && e.g.satDeb != null && e.g.satFin != null && isFinite(e.g.satDeb) && isFinite(e.g.satFin) ? [e.g.satDeb, e.g.satFin] as const : null
  const debut = e.type === 'matsuo' || t0m || e.g.T0 != null
  // saturation : bornes glissables ; la durée (min) suit les bornes
  const setSat = (i: 0 | 1) => (x: number) => editE(e.id, (q) => {
    const a = i === 0 ? snap(x) : q.g.satDeb ?? snap(x), b = i === 1 ? snap(x) : q.g.satFin ?? snap(x)
    q.g.satDeb = a; q.g.satFin = b; q.g.sat = Math.round((Math.abs(b - a) * ft) / 60)
  }, 'sat')
  const tracerSat = () => editE(e.id, (q) => {
    // proposition à ajuster : du premier remplissage jusqu'au point bas qui précède le début de l'essai
    const ib = pts.findIndex((p) => p[0] >= r.T0)
    const i0 = ib < 0 ? pts.length - 1 : ib
    let fin = pts[0]?.[0] ?? 0, hmin = Infinity
    for (let i = Math.floor(i0 / 2); i < i0; i++) if (r.h[i] <= hmin) { hmin = r.h[i]; fin = pts[i][0] }
    const hm = Math.max(...r.h.slice(0, Math.max(1, i0 / 2)).filter((v) => isFinite(v)))
    const deb = pts.find((p, i) => r.h[i] > 0.25 * hm)?.[0] ?? pts[0]?.[0] ?? 0
    q.g.satDeb = snap(deb); q.g.satFin = snap(Math.max(fin, deb)); q.g.sat = Math.round(((q.g.satFin - q.g.satDeb) * ft) / 60)
  }, 'sat')
  const effacerSat = () => editE(e.id, (q) => { delete q.g.satDeb; delete q.g.satFin })
  const hpts = pts.map((p, i) => ({ x: p[0], y: r.h[i] * fh }))
  const lpts = r.C !== null ? pts.map((p, i) => ({ x: p[0], y: Math.log(r.h[i] + r.C!) })).filter((q) => isFinite(q.y)) : []
  const ft = tu === 's' ? 1 : tu === 'h' ? 3600 : 60
  const reg = r.reg ? lineOf(r.reg.a * ft, r.reg.b, r.win[0], r.win[1]) : []
  const step = pts.length > 600 ? Math.ceil(pts.length / 600) : 1 // allègement du tracé des longs enregistrements
  const dec = <T,>(a: T[]) => (step > 1 ? a.filter((_, i) => i % step === 0) : a)
  return (
    <div className="grid gap-4 2xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <Releves title="Relevés" rows={e.pts} cols={[`t (${tu})`, prof ? `Prof. eau / TN (${hu})` : `h (${hu})`]} onChange={(rows) => editE(e.id, (q) => { q.pts = rows })}
        hi={(i) => inW(e.pts[i]?.[0])}
        extra={t0m ? { l: 'k depuis T₀ (m/s)', v: (i) => { const t0 = e.pts[i]?.[0]; const j = pts.findIndex((p) => p[0] === t0); const v = j >= 0 ? r.kT0[j] : null; return v != null ? <span className={cn(!inW(t0) && 'opacity-50')}>{fmtKe(v, 2)}</span> : '' } }
          : { l: 'k (m/s)', v: (i) => { const t0 = e.pts[i]?.[0]; const it = r.inter.find((q) => q.t === t0); return it?.k != null ? <span className={cn(!it.inWin && 'opacity-50')}>{fmtKe(it.k, 2)}</span> : '' } }} />
      <div className="min-w-0 space-y-4">
      {res}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Hauteur d’eau au-dessus du fond" sub={<>
          {t0m ? 'Glissez T₀ (début de l’essai), puis T₁ et T₂ (lectures dont on moyenne k).' : `Glissez ${debut ? 'T₀ (début de l’essai), ' : ''}t₁ et t₂ pour choisir l’intervalle de calcul.`}
          {e.type === 'matsuo' && pts.length > 1 && (sat
            ? <> Saturation : glissez S₁ et S₂. <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={effacerSat}>Retirer la saturation</button></>
            : <> <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={tracerSat}>Tracer la saturation</button></>)}
        </>}>
          <XYChart series={[{ name: 'h', pts: dec(hpts), color: C1, dots: pts.length < 120 }]} xLabel={`t (${tu})`} yLabel={`h (${hu})`}
            bands={sat ? [{ x0: sat[0], x1: sat[1], label: `Saturation ${fmtNum(sat[0], 0)} → ${fmtNum(sat[1], 0)} ${tu}`, color: CS }] : []}
            marks={debut && r.h0 !== null ? [{ x: r.T0, y: r.h0 * fh, label: 'Début de l’essai', color: C1 }] : []}
            handles={pts.length > 1 ? [...(sat ? [{ x: sat[0], label: 'S₁', color: CS, onDrag: setSat(0) }, { x: sat[1], label: 'S₂', color: CS, onDrag: setSat(1) }] : []), ...(debut ? [{ x: r.T0, label: 'T₀', color: C1, onDrag: setT0 }] : []), { x: r.win[0], label: t0m ? 'T₁' : 't₁', color: C3, onDrag: setWin(0) }, { x: r.win[1], label: t0m ? 'T₂' : 't₂', color: C2, onDrag: setWin(1) }] : []} />
        </Card>
        <Card title="ln(h + C) en fonction du temps" sub={r.reg ? `Droite de régression sur l’intervalle : pente ${fmtKe(r.reg.a, 3)} s⁻¹, R² = ${fmtNum(r.reg.r2, 3)}` : 'Régression indisponible'}>
          <XYChart series={[{ name: 'ln(h + C)', pts: dec(lpts), color: C1, dots: pts.length < 120, line: pts.length >= 120 }, ...(reg.length ? [{ name: 'régression', pts: reg, color: C2, dots: false }] : [])]} xLabel={`t (${tu})`} yLabel="ln(h + C)"
            vlines={[{ x: r.win[0], label: 't₁', color: C3 }, { x: r.win[1], label: 't₂', color: C2 }]} />
        </Card>
      </div>
      </div>
    </div>
  )
}

function CorpsMariotte({ e, res }: { e: EssaiEau; res?: React.ReactNode }) {
  const r = React.useMemo(() => mariotte(e), [e])
  const pts = e.pts.filter((p) => isFinite(p[0]) && isFinite(p[1])).sort((a, b) => a[0] - b[0])
  const sel = pts.filter((p) => p[0] >= r.win[0] && p[0] <= r.win[1])
  const lr = sel.length >= 2 ? (() => { const n = sel.length, mx = sel.reduce((s, p) => s + p[0], 0) / n, my = sel.reduce((s, p) => s + p[1], 0) / n; const a = sel.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / (sel.reduce((s, p) => s + (p[0] - mx) ** 2, 0) || 1); return lineOf(a, my - a * mx, r.win[0], r.win[1]) })() : []
  const setWin = (i: 0 | 1) => (x: number) => editE(e.id, (q) => { const w: [number, number] = [...r.win]; w[i] = snap(x); q.win = w }, 'win')
  return (
    <div className="grid gap-4 2xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <Releves title="Relevés du tube gradué" rows={e.pts} cols={['t (min)', 'Graduation (cm)']} onChange={(rows) => editE(e.id, (q) => { q.pts = rows })} hi={(i) => e.pts[i]?.[0] >= r.win[0] && e.pts[i]?.[0] <= r.win[1]} />
      <div className="min-w-0 space-y-4">
      {res}
      <Card title="Niveau dans le tube" sub={r.v !== null ? `Δh / Δt = ${fmtKe(r.v, 3)} m/s (R² = ${fmtNum(r.r2, 3)}) — glissez t₁ et t₂ pour l’intervalle` : 'Au moins deux lectures sont nécessaires.'}>
        <XYChart series={[{ name: 'graduation', pts: pts.map((p) => ({ x: p[0], y: p[1] })), color: C1 }, ...(lr.length ? [{ name: 'régression', pts: lr, color: C2, dots: false }] : [])]} xLabel="t (min)" yLabel="graduation (cm)"
          handles={pts.length > 1 ? [{ x: r.win[0], label: 't₁', color: C3, onDrag: setWin(0) }, { x: r.win[1], label: 't₂', color: C2, onDrag: setWin(1) }] : []} />
      </Card>
      </div>
    </div>
  )
}

function CorpsLefranc({ e, res }: { e: EssaiEau; res?: React.ReactNode }) {
  const r = React.useMemo(() => lefranc(e), [e])
  const setWin = (k: 'win' | 'win2', w0: [number, number]) => (i: 0 | 1) => (x: number) => editE(e.id, (q) => { const w: [number, number] = [...w0]; w[i] = snap(x); q[k] = w }, k)
  const inj = r.t.map((t, i) => ({ x: t, y: r.hp[i] }))
  const dsel = r.dh.filter((q) => q.t >= r.win[0] && q.t <= r.win[1])
  const xs = dsel.map((q) => q.x)
  const injLine = r.inj && xs.length ? lineOf(-r.inj.alpha, r.inj.b, Math.min(0, ...xs), Math.max(...xs, r.inj.alpha > 0 ? r.inj.b / r.inj.alpha : 0)) : []
  const lnPts = r.ln.filter((q) => isFinite(q.y)).map((q) => ({ x: q.t, y: q.y }))
  const desLine = r.beta !== null && lnPts.length ? [{ x: 0, y: 0 }, { x: r.win2[1], y: r.beta * r.win2[1] * 60 }] : []
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Releves title="Phase d’injection" rows={e.pts} cols={['t (min)', 'He (m)']} onChange={(rows) => editE(e.id, (q) => { q.pts = rows })}
          extra={{ l: 'h′ (m)', v: (i) => { const v = r.hp[i]; return v !== undefined && isFinite(v) ? <span className={cn(r.perm[i] && 'text-emerald-700 dark:text-emerald-400')}>{fmtNum(v, 3)}{r.perm[i] ? ' P' : ''}</span> : '' } }} />
        <Releves title="Phase de descente" rows={e.pts2 ?? []} cols={['t (min)', 'He (m)']} onChange={(rows) => editE(e.id, (q) => { q.pts2 = rows })}
          extra={{ l: 'ln(h₀/h)', v: (i) => { const v = r.ln[i]?.y; return v !== undefined && isFinite(v) ? fmtNum(v, 4) : '' } }} />
      </div>
      {res}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Injection : h′(t)" sub="h′ = remontée du niveau depuis le début de l’injection. Glissez t₁, t₂ pour l’intervalle de la régression.">
          <XYChart series={[{ name: 'h′', pts: inj, color: C1 }]} xLabel="t (min)" yLabel="h′ (m)" hlines={r.hPerm !== null ? [{ y: r.hPerm, label: 'régime permanent', color: C3 }] : []}
            handles={inj.length > 2 ? [{ x: r.win[0], label: 't₁', color: C3, onDrag: setWin('win', r.win)(0) }, { x: r.win[1], label: 't₂', color: C2, onDrag: setWin('win', r.win)(1) }] : []} />
        </Card>
        <Card title="Injection : dh/dt = f(h′)" sub={r.inj ? `dh/dt = ${fmtKe(r.inj.b, 2)} − ${fmtKe(r.inj.alpha, 3)}·h′ (R² = ${fmtNum(r.inj.r2, 3)}) ; essai non perturbé si l’ordonnée à l’origine ≈ Q/A = ${fmtKe(r.QsurA, 2)} m/s` : 'Au moins trois lectures sont nécessaires.'}>
          <XYChart series={[{ name: 'dh/dt', pts: r.dh.map((q) => ({ x: q.x, y: q.y })), color: C1, line: false, hi: r.dh.map((q, i) => (q.t >= r.win[0] && q.t <= r.win[1] ? i : -1)).filter((i) => i >= 0) }, ...(injLine.length ? [{ name: 'régression', pts: injLine, color: C2, dots: false }] : [])]} xLabel="h′ (m)" yLabel="dh/dt (m/s)" />
        </Card>
        <Card title="Descente : ln(h₀/h) = β·t" sub={r.beta !== null ? `β = ${fmtKe(r.beta, 3)} s⁻¹ (droite passant par l’origine, points avant la rupture de pente)` : 'Saisissez la phase de descente.'}>
          <XYChart series={[{ name: 'ln(h₀/h)', pts: lnPts, color: C1 }, ...(desLine.length ? [{ name: 'β·t', pts: desLine, color: C2, dots: false }] : [])]} xLabel="t (min)" yLabel="ln(h₀/h)"
            handles={lnPts.length > 2 ? [{ x: r.win2[0], label: 't₁', color: C3, onDrag: setWin('win2', r.win2)(0) }, { x: r.win2[1], label: 't₂', color: C2, onDrag: setWin('win2', r.win2)(1) }] : []} />
        </Card>
      </div>
    </div>
  )
}

function CorpsLugeon({ e, res }: { e: EssaiEau; res?: React.ReactNode }) {
  const r = React.useMemo(() => lugeon(e), [e])
  return (
    <div className="grid gap-4 2xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
      <Releves title="Paliers de pression" rows={e.pts} cols={['P manomètre (bar)', 'Q (L/min)']} onChange={(rows) => editE(e.id, (q) => { q.pts = rows })}
        extra={{ l: 'P eff. (bar) · UL', v: (i) => { const p = r.pal[i]; return p ? `${fmtNum(p.Pe, 2)} · ${fmtNum(p.UL, 1)}` : '' } }} />
      <div className="min-w-0 space-y-4">
      {res}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Débit unitaire en fonction de la pression" sub="Q/L (L/min/m) en fonction de la pression effective au milieu de la passe.">
          <XYChart series={[{ name: 'Q/L', pts: r.pal.filter((p) => p.Pe !== null && r.L).map((p) => ({ x: p.Pe as number, y: p.Q / (r.L as number) })), color: C1 }]} xLabel="P effective (bar)" yLabel="Q/L (L/min/m)" />
        </Card>
        <Card title="Unités Lugeon par palier" sub={r.regime ? `Régime : ${r.regime} (lecture de Houlsby)` : undefined}>
          <div className="space-y-1.5">
            {r.pal.map((p, i) => {
              const mx = Math.max(...r.pal.map((q) => q.UL ?? 0), 1e-9)
              return (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 tabular-nums">{fmtNum(p.Pm, 1)} bar</span>
                  <span className="h-3 rounded-sm bg-primary/70" style={{ width: `${((p.UL ?? 0) / mx) * 70}%` }} />
                  <span className="tabular-nums">{fmtNum(p.UL, 1)} UL</span>
                </div>
              )
            })}
            {!r.pal.length && <p className="text-xs text-muted-foreground">Saisissez les paliers (pression au manomètre, débit stabilisé).</p>}
          </div>
        </Card>
      </div>
      </div>
    </div>
  )
}

function CorpsPiezo({ e, sd }: { e: EssaiEau; sd: Sondage | undefined }) {
  const r = React.useMemo(() => piezo(e, sd?.zt), [e, sd?.zt])
  const rel = e.rel ?? []
  const d0 = r.rows[0] ? Date.parse(r.rows[0].date) : 0
  const pts = r.rows.map((q) => ({ x: (Date.parse(q.date) - d0) / 864e5, y: q.ngf ?? -q.prof }))
  const setRel = (fn: (rel: { date: string; v: number | null }[]) => void) => editE(e.id, (x) => { x.rel ??= []; fn(x.rel) })
  const retenir = (q: { date: string; prof: number }) => useProject.getState().edit((d) => { const s = d.sondages.find((x) => x.id === sd?.id); if (s) { s.nappe = Math.round(q.prof * 100) / 100; s.nappeDate = q.date } })
  return (
    <div className="grid gap-4 2xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <h3 className="mr-auto text-sm font-semibold">Relevés <span className="font-normal text-muted-foreground">· {rel.length}</span></h3>
          <Button size="xs" variant="outline" onClick={() => setRel((x) => x.push({ date: new Date().toISOString().slice(0, 10), v: null }))}><Plus /> Relevé</Button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th className="px-2 py-1 text-left font-medium">Date</th><th className="px-2 py-1 text-right font-medium">Mesure / repère (m)</th><th className="px-2 py-1 text-right font-medium">Prof. / TN</th><th className="px-2 py-1 text-right font-medium">NGF</th><th className="w-8" /></tr></thead>
          <tbody>
            {rel.map((q, i) => {
              const cap = e.g.capot ?? 0, p = q.v !== null ? q.v - cap : null
              return (
                <tr key={i} className="border-t">
                  <td className="p-0.5"><DateInput className="h-8 border-transparent" value={q.date} onChange={(v) => setRel((x) => { if (v) x[i].date = v })} /></td>
                  <td className="p-0"><NumInput value={q.v} onCommit={(v) => setRel((x) => { x[i].v = v })} /></td>
                  <td className="px-2 text-right tabular-nums">{fmtNum(p, 2)}</td>
                  <td className="px-2 text-right tabular-nums">{p !== null && sd?.zt !== undefined ? fmtNum(sd.zt - p, 2) : '—'}</td>
                  <td><Button variant="ghost" size="icon-sm" aria-label="Supprimer le relevé" onClick={() => setRel((x) => { x.splice(i, 1) })}><Trash2 className="h-3.5 w-3.5" /></Button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="space-y-4">
        <Card title="Évolution du niveau d’eau" sub={r.rows.length ? `Depuis le ${new Date(d0).toLocaleDateString('fr-FR')} (${sd?.zt !== undefined ? 'cote NGF' : 'profondeur / TN, en négatif'})` : undefined}>
          <XYChart series={[{ name: 'niveau', pts, color: C1 }]} xLabel="jours depuis le premier relevé" yLabel={sd?.zt !== undefined ? 'niveau (m NGF)' : '− profondeur (m)'} />
        </Card>
        {r.hi && r.lo && (
          <div className="rounded-xl border bg-card p-3 text-sm shadow-sm">
            <div>Niveau le plus haut : <b>{fmtNum(r.hi.prof, 2)} m / TN</b> le {new Date(r.hi.date).toLocaleDateString('fr-FR')}{r.hi.ngf !== null && <> ({fmtNum(r.hi.ngf, 2)} NGF)</>}</div>
            <div>Niveau le plus bas : <b>{fmtNum(r.lo.prof, 2)} m / TN</b> le {new Date(r.lo.date).toLocaleDateString('fr-FR')}{r.lo.ngf !== null && <> ({fmtNum(r.lo.ngf, 2)} NGF)</>}</div>
            {r.rows.length > 1 && <div className="text-muted-foreground">Battement observé : {fmtNum(r.lo.prof - r.hi.prof, 2)} m sur {Math.round((Date.parse(r.rows[r.rows.length - 1].date) - d0) / 864e5)} jours</div>}
            {sd && <Button size="sm" variant="outline" className="mt-2" onClick={() => { retenir(r.hi!); toast.success(`Nappe de ${sd.name} fixée à ${fmtNum(r.hi!.prof, 2)} m (plus hautes eaux observées)`) }}>Retenir le niveau le plus haut comme nappe de {sd.name}</Button>}
          </div>
        )}
      </div>
    </div>
  )
}

/* ───────────── Résultat ───────────── */

function Resultat({ e, k, UL, methode, warn }: { e: EssaiEau; k: number | null; UL?: number | null; methode: string; warn: string[] }) {
  const lf = e.type === 'lefranc' ? lefranc(e) : null
  const cv = e.type === 'porchet' || e.type === 'matsuo' ? chargeVariable(e) : null
  const ma = e.type === 'mariotte' ? mariotte(e) : null
  const lu = e.type === 'lugeon' ? lugeon(e) : null
  return (
    <section className="rounded-xl border bg-card px-3 py-2 shadow-sm">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold">Résultat</h3>
        {e.type === 'lugeon' && <div className="text-xl font-semibold tabular-nums">{fmtNum(UL, 1)} <span className="text-sm font-normal">UL</span></div>}
        <div className={cn('font-semibold', e.type === 'lugeon' ? 'text-sm' : 'text-xl')}>{e.type === 'lugeon' && 'k ≈ '}<KVal v={k} /> <span className="text-sm font-normal">m/s</span></div>
        {k !== null && k > 0 && <div className="text-xs text-muted-foreground">soit {fmtNum(kMmH(k), kMmH(k) < 10 ? 2 : 0)} mm/h · {kClasse(k)}</div>}
        <div className="text-xs text-muted-foreground">· {methode || '—'}</div>
        {e.type === 'lugeon' && <RefBadge kind="emp" note="1 UL ≈ 1,3·10⁻⁷ m/s : ordre de grandeur pour un massif homogène." />}
      </div>
      <div className="mt-1.5 grid gap-x-5 gap-y-0.5 text-[11px] leading-snug sm:grid-cols-2 xl:grid-cols-3">
        {cv && <>
          <div>C = S / P = {fmtNum(cv.C !== null ? cv.C * 100 : null, 2)} cm {e.type === 'matsuo' || e.opt.forme === 'rect' ? '(l·L / 2(l + L))' : '(D / 4)'}</div>
          <div>Intervalle retenu : {fmtNum(cv.win[0], 2)} à {fmtNum(cv.win[1], 2)} {unitsOf(e).tu}</div>
          <div>k moyen des intervalles : <KVal v={cv.kMoy} /> m/s</div>
          <div>k par régression : <KVal v={cv.reg?.k} /> m/s{cv.reg ? ` (R² = ${fmtNum(cv.reg.r2, 3)}, ${cv.reg.n} points)` : ''}</div>
          <div>k moyen depuis T₀ = {fmtNum(cv.T0, 2)} {unitsOf(e).tu} : <KVal v={cv.kMoyT0} /> m/s{cv.h0 !== null ? ` (h₀ = ${fmtNum(cv.h0, 3)} m)` : ''}</div>
          {e.type === 'matsuo' && cv.hmax !== null && <div>Charge au démarrage Δ(t₀) = {fmtNum(cv.hmax, 3)} m{e.g.P != null ? ` · niveau d’eau maximum ${fmtNum(e.g.P - cv.hmax, 2)} m / TA` : ''}</div>}
          <div className="sm:col-span-2 xl:col-span-3 text-muted-foreground">k = C / Δt · ln[(h₁ + C) / (h₂ + C)] (fiches MOD_CTS_TEC_079 / 080, mode d’emploi INS_CTS_TEC_148)</div>
        </>}
        {ma && <>
          <div>di² / (4·D·H + D²) = {fmtNum(ma.fac, 5)}</div>
          <div>Δh / Δt = {fmtKe(ma.v, 3)} m/s (R² = {fmtNum(ma.r2, 3)})</div>
          <div className="sm:col-span-2 xl:col-span-3 text-muted-foreground">k = di² / (4·D·H + D²) × Δh / Δt (mode d’emploi INS_CTS_TEC_148 § 1)</div>
        </>}
        {lf && <>
          <div>F = {fmtNum(lf.F, 3)} m (L/D = {fmtNum(e.g.L != null && e.g.D ? e.g.L / (e.g.D / 1000) : null, 1)})</div>
          <div>A = {fmtKe(lf.A, 3)} m² · Q = {fmtKe(lf.Q, 3)} m³/s{lf.code !== null ? ` (gamelle ${e.g.gam}, bouchon ${e.g.bou})` : ''}</div>
          <div>Régime permanent : k = Q / (F·h) = <KVal v={lf.kPerm} /> m/s{lf.hPerm !== null ? ` (h = ${fmtNum(lf.hPerm, 3)} m)` : ' (non atteint)'}</div>
          <div>Phase d’injection : k = α·A / F = <KVal v={lf.kInj} /> m/s</div>
          <div>Phase de descente : k = β·A / F = <KVal v={lf.kDesc} /> m/s</div>
          <div className="sm:col-span-2 xl:col-span-3 text-muted-foreground">NF EN ISO 22282-2 ; le régime permanent n’est qu’une approximation (rarement atteint).</div>
        </>}
        {lu && <>
          <div>Longueur de passe L = {fmtNum(lu.L, 2)} m · charge hydrostatique {fmtNum(lu.Hh, 2)} m</div>
          <div>UL = Q / L × 10 / P<sub>eff</sub> (Q en L/min, L en m, P en bar)</div>
          <div>Régime : {lu.regime || '—'}</div>
        </>}
        {e.kRef != null && <div className="sm:col-span-2 xl:col-span-3">Valeur de la fiche d’origine : <KVal v={e.kRef} /> m/s{k ? ` (rapport ${fmtNum(k / e.kRef, 2)})` : ''}{e.type === 'porchet' && (e.opt.calc || CALC_DEF) !== 'moy' && <span className="text-muted-foreground"> — la fiche retient la moyenne des k par intervalle : choisissez cette méthode dans « k retenu » pour comparer.</span>}{e.type === 'porchet' && (e.opt.lecture || 'h') === 'prof' && <span className="text-muted-foreground"> — la fiche emploie les lectures telles quelles ; ici, elles sont lues comme des profondeurs du niveau d’eau sous le TN (h = profondeur − lecture).</span>}</div>}
      </div>
      {warn.length > 0 && <ul className="mt-1.5 space-y-0.5 rounded-md bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-900 dark:text-amber-200">{warn.map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</li>)}</ul>}
    </section>
  )
}

/* ───────────── Récapitulatif ───────────── */

function recapRows(project: Project, list: EssaiEau[]) {
  return list.filter((e) => e.type !== 'piezo').map((e) => {
    const r = resultat(e), sd = project.sondages.find((s) => s.id === e.sdId)
    return { e, sd: nomSd(project, e), type: EAU_TYPE[e.type].court, z: r.z, lith: e.lith || lithAt(project, sd, r.z), k: r.k, UL: r.UL ?? null }
  }).sort((a, b) => a.sd.localeCompare(b.sd, 'fr', { numeric: true }) || (a.z ?? 0) - (b.z ?? 0))
}

function Recap({ project, list, sel, onSel }: { project: Project; list: EssaiEau[]; sel: string | null; onSel: (id: string) => void }) {
  const rows = recapRows(project, list)
  if (!rows.length) return null
  const ks = rows.map((r) => r.k).filter((k): k is number => k !== null && k > 0)
  const geo = ks.length ? Math.exp(ks.reduce((s, k) => s + Math.log(k), 0) / ks.length) : null
  return (
    <section className="rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-baseline gap-2 border-b px-3 py-2">
        <h3 className="mr-auto text-sm font-semibold">Récapitulatif des essais de perméabilité</h3>
        {ks.length > 1 && <span className="text-xs text-muted-foreground">k min <KVal v={Math.min(...ks)} d={1} /> · moyenne géométrique <KVal v={geo} d={1} /> · max <KVal v={Math.max(...ks)} d={1} /> m/s</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:font-medium"><th className="text-left">Sondage</th><th className="text-left">Essai</th><th className="text-right">Profondeur (m)</th><th className="text-left">Lithologie</th><th className="text-right">k (m/s)</th><th className="text-right">k (mm/h)</th><th className="text-left">Perméabilité</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.e.id} onClick={() => onSel(r.e.id)} className={cn('cursor-pointer border-t hover:bg-accent/50 [&>td]:px-3 [&>td]:py-1.5', sel === r.e.id && 'bg-accent/60')}>
                <td>{r.sd}</td><td>{r.type}{r.e.nom ? ` · ${r.e.nom}` : ''}{r.UL !== null ? ` (${fmtNum(r.UL, 1)} UL)` : ''}</td>
                <td className="text-right tabular-nums">{fmtNum(r.z, 2)}</td><td className="max-w-80 truncate" title={r.lith}>{r.lith || '—'}</td>
                <td className="text-right"><KVal v={r.k} /></td><td className="text-right tabular-nums">{r.k ? fmtNum(kMmH(r.k), kMmH(r.k) < 10 ? 2 : 0) : '—'}</td><td>{kClasse(r.k)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

async function copyRecap(project: Project, list: EssaiEau[]) {
  const rows = recapRows(project, list)
  const head = ['Sondage', 'Essai', 'Profondeur (m)', 'Lithologie', 'k (m/s)', 'k (mm/h)', 'Perméabilité']
  const cells = rows.map((r) => [r.sd, r.type + (r.e.nom ? ` ${r.e.nom}` : '') + (r.UL !== null ? ` (${fmtNum(r.UL, 1)} UL)` : ''), fmtNum(r.z, 2), r.lith, fmtKe(r.k, 2), r.k ? fmtNum(kMmH(r.k), kMmH(r.k) < 10 ? 2 : 0) : '—', kClasse(r.k)])
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const td = 'border:1px solid #999;padding:2px 6px;font:10pt Arial'
  const html = `<table style="border-collapse:collapse"><tr>${head.map((h) => `<th style="${td};background:#e6eef5">${esc(h)}</th>`).join('')}</tr>${cells.map((c) => `<tr>${c.map((v) => `<td style="${td}">${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`
  const txt = [head, ...cells].map((c) => c.join('\t')).join('\n')
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Tableau des essais copié : collez-le dans Word') }
  catch { try { await navigator.clipboard.writeText(txt); toast.success('Tableau copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
}
