import * as React from 'react'
import { Plus, Trash2, Copy, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { ok } from '@/core/geocore'
import { CRS_LIST, crsLabel, isGeoref } from '@/lib/geo'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SeuilsPanel } from './SeuilsPanel'
import { Field, NumInput, PageHeader, TextInput } from '@/components/common'
import { confirm } from '@/components/confirm'
import { PARD } from '@/core/geocore'
import type { CalcPar } from '@/core/types'
import { uid } from '@/core/geocore'
import { actions, useProject } from '@/store/project'

export function ReferentielPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <PageHeader title="Couches & paramètres" description="Le référentiel commun à tout le projet : lithologies (couleur, poids volumique, K₀) et constantes qui alimentent σv₀, u₀, σ’v₀, p₀, qt, N60, OCR…" />
      <Tabs defaultValue={(['couches', 'calcul', 'seuils', 'site'] as string[]).find((t) => location.hash.endsWith('/' + t)) ?? 'couches'}>
        <TabsList><TabsTrigger value="couches">Couches</TabsTrigger><TabsTrigger value="calcul">Paramètres de calcul</TabsTrigger><TabsTrigger value="seuils">Seuils d’interprétation</TabsTrigger><TabsTrigger value="site">Projet</TabsTrigger></TabsList>
        <TabsContent value="couches"><Layers /></TabsContent>
        <TabsContent value="calcul"><Calc /></TabsContent>
        <TabsContent value="seuils"><SeuilsPanel /></TabsContent>
        <TabsContent value="site"><Site /></TabsContent>
      </Tabs>
    </div>
  )
}

function Layers() {
  const project = useProject((s) => s.project)
  const [prof, setProf] = React.useState(project.profiles[0].id)
  const pid = project.profiles.some((p) => p.id === prof) ? prof : project.profiles[0].id
  const layers = project.layers.filter((l) => l.prof === pid)
  const used = (id: string) => project.sondages.reduce((n, s) => n + s.strata.filter((t) => t.layerId === id).length, 0)
  const edit = useProject.getState().edit
  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><CardTitle className="text-base">Lithologies</CardTitle><CardDescription>Un profil de sol est un jeu de couches, affectable à des groupes de sondages. Les strates de même nom sont regroupées dans la synthèse.</CardDescription></div>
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
        <Table>
          <TableHeader><TableRow><TableHead className="w-14">Couleur</TableHead><TableHead>Nom</TableHead><TableHead className="w-32 text-right">γ (kN/m³)</TableHead><TableHead className="w-28 text-right">K₀</TableHead><TableHead className="w-20 text-right">Strates</TableHead><TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {layers.map((l) => (
              <TableRow key={l.id}>
                <TableCell><input type="color" value={l.color} onChange={(e) => actions.updateLayer(l.id, { color: e.target.value })} aria-label={`Couleur de ${l.name}`} className="h-7 w-9 cursor-pointer rounded border bg-transparent p-0.5" /></TableCell>
                <TableCell><TextInput value={l.name} onCommit={(v) => v.trim() && actions.updateLayer(l.id, { name: v.trim() })} ariaLabel="Nom de la couche" className="font-medium" /></TableCell>
                <TableCell><NumInput value={l.gam} decimals={1} min={5} max={30} placeholder={String(project.par.gam ?? PARD.gam).replace('.', ',')} onCommit={(v) => actions.updateLayer(l.id, { gam: v ?? undefined })} /></TableCell>
                <TableCell><NumInput value={l.k0} decimals={2} min={0.1} max={3} placeholder={String(project.par.k0 ?? PARD.k0).replace('.', ',')} onCommit={(v) => actions.updateLayer(l.id, { k0: v ?? undefined })} /></TableCell>
                <TableCell className="num text-right text-muted-foreground">{used(l.id)}</TableCell>
                <TableCell><Button variant="ghost" size="icon-sm" aria-label="Supprimer" className="text-muted-foreground hover:text-destructive" onClick={async () => { const n = used(l.id); if (!n || await confirm(`Supprimer « ${l.name} » ?`, `${n} strate(s) utilisant cette couche seront supprimées.`, { action: 'Supprimer', danger: true })) actions.deleteLayer(l.id) }}><Trash2 /></Button></TableCell>
              </TableRow>
            ))}
            {!layers.length && <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Aucune couche dans ce profil.</TableCell></TableRow>}
          </TableBody>
        </Table>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => actions.addLayer(pid)}><Plus /> Ajouter une couche</Button>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />γ et K₀ vides : valeurs par défaut du projet (grisées). Elles servent au calcul des contraintes effectives le long du sondage.</p>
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
  return (
    <Card className="max-w-xl">
      <CardHeader><CardTitle className="text-base">Projet</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <Field label="Nom du projet"><TextInput className="h-9 border-input" value={project.name} onCommit={(v) => actions.setName(v || 'Projet')} /></Field>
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
      </CardContent>
    </Card>
  )
}
