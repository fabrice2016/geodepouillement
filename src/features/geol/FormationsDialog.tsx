import * as React from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { uid } from '@/core/geocore'
import { fromLonLat, toLonLat } from '@/lib/geo'
import { posOf } from '@/features/pages/Plan'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { formationAt, legendeAutour, type CharmForm } from './charm'
import { fmtD, l93, useSite } from './FeuilleInfo'

const cle = (f: CharmForm) => `${f.code}|${f.notation}`
const norm = (s: string) => s.trim().toLowerCase()

/** Propose les formations de la carte géologique (au droit des sondages, puis autour du chantier) comme couches du profil */
export function FormationsDialog({ open, onOpenChange, profId }: { open: boolean; onOpenChange: (v: boolean) => void; profId: string }) {
  const project = useProject((s) => s.project)
  const ch = project.geolCharm, site = useSite(), R = useUI((s) => s.geolR ?? 1000)
  const rows = React.useMemo(() => {
    if (!ch) return []
    const m = new Map<string, { f: CharmForm; sds: string[]; d: number }>()
    for (const sd of project.sondages) {
      const p = posOf(project, sd); if (p.auto) continue
      const ll = toLonLat(project.crs, p.x, p.y), q = ll && fromLonLat('lambert93', ll[0], ll[1]); if (!q) continue
      const f = formationAt(ch, q[0], q[1]); if (!f) continue
      const e = m.get(cle(f)) ?? { f, sds: [], d: 0 }; e.sds.push(sd.name); m.set(cle(f), e)
    }
    const c = site && l93(site)
    if (c) for (const { form: f, d } of legendeAutour(ch, c[0], c[1], R)) if (!m.has(cle(f))) m.set(cle(f), { f, sds: [], d })
    return [...m.values()].sort((a, b) => a.f.code - b.f.code)
  }, [ch, project, site, R])
  const exist = new Set(project.layers.filter((l) => l.prof === profId).map((l) => norm(l.name)))
  const [sel, setSel] = React.useState<Record<string, boolean>>({})
  React.useEffect(() => { if (open) setSel(Object.fromEntries(rows.map((r) => [cle(r.f), r.sds.length > 0 && !exist.has(norm(r.f.descr))]))) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = rows.filter((r) => sel[cle(r.f)]).length
  const add = () => {
    const pick = rows.filter((r) => sel[cle(r.f)] && !exist.has(norm(r.f.descr)))
    useProject.getState().edit((d) => { pick.forEach((r) => d.layers.push({ id: uid('L'), name: r.f.descr, color: r.f.rgb, prof: profId })) })
    toast.success(`${pick.length} couche(s) ajoutée(s) au profil`, { description: 'Ordonnez-les puis renseignez toit, base et lithologie.' })
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Formations de la carte géologique</DialogTitle><DialogDescription>BD Charm-50 (BRGM) : formations au droit des sondages, puis celles à moins de {R < 1000 ? `${R} m` : `${R / 1000} km`} du chantier. Les formations cochées deviennent des couches du profil (nom de la formation, couleur de la carte).</DialogDescription></DialogHeader>
        {!rows.length ? <p className="text-sm text-muted-foreground">Aucune formation trouvée : placez les sondages sur le plan ou localisez l’adresse du chantier.</p> :
          <ul className="max-h-[55vh] space-y-1 overflow-y-auto scroll-thin">
            {rows.map((r) => { const k = cle(r.f), deja = exist.has(norm(r.f.descr)); return (
              <li key={k}><label className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                <Checkbox className="mt-0.5" checked={!!sel[k] && !deja} disabled={deja} onCheckedChange={(v) => setSel((s) => ({ ...s, [k]: !!v }))} />
                <span className="mt-0.5 h-4 w-6 shrink-0 rounded-[3px] border border-foreground/30" style={{ background: r.f.rgb }} />
                <span className="min-w-0"><b className="font-semibold">{r.f.notation}</b> · {r.f.descr}
                  <span className="block text-xs text-muted-foreground">{deja ? 'Déjà dans le profil' : r.sds.length ? `Au droit de ${r.sds.join(', ')}` : fmtD(r.d).replace(/^à/, 'À') + ' du chantier'}</span></span>
              </label></li>) })}
          </ul>}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!n} onClick={add}>Ajouter {n || ''} couche{n > 1 ? 's' : ''}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
