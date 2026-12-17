import * as React from 'react'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { readCoupesFiles, type CoupeRow } from '@/lib/coupes'
import { nameKey } from '@/lib/niveau'
import { actions, useProject } from '@/store/project'
import { fmtNum } from '@/lib/utils'

/** Import des coupes (strates) depuis un fichier Excel / CSV : sondage, de, à, lithologie */
export function CoupesImport({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const project = useProject((s) => s.project)
  const file = React.useRef<HTMLInputElement>(null)
  const [rows, setRows] = React.useState<CoupeRow[] | null>(null)
  const [fname, setFname] = React.useState('')
  const [create, setCreate] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (!open) { setRows(null); setFname('') } }, [open])
  const known = new Set(project.sondages.map((s) => nameKey(s.name)))
  const layers = new Set(project.layers.map((l) => l.name.trim().toLowerCase()))
  const groups = React.useMemo(() => {
    const m = new Map<string, CoupeRow[]>()
    for (const r of rows ?? []) { const k = nameKey(r.sondage); m.set(k, [...(m.get(k) ?? []), r]) }
    return [...m.entries()].map(([k, rs]) => ({ k, name: rs[0].sondage, rs: [...rs].sort((a, b) => a.top - b.top), found: known.has(k) }))
  }, [rows, project.sondages]) // eslint-disable-line react-hooks/exhaustive-deps
  const newLayers = [...new Set((rows ?? []).map((r) => r.litho.trim().toLowerCase()))].filter((l) => !layers.has(l))
  const nApply = groups.filter((g) => g.found || create).length
  const load = async (fs: File[]) => {
    setBusy(true)
    try {
      const r = await readCoupesFiles(fs)
      if (!r.length) { toast.error('Aucune strate reconnue', { description: 'Attendu : un PDF ou un export texte (.txt) ou XML de coupes Jean Lutz, ou une colonne Sondage, une profondeur De, une profondeur À et la lithologie (en-tête libre).' }); return }
      setRows(r); setFname(fs.length > 1 ? `${fs.length} fichiers` : fs[0].name)
    } catch { toast.error('Fichier illisible', { description: 'Utilisez un classeur Excel (.xlsx, .xls), un fichier CSV, un export texte ou XML Jean Lutz ou un PDF avec texte.' }) } finally { setBusy(false) }
  }
  const apply = () => {
    const r = actions.applyCoupes(rows!, { create, key: nameKey })
    toast.success(`Coupes importées : ${r.strates} strate(s) sur ${r.sondages} sondage(s)${r.crees ? `, ${r.crees} sondage(s) créé(s)` : ''}${r.couches ? `, ${r.couches} lithologie(s) ajoutée(s)` : ''}`)
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Importer des coupes (strates)</DialogTitle><DialogDescription>Fichier Excel ou CSV avec une ligne par strate : sondage, profondeur de début, profondeur de fin (m/TN) et lithologie (une colonne « nappe » facultative est aussi lue) — ou PDF de coupes Jean Lutz (EXGTE), un forage par page, ou export texte (.txt) ou XML (.epf.xml) Jean Lutz, un forage par fichier : plusieurs fichiers peuvent être choisis ensemble. Le texte et le PDF reprennent aussi X, Y et Z ; le XML n'a pas de nom de sondage, il est tiré du nom du fichier (ASP1.epf.xml → SP1). Les lithologies sont rapprochées de celles du projet par leur nom ; les nouvelles sont créées. La coupe des sondages concernés est remplacée.</DialogDescription></DialogHeader>
        <input ref={file} type="file" multiple accept=".xlsx,.xlsm,.xls,.ods,.csv,.txt,.xml,.pdf,text/csv,application/pdf" className="hidden" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void load(fs) }} />
        {!rows ? (
          <button type="button" onClick={() => file.current?.click()} disabled={busy} className="grid w-full place-items-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground hover:bg-accent/40">
            <FileSpreadsheet className="h-8 w-8" /> {busy ? 'Lecture…' : 'Choisir un fichier Excel, CSV, texte, XML ou PDF'}
          </button>
        ) : <>
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="font-medium">{fname}</span><span className="text-muted-foreground">{rows.length} strate(s) · {groups.length} sondage(s) · {newLayers.length} nouvelle(s) lithologie(s)</span>
            <Button size="xs" variant="outline" className="ml-auto" onClick={() => file.current?.click()}><Upload /> Autre fichier</Button></div>
          <div className="max-h-[45vh] overflow-auto rounded-lg border">
            <table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="px-2 py-1.5 text-left">Sondage</th><th className="px-2 py-1.5 text-left">Dans le projet</th><th className="px-2 py-1.5 text-right">Strates</th><th className="px-2 py-1.5 text-left">Coupe</th></tr></thead>
              <tbody>{groups.map((g) => (
                <tr key={g.k} className="border-t align-top"><td className="px-2 py-1 font-medium">{g.name}</td>
                  <td className="px-2 py-1">{g.found ? 'oui (coupe remplacée)' : <span className={create ? 'text-primary' : 'text-muted-foreground'}>{create ? 'créé' : 'absent (ignoré)'}</span>}</td>
                  <td className="num px-2 py-1 text-right">{g.rs.length}</td>
                  <td className="px-2 py-1 text-xs text-muted-foreground">{g.rs.map((r) => `${fmtNum(r.top, 2)}–${fmtNum(r.base, 2)} ${r.litho}`).join(' · ')}</td></tr>))}</tbody></table>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={create} onCheckedChange={setCreate} />Créer les sondages absents du projet</label>
        </>}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!rows || !nApply} onClick={apply}>Importer {rows ? `${nApply} coupe(s)` : ''}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
