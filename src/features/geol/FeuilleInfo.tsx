import * as React from 'react'
import { BookOpen, FileUp, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { confirm } from '@/components/confirm'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { fromLonLat, toLonLat } from '@/lib/geo'
import { posOf } from '@/features/pages/Plan'
import { feuilleGeol, libFeuille, type Feuille } from './feuille'
import { importCharm, legendeAutour, RAYONS, type Charm } from './charm'

/** Position du chantier en WGS84 : adresse localisée, sinon centre des sondages placés */
export function useSite(): { lon: number; lat: number } | null {
  const project = useProject((s) => s.project)
  return React.useMemo(() => {
    const g = project.adresseGeo
    if (g) return { lon: g.lon, lat: g.lat }
    const l = project.sondages.map((s) => posOf(project, s)).filter((p) => !p.auto)
    if (!l.length) return null
    const q = toLonLat(project.crs, l.reduce((t, p) => t + p.x, 0) / l.length, l.reduce((t, p) => t + p.y, 0) / l.length)
    return q ? { lon: q[0], lat: q[1] } : null
  }, [project])
}
export const l93 = (s: { lon: number; lat: number }) => fromLonLat('lambert93', s.lon, s.lat)
export const fmtD = (d: number) => (d === 0 ? 'au droit du site' : `à ${d < 100 ? Math.max(10, Math.round(d / 10) * 10) : Math.round(d / 50) * 50} m`)

/** Légende des formations (BD Charm-50) à moins de `r` m d'un point Lambert-93 */
export function GeolLegende({ ch, x, y, r, className }: { ch: Charm; x: number; y: number; r: number; className?: string }) {
  const l = React.useMemo(() => legendeAutour(ch, x, y, r), [ch, x, y, r])
  if (!l.length) return <p className="text-xs text-muted-foreground">Aucune formation dans ce rayon (hors de la zone importée ?).</p>
  return (
    <ul className={className ?? 'space-y-1'} aria-label="Légende géologique">
      {l.map(({ form: f, d }) => (
        <li key={f.code + f.notation} className="flex items-start gap-2 text-xs">
          <span className="mt-0.5 h-3.5 w-5 shrink-0 rounded-[3px] border border-foreground/30" style={{ background: f.rgb }} />
          <span className="min-w-0"><b className="font-semibold">{f.notation}</b> · {f.descr}<span className={d === 0 ? ' font-medium text-primary' : ' text-muted-foreground'}> ({fmtD(d)})</span></span>
        </li>
      ))}
    </ul>
  )
}

/** Bouton d'import du fichier BD Charm-50 du département (zip InfoTerre, ou .shp + .dbf des formations) */
export function CharmImport({ site, label }: { site: { lon: number; lat: number }; label?: string }) {
  const ref = React.useRef<HTMLInputElement>(null)
  const [busy, setBusy] = React.useState(false)
  const go = async (files: File[]) => {
    const c = l93(site); if (!c) return
    setBusy(true)
    try {
      const ch = await importCharm(files, c)
      useProject.getState().edit((d) => { d.geolCharm = ch })
      toast.success('Carte géologique importée', { description: `${ch.forms.length} formations dans un rayon de ${ch.rayon / 1000} km autour du chantier.` })
    } catch (e) { toast.error('Import impossible', { description: (e as Error).message }) } finally { setBusy(false) }
  }
  return <>
    <input ref={ref} type="file" multiple accept=".zip,.shp,.dbf" className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void go(f) }} />
    <Button size="xs" variant="outline" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />} {label ?? 'Importer la BD Charm-50…'}</Button>
  </>
}

/** Feuille géologique au 1/50 000 du chantier, lien vers sa notice (BRGM) et légende des formations autour du chantier (BD Charm-50 importée) */
export function FeuilleInfo() {
  const site = useSite()
  const ch = useProject((s) => s.project.geolCharm)
  const r = useUI((s) => s.geolR ?? 1000)
  const [st, setSt] = React.useState<{ f: Feuille | null; err?: boolean } | null>(null)
  React.useEffect(() => {
    if (!site) return
    const ac = new AbortController(); setSt(null)
    feuilleGeol(site.lon, site.lat, ac.signal).then((f) => setSt({ f }), (e) => { if ((e as Error).name !== 'AbortError') setSt({ f: null, err: true }) })
    return () => ac.abort()
  }, [site?.lon, site?.lat]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!site) return <p className="text-[11px] text-muted-foreground">Localisez l’adresse du chantier (Couches & paramètres › Projet) pour trouver sa feuille géologique.</p>
  const c = l93(site)
  return (
    <div className="space-y-2 rounded-md bg-muted/40 p-2 text-xs">
      <div className="flex items-start gap-2">
        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        {!st ? <span className="text-muted-foreground">Recherche de la feuille géologique…</span>
          : st.err ? <span className="text-muted-foreground">Service du BRGM injoignable.</span>
          : !st.f ? <span className="text-muted-foreground">Aucune feuille au 1/50 000 ne couvre le chantier.</span>
          : <span>Carte géologique au 1/50 000 : <b className="font-semibold">{libFeuille(st.f).replace(/^f/, 'F')}</b> · <a href={st.f.notice} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">notice (PDF)</a></span>}
      </div>
      {ch && c ? <>
        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <span className="font-semibold">Légende autour du chantier</span>
          <Select value={String(r)} onValueChange={(v) => useUI.getState().set({ geolR: +v })}>
            <SelectTrigger className="h-7 w-24 text-xs" aria-label="Rayon de la légende"><SelectValue /></SelectTrigger>
            <SelectContent>{RAYONS.filter((x) => x <= ch.rayon).map((x) => <SelectItem key={x} value={String(x)}>{x < 1000 ? `${x} m` : `${x / 1000} km`}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <GeolLegende ch={ch} x={c[0]} y={c[1]} r={r} />
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>BD Charm-50 (BRGM) · importée le {ch.date}</span>
          <span className="flex gap-1"><CharmImport site={site} label="Remplacer" />
            <Button size="icon-sm" variant="ghost" aria-label="Retirer la carte géologique importée" onClick={async () => { if (await confirm('Retirer la carte géologique importée ?', 'La légende et les propositions de formations ne seront plus disponibles.', { action: 'Retirer', danger: true })) useProject.getState().edit((d) => { delete d.geolCharm }) }}><Trash2 /></Button></span>
        </div>
      </> : <div className="space-y-1.5 border-t pt-2">
        <p className="text-muted-foreground">Pour la légende colorée des formations autour du chantier, importez la BD Charm-50 du département (zip téléchargé sur InfoTerre).</p>
        <CharmImport site={site} />
      </div>}
    </div>
  )
}
