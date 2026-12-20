import { gridKeyDown } from '@/lib/gridKeys'
import * as React from 'react'
import { Plus, Trash2, Copy, Info, Layers3, MapPin, Crosshair, Mountain, ArrowLeftRight } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { FormationsDialog } from '@/features/geol/FormationsDialog'
import { useReorder } from '@/components/reorder'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { applyProfile, profileLayers, strataFromProfile, sondageDepth, type ApplyMode } from '@/core/applyProfile'
import { groupsOf } from '@/core/calc'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { ok } from '@/core/geocore'
import { CRS_LIST, crsLabel, fromLonLat, isGeoref } from '@/lib/geo'
import { geocode } from '@/features/georisques/georisques'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SeuilsPanel } from './SeuilsPanel'
import { Field, NumInput, PageHeader, TextInput } from '@/components/common'
import { NomCoucheToggle } from '@/components/NomCoucheToggle'
import { cleFormation, couleurFormation } from '@/core/affichage'
import { confirm } from '@/components/confirm'
import { PARD } from '@/core/geocore'
import { cisMesure } from '@/core/talus'
import type { CalcPar } from '@/core/types'
import { uid } from '@/core/geocore'
import { actions, useProject } from '@/store/project'

export function ReferentielPage() {
  return (
    <div className="space-y-5 p-3">
      <PageHeader title="Couches & paramètres" description="Le référentiel commun à tout le projet : lithologies (couleur, poids volumique, K₀) et constantes qui alimentent σv₀, u₀, σ’v₀, p₀, qt, N60, OCR…" />
      <Tabs defaultValue={(['site', 'couches', 'calcul', 'seuils'] as string[]).find((t) => location.hash.endsWith('/' + t)) ?? 'site'}>
        <TabsList><TabsTrigger value="site">Projet</TabsTrigger><TabsTrigger value="couches">Couches</TabsTrigger><TabsTrigger value="calcul">Paramètres de calcul</TabsTrigger><TabsTrigger value="seuils">Seuils d’interprétation</TabsTrigger></TabsList>
        <TabsContent value="couches"><Layers /></TabsContent>
        <TabsContent value="calcul"><Calc /></TabsContent>
        <TabsContent value="seuils"><SeuilsPanel /></TabsContent>
        <TabsContent value="site"><Site /></TabsContent>
      </Tabs>
    </div>
  )
}

/** Menu de l'en-tête « Couche » : transfert en une fois entre le nom de la couche et la lithologie, pour les couches du profil affiché */
function FormLithoMenu({ prof }: { prof: string }) {
  const run = (mode: 'toLitho' | 'toName' | 'swap', lab: string) => {
    const { n, vides } = actions.transferLayers(prof, mode)
    toast.success(`${lab} : ${n} couche(s) modifiée(s)`, { description: `Couches du profil affiché.${vides ? ` ${vides} couche(s) sans lithologie laissée(s) telle(s) quelle(s).` : ''} Ctrl+Z pour annuler.` })
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" className="h-6 w-6" aria-label="Transférer entre nom de couche et lithologie" title="Transférer entre nom de couche et lithologie"><ArrowLeftRight /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => run('toLitho', 'Couche → lithologie')}>Recopier les noms de couche dans la lithologie</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run('toName', 'Lithologie → couche')}>Recopier la lithologie dans le nom de couche</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run('swap', 'Couche ↔ lithologie')}>Échanger nom de couche et lithologie</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Layers() {
  const project = useProject((s) => s.project)
  const [prof, setProf] = React.useState(project.profiles[0].id)
  const pid = project.profiles.some((p) => p.id === prof) ? prof : project.profiles[0].id
  const layers = profileLayers(project, pid)
  const [applyOpen, setApplyOpen] = React.useState(false)
  const [formOpen, setFormOpen] = React.useState(false)
  const ro = useReorder(actions.moveLayer)
  // origine de chaque couche : sondages et profondeurs de ses strates (pour savoir d'où vient une lithologie importée)
  const origine = React.useMemo(() => {
    const m = new Map<string, string[]>(), z = (v: number) => v.toFixed(2).replace('.', ',')
    for (const sd of project.sondages) for (const t of [...sd.strata].sort((a, b) => a.top - b.top)) { const a = m.get(t.layerId) ?? []; a.push(`${sd.name} ${z(t.top)}–${z(t.base)} m`); m.set(t.layerId, a) }
    return m
  }, [project.sondages])
  const used = (id: string) => project.sondages.reduce((n, s) => n + s.strata.filter((t) => t.layerId === id).length, 0)
  const edit = useProject.getState().edit
  const mes = React.useMemo(() => Object.fromEntries(layers.map((l) => [l.id, cisMesure(project, l.id)])), [project, layers])
  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><CardTitle className="text-base">Stratigraphie</CardTitle><CardDescription>Un profil de sol est un jeu de couches, affectable à des groupes de sondages. Le nom de la couche est sa référence dans l’appli ; la lithologie décrit le sol. Plusieurs couches de lithologies différentes peuvent appartenir à une même formation : donnez-leur le même nom dans la colonne Formation (vide = le nom de la couche). En mode Stratigraphie, les coupes affichent la formation avec une seule couleur, réglable à côté de son nom.</CardDescription></div>
          <NomCoucheToggle className="flex items-center" />
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 p-2">
          <span className="px-1 text-xs font-medium text-muted-foreground">Profil de sol</span>
          <Select value={pid} onValueChange={setProf}><SelectTrigger className="h-8 w-52"><SelectValue /></SelectTrigger><SelectContent>{project.profiles.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select>
          <div className="w-44"><TextInput className="border-input" value={project.profiles.find((p) => p.id === pid)?.name ?? ''} onCommit={(v) => edit((d) => { const p = d.profiles.find((x) => x.id === pid); if (p && v.trim()) p.name = v.trim() })} ariaLabel="Nom du profil" /></div>
          <Button variant="outline" size="sm" onClick={() => { const id = uid('P'); edit((d) => { d.profiles.push({ id, name: 'Nouveau profil' }) }); setProf(id) }}><Plus /> Profil</Button>
          <Button variant="outline" size="sm" onClick={() => { const id = uid('P'); edit((d) => { d.profiles.push({ id, name: (d.profiles.find((p) => p.id === pid)?.name ?? '') + ' (copie)' }); d.layers.filter((l) => l.prof === pid).forEach((l) => d.layers.push({ ...l, id: uid('L'), prof: id })) }); setProf(id) }}><Copy /> Dupliquer</Button>
          <Button variant="outline" size="sm" disabled={project.profiles.length < 2} onClick={async () => { if (await confirm('Supprimer ce profil ?', 'Ses couches et les strates correspondantes seront supprimées.', { action: 'Supprimer', danger: true })) { edit((d) => { const ids = d.layers.filter((l) => l.prof === pid).map((l) => l.id); d.layers = d.layers.filter((l) => l.prof !== pid); d.sondages.forEach((s) => { s.strata = s.strata.filter((t) => !ids.includes(t.layerId)) }); d.profiles = d.profiles.filter((p) => p.id !== pid) }); setProf(project.profiles[0].id) } }}><Trash2 /></Button>
        </div>
      </CardHeader>
      <CardContent>
        <datalist id="couches-formations">{[...new Set(project.layers.map((l) => l.form?.trim()).filter(Boolean))].map((f) => <option key={f} value={f} />)}</datalist>
        <Table onKeyDown={(e) => gridKeyDown(e)}>
          <TableHeader><TableRow><TableHead className="w-14 px-1"><span className="sr-only">Ordre</span></TableHead><TableHead className="w-14">Couleur</TableHead><TableHead className="min-w-44" title="Formation géologique commune à plusieurs couches (stratigraphie) ; vide = le nom de la couche">Formation</TableHead><TableHead className="min-w-52"><span className="flex items-center gap-1">Couche<FormLithoMenu prof={pid} /></span></TableHead><TableHead className="min-w-52">Lithologie</TableHead><TableHead className="w-24 text-right">Toit (m)</TableHead><TableHead className="w-24 text-right">Base (m)</TableHead><TableHead className="w-32 text-right">γ (kN/m³)</TableHead><TableHead className="w-28 text-right">K₀</TableHead><TableHead className="w-24 text-right" title="Cohésion effective, pour la stabilité des talus (long terme). Grisé : moyenne des essais de la couche">c′ (kPa)</TableHead><TableHead className="w-24 text-right" title="Angle de frottement effectif, pour la stabilité des talus (long terme). Grisé : moyenne des essais de la couche">φ′ (°)</TableHead><TableHead className="w-24 text-right" title="Cohésion non drainée, pour la stabilité des talus à court terme (sols fins). Grisé : moyenne des essais de la couche">cu (kPa)</TableHead><TableHead className="w-20 text-right">Strates</TableHead><TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {layers.map((l, i) => (
              <TableRow key={l.id} {...ro.row(l.id, i)}>
                <TableCell className="px-1">{ro.handle(l.id, i, layers.length, l.name)}</TableCell>
                <TableCell><input type="color" value={l.color} onChange={(e) => actions.updateLayer(l.id, { color: e.target.value })} aria-label={`Couleur de ${l.name}`} className="h-7 w-9 cursor-pointer rounded border bg-transparent p-0.5" /></TableCell>
                <TableCell><div className="flex items-center gap-1">{l.form?.trim() && <input type="color" value={couleurFormation(project, cleFormation(l)) ?? l.color} onChange={(e) => actions.updateFormation(l.form!.trim(), { color: e.target.value })} aria-label={`Couleur de la formation ${l.form}`} title={`Couleur de la formation « ${l.form.trim()} » (mode Stratigraphie, toutes ses couches)`} className="h-6 w-7 shrink-0 cursor-pointer rounded border bg-transparent p-0.5" />}
                  <TextInput value={l.form ?? ''} placeholder={l.name} list="couches-formations" onCommit={(v) => actions.updateLayer(l.id, { form: v.trim() || undefined })} ariaLabel={`Formation de ${l.name}`} /></div></TableCell>
                <TableCell><TextInput value={l.name} onCommit={(v) => v.trim() && actions.updateLayer(l.id, { name: v.trim() })} ariaLabel="Nom de la couche" className="font-medium" />
                  {(() => { const o = origine.get(l.id) ?? []; return o.length > 0 && <div className="px-2 text-[11px] leading-tight text-muted-foreground" title={o.join('\n')}>{o.slice(0, 3).join(' · ')}{o.length > 3 ? ` · +${o.length - 3}` : ''}</div> })()}</TableCell>
                <TableCell><TextInput value={l.litho ?? ''} placeholder="ex. Sable graveleux brun" onCommit={(v) => actions.updateLayer(l.id, { litho: v.trim() || undefined })} ariaLabel={`Lithologie de ${l.name}`} /></TableCell>
                <TableCell><NumInput value={l.top} decimals={2} min={0} placeholder="—" onCommit={(v) => actions.updateLayer(l.id, { top: v ?? undefined })} /></TableCell>
                <TableCell><NumInput value={l.base} decimals={2} min={0.01} placeholder={l === layers[layers.length - 1] ? 'fond' : '—'} onCommit={(v) => actions.updateLayer(l.id, { base: v ?? undefined })} /></TableCell>
                <TableCell><NumInput value={l.gam} decimals={1} min={5} max={30} placeholder={String(project.par.gam ?? PARD.gam).replace('.', ',')} onCommit={(v) => actions.updateLayer(l.id, { gam: v ?? undefined })} /></TableCell>
                <TableCell><NumInput value={l.k0} decimals={2} min={0.1} max={3} placeholder={String(project.par.k0 ?? PARD.k0).replace('.', ',')} onCommit={(v) => actions.updateLayer(l.id, { k0: v ?? undefined })} /></TableCell>
                {(['c', 'phi', 'cu'] as const).map((k) => { const m = mes[l.id]?.[k]; return <TableCell key={k}><NumInput value={l[k]} decimals={1} min={0} max={k === 'phi' ? 59 : undefined} placeholder={m !== null && m !== undefined ? String(m).replace('.', ',') : '—'} title={m !== null && m !== undefined ? `Moyenne des essais : ${String(m).replace('.', ',')}. Laisser vide pour la garder.` : 'Aucun essai : à saisir'} ariaLabel={`${k === 'c' ? 'c′' : k === 'phi' ? 'φ′' : 'cu'} de ${l.name}`} onCommit={(v) => actions.updateLayer(l.id, { [k]: v ?? undefined })} /></TableCell> })}
                <TableCell className="num text-right text-muted-foreground">{used(l.id)}</TableCell>
                <TableCell><Button variant="ghost" size="icon-sm" aria-label="Supprimer" className="text-muted-foreground hover:text-destructive" onClick={async () => { const n = used(l.id); if (!n || await confirm(`Supprimer « ${l.name} » ?`, `${n} strate(s) utilisant cette couche seront supprimées.`, { action: 'Supprimer', danger: true })) actions.deleteLayer(l.id) }}><Trash2 /></Button></TableCell>
              </TableRow>
            ))}
            {!layers.length && <TableRow><TableCell colSpan={14} className="py-8 text-center text-muted-foreground">Aucune couche dans ce profil.</TableCell></TableRow>}
          </TableBody>
        </Table>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => actions.addLayer(pid)}><Plus /> Ajouter une couche</Button>
        <Button size="sm" className="mt-3 ml-2" disabled={!layers.some((l) => l.top !== undefined || l.base !== undefined) || !project.sondages.length} onClick={() => setApplyOpen(true)}><Layers3 /> Appliquer aux sondages…</Button>
        {project.geolCharm && <Button size="sm" variant="outline" className="mt-3 ml-2" onClick={() => setFormOpen(true)}><Mountain /> Formations de la carte géologique…</Button>}
        <FormationsDialog open={formOpen} onOpenChange={setFormOpen} profId={pid} />
        <ApplyDialog open={applyOpen} onOpenChange={setApplyOpen} profId={pid} />
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Toit et base : limites de la couche dans le profil (m/TN). Glissez une ligne (ou ↑ ↓) pour changer l’ordre : les limites restent en place, la lithologie change de tranche ; réappliquez ensuite aux sondages. La dernière couche sans base descend jusqu’au fond du sondage. « Appliquer aux sondages » crée les strates en une fois. γ et K₀ vides : valeurs par défaut du projet (grisées). Elles servent au calcul des contraintes effectives le long du sondage.</p>
      </CardContent>
    </Card>
  )
}

const PAR_FIELDS: { k: keyof CalcPar; label: string; unit: string; hint: string; step?: number }[] = [
  { k: 'gw', label: 'γw : poids volumique de l’eau', unit: 'kN/m³', hint: 'u₀ = γw·(z − Zw). 9,81 ou 10.' },
  { k: 'gam', label: 'γ par défaut des terres', unit: 'kN/m³', hint: 'Utilisé quand la couche n’a pas de γ propre.' },
  { k: 'k0', label: 'K₀ par défaut', unit: '–', hint: 'Coefficient des terres au repos (p₀ = K₀·σ’v₀ + u₀).' },
  { k: 'a', label: 'a : rapport de surface du cône', unit: '–', hint: 'CPTu : qt = qc + u₂·(1 − a). 0,70 à 0,85.' },
  { k: 'er', label: 'ER : rendement d’énergie SPT', unit: '%', hint: 'N60 = N·ER/60·fc.' },
  { k: 'nkt', label: 'Nkt : facteur de cône', unit: '–', hint: 'cu = (qt − σv₀)/Nkt.' },
]
const PD_FIELDS: { k: keyof CalcPar; label: string; unit: string }[] = [
  { k: 'M', label: 'M : masse du mouton', unit: 'kg' }, { k: 'H', label: 'H : hauteur de chute', unit: 'm' },
  { k: 'A', label: 'A : section de la pointe', unit: 'cm²' }, { k: 'Mp', label: 'M’ : tiges + enclume', unit: 'kg' },
]
function Calc() {
  const par = useProject((s) => s.project.par)
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle className="text-base">Constantes générales</CardTitle><CardDescription>Valeurs par défaut en grisé : laissez vide pour les conserver.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {PAR_FIELDS.map((f) => (
            <Field key={f.k} label={<>{f.label} <span className="font-normal opacity-70">({f.unit})</span></>} hint={f.hint}>
              <NumInput className="h-9 border-input" value={par[f.k]} decimals={3} placeholder={String(PARD[f.k]).replace('.', ',')} onCommit={(v) => actions.setPar({ [f.k]: v === null || v <= 0 ? undefined : v })} />
            </Field>
          ))}
        </CardContent>
      </Card>
      <div className="space-y-5">
        <Card>
          <CardHeader><CardTitle className="text-base">Pénétromètre dynamique</CardTitle><CardDescription>qd = [M·g·H / (A·e)]·[M / (M + M’)], e = 0,10 / Nd10.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {PD_FIELDS.map((f) => (
              <Field key={f.k} label={<>{f.label} <span className="font-normal opacity-70">({f.unit})</span></>}>
                <NumInput className="h-9 border-input" value={par[f.k]} decimals={2} placeholder={String(PARD[f.k]).replace('.', ',')} onCommit={(v) => actions.setPar({ [f.k]: v === null || v <= 0 ? undefined : v })} />
              </Field>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Pressiomètre</CardTitle></CardHeader>
          <CardContent>
            <label className="flex items-start gap-3"><Switch checked={!!par.p0auto} onCheckedChange={(v) => actions.setPar({ p0auto: v || undefined })} className="mt-0.5" />
              <span><span className="text-sm font-medium">Calculer p₀ automatiquement</span><span className="block text-xs text-muted-foreground">Quand p₀ n’est pas saisi dans l’essai : p₀ = K₀·σ’v₀ + u₀. Sinon, Pl et Pf sont considérées déjà nettes.</span></span></label>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Site() {
  const project = useProject((s) => s.project)
  const [convert, setConvert] = React.useState(true)
  const [geoMsg, setGeoMsg] = React.useState('')
  const g = project.adresseGeo
  const sansXY = project.sondages.filter((s) => !(ok(s.x) && ok(s.y))).length
  const placer = () => {
    const r = actions.placerAutourAdresse()
    if (r.erreur) toast.error('Placement impossible', { description: r.erreur })
    else toast.success(`${r.n} sondage${r.n > 1 ? 's' : ''} placé${r.n > 1 ? 's' : ''} autour de l’adresse`, { description: (r.crs ? 'Repère passé en Lambert-93. ' : '') + 'Grille automatique recentrée sur le point ; Ctrl+Z pour annuler.' })
  }
  const pos = g && isGeoref(project.crs) && project.crs !== 'wgs84' ? fromLonLat(project.crs, g.lon, g.lat) : null
  /** Enregistre l'adresse puis la géocode (Géoplateforme IGN) : le meilleur résultat devient la position du site */
  const localiser = async (v: string) => {
    setGeoMsg('')
    if (!v.trim()) return actions.setAdresse('')
    actions.setAdresse(v)
    try {
      const l = (await geocode(v.trim()))[0]
      if (!l) setGeoMsg('Adresse non localisée : précisez la commune ou le code postal.')
      else actions.setAdresse(v, l)
    } catch { setGeoMsg('Géocodage impossible (connexion ?) : l’adresse est enregistrée sans position.') }
  }
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Projet</CardTitle></CardHeader>
      <CardContent className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
        <Field label="Nom du projet"><TextInput className="h-9 border-input" value={project.name} onCommit={(v) => actions.setName(v || 'Projet')} /></Field>
        <Field label="N° de dossier" hint="Repris dans l’en-tête des coupes imprimables et le cartouche du plan d’implantation."><TextInput className="h-9 border-input" value={project.dossier ?? ''} placeholder="ex. TEA260426" onCommit={(v) => actions.setDossier(v)} /></Field>
        <Field label="Adresse du site" hint="Commune, adresse ou lieu-dit : reprise par le « Rapport risques naturels » de la page Aperçu."><div className="space-y-1.5"><TextInput className="h-9 border-input" value={project.adresse ?? ''} placeholder="ex. Route d’Épreville, 76110 Mentheville" onCommit={localiser} ariaLabel="Adresse du site" />{geoMsg ? <p className="text-xs text-destructive">{geoMsg}</p> : project.adresseGeo ? <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /><span>Localisé : <b className="font-medium text-foreground">{project.adresseGeo.label}</b> · {project.adresseGeo.lat.toFixed(5).replace('.', ',')} N, {project.adresseGeo.lon.toFixed(5).replace('.', ',')} E{pos ? ` · ${crsLabel(project.crs).split(' (')[0]} X ${Math.round(pos[0]).toLocaleString('fr-FR')} · Y ${Math.round(pos[1]).toLocaleString('fr-FR')}` : ''}</span></p> : null}
          {project.adresseGeo && sansXY > 0 && <Button variant="outline" size="sm" onClick={placer}><Crosshair /> Placer {sansXY} sondage{sansXY > 1 ? 's' : ''} sans coordonnées autour de ce point</Button>}</div></Field>
        </div>
        <div className="min-w-0 space-y-4">
        <Field label="Repère des coordonnées" hint={isGeoref(project.crs) ? 'Les fonds de carte du plan d’implantation (IGN, OpenStreetMap, Géorisques, BRGM) sont disponibles.' : 'Choisissez un repère géoréférencé pour afficher un fond de carte sous le plan d’implantation.'}>
          <Select value={CRS_LIST.some((c) => c.id === project.crs) ? project.crs : 'local'} onValueChange={(v) => {
            const has = project.sondages.some((s) => ok(s.x) && ok(s.y)), can = has && isGeoref(project.crs) && isGeoref(v)
            actions.setCrs(v, can && convert)
            if (can && convert) toast.success('Coordonnées converties', { description: `${crsLabel(project.crs)} → ${crsLabel(v)}` })
          }}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>{[...new Set(CRS_LIST.map((c) => c.group))].map((g) => <SelectGroup key={g}><SelectLabel>{g}</SelectLabel>{CRS_LIST.filter((c) => c.group === g).map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectGroup>)}</SelectContent>
          </Select>
        </Field>
        <label className="flex items-start gap-3"><Switch checked={convert} onCheckedChange={setConvert} className="mt-0.5" /><span><span className="text-sm font-medium">Convertir les coordonnées existantes</span><span className="block text-xs text-muted-foreground">Au changement de repère géoréférencé, les X / Y des sondages sont recalculés. Désactivé : seules l’interprétation et l’unité changent (utile pour corriger un repère mal choisi). Depuis le repère local, rien n’est converti.</span></span></label>
        <label className="flex items-start gap-3"><Switch checked={project.ngf} onCheckedChange={(v) => actions.setNgf(v)} className="mt-0.5" /><span><span className="text-sm font-medium">Saisir les niveaux d’eau en m NGF</span><span className="block text-xs text-muted-foreground">Nécessite la cote de tête du sondage. Le stockage reste en profondeur (m/TN).</span></span></label>
        </div>
      </CardContent>
    </Card>
  )
}

function ApplyDialog({ open, onOpenChange, profId }: { open: boolean; onOpenChange: (o: boolean) => void; profId: string }) {
  const project = useProject((s) => s.project)
  const groups = groupsOf(project)
  const [sel, setSel] = React.useState<Set<string>>(new Set())
  const [mode, setMode] = React.useState<ApplyMode>('empty')
  const [setGrp, setSetGrp] = React.useState(true)
  React.useEffect(() => { if (open) setSel(new Set(project.sondages.filter((s) => !s.strata.length).map((s) => s.id))) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const pname = project.profiles.find((p) => p.id === profId)?.name ?? ''
  const layers = profileLayers(project, profId)
  const run = () => {
    let r = { done: 0, skipped: 0 }
    useProject.getState().edit((d) => { r = applyProfile(d, profId, [...sel], mode, setGrp) })
    toast.success(`Profil « ${pname} » appliqué à ${r.done} sondage(s)`, { description: r.skipped ? `${r.skipped} ignoré(s) (déjà décrits ou sans limite).` : undefined })
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Appliquer « {pname} » aux sondages</DialogTitle><DialogDescription>Les strates sont créées d’après les toit/base des couches du profil, limitées au fond de chaque sondage.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" className="h-7" onClick={() => setSel(new Set(project.sondages.map((s) => s.id)))}>Tous</Button>
          <Button variant="outline" size="sm" className="h-7" onClick={() => setSel(new Set(project.sondages.filter((s) => !s.strata.length).map((s) => s.id)))}>Sans strates</Button>
          <Button variant="outline" size="sm" className="h-7" onClick={() => setSel(new Set())}>Aucun</Button>
          {groups.map((g) => <Button key={g} variant="outline" size="sm" className="h-7" onClick={() => setSel(new Set(project.sondages.filter((s) => s.grp === g).map((s) => s.id)))}>{g}</Button>)}
        </div>
        <div className="max-h-64 space-y-0.5 overflow-y-auto rounded-lg border p-2 scroll-thin">
          {project.sondages.map((s) => {
            const n = strataFromProfile(layers, sondageDepth(s))?.length ?? 0
            return (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50">
                <Checkbox checked={sel.has(s.id)} onCheckedChange={() => toggle(s.id)} />
                <span className="font-medium">{s.name}</span>
                {s.grp && <span className="text-xs text-muted-foreground">{s.grp}</span>}
                <span className="ml-auto text-xs text-muted-foreground">{s.strata.length ? `${s.strata.length} strate(s) → ${n}` : `aucune → ${n}`} · fond {sondageDepth(s).toFixed(1).replace('.', ',')} m</span>
              </label>
            )
          })}
        </div>
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><Checkbox checked={mode === 'replace'} onCheckedChange={(v) => setMode(v ? 'replace' : 'empty')} />Remplacer aussi les strates déjà saisies</label>
          <label className="flex items-center gap-2"><Checkbox checked={setGrp} onCheckedChange={(v) => setSetGrp(!!v)} />Affecter ce profil aux groupes concernés</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!sel.size} onClick={run}>Appliquer à {sel.size} sondage(s)</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
