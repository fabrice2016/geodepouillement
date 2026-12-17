import * as React from 'react'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { crsLabel } from '@/lib/geo'
import { nameKey, readNivellement, type NivRow } from '@/lib/niveau'
import { actions, useProject } from '@/store/project'
import { fmtNum } from '@/lib/utils'

/** Import d'un relevé de nivellement / d'implantation (Excel ou CSV : nom, X, Y, cote NGF) : met à jour les sondages du projet */
export function NivellementImport({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const project = useProject((s) => s.project)
  const file = React.useRef<HTMLInputElement>(null)
  const [rows, setRows] = React.useState<NivRow[] | null>(null)
  const [fname, setFname] = React.useState('')
  const [create, setCreate] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (!open) { setRows(null); setFname('') } }, [open])
  const byKey = new Map(project.sondages.map((s) => [nameKey(s.name), s]))
  const items = (rows ?? []).map((r) => ({ r, sd: byKey.get(nameKey(r.name)) }))
  const nFound = items.filter((i) => i.sd).length, nNew = items.length - nFound
  const load = async (f: File) => {
    setBusy(true)
    try {
      const r = await readNivellement(f)
      if (!r.length) { toast.error('Aucune ligne reconnue', { description: 'Attendu : une colonne de noms, puis X, Y et la cote NGF (en-tête libre).' }); return }
      setRows(r); setFname(f.name)
    } catch { toast.error('Fichier illisible', { description: 'Utilisez un classeur Excel (.xlsx, .xls) ou un fichier CSV.' }) } finally { setBusy(false) }
  }
  const apply = () => {
    const upd = items.filter((i) => i.sd).map((i) => ({ id: i.sd!.id, x: i.r.x, y: i.r.y, zt: i.r.z }))
    const add = create ? items.filter((i) => !i.sd).map((i) => ({ name: i.r.name, x: i.r.x, y: i.r.y, zt: i.r.z })) : []
    actions.applyNivellement(upd, add)
    toast.success(`Nivellement appliqué : ${upd.length} sondage(s) mis à jour${add.length ? `, ${add.length} créé(s)` : ''}`)
    onOpenChange(false)
  }
  const dec = (v: number | null, d: number) => (v === null ? '—' : fmtNum(v, d))
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Importer un nivellement</DialogTitle><DialogDescription>Fichier Excel ou CSV du topographe : nom du sondage, X, Y et cote NGF. Les noms préfixés (« IMPL,EM4 ») sont reconnus ; SP1, SP01 et sp 1 sont considérés identiques. Repère du projet : {crsLabel(project.crs)} — vérifiez que le fichier est dans le même repère.</DialogDescription></DialogHeader>
        <input ref={file} type="file" accept=".xlsx,.xlsm,.xls,.ods,.csv,.txt,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f) }} />
        {!rows ? (
          <button type="button" onClick={() => file.current?.click()} disabled={busy} className="grid w-full place-items-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground hover:bg-accent/40">
            <FileSpreadsheet className="h-8 w-8" /> {busy ? 'Lecture…' : 'Choisir un fichier Excel ou CSV'}
          </button>
        ) : <>
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="font-medium">{fname}</span><span className="text-muted-foreground">{items.length} ligne(s) · {nFound} retrouvée(s) dans le projet · {nNew} absente(s)</span>
            <Button size="xs" variant="outline" className="ml-auto" onClick={() => file.current?.click()}><Upload /> Autre fichier</Button></div>
          <div className="max-h-[45vh] overflow-auto rounded-lg border">
            <table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="px-2 py-1.5 text-left">Fichier</th><th className="px-2 py-1.5 text-left">Sondage du projet</th><th className="px-2 py-1.5 text-right">X (m)</th><th className="px-2 py-1.5 text-right">Y (m)</th><th className="px-2 py-1.5 text-right">Cote NGF (m)</th></tr></thead>
              <tbody>{items.map(({ r, sd }, i) => (
                <tr key={i} className="border-t"><td className="px-2 py-1">{r.raw}</td>
                  <td className="px-2 py-1">{sd ? <span className="font-medium">{sd.name}</span> : <span className={create ? 'text-primary' : 'text-muted-foreground'}>{create ? `nouveau : ${r.name}` : 'absent (ignoré)'}</span>}</td>
                  <td className="num px-2 py-1 text-right">{dec(r.x, 3)}</td><td className="num px-2 py-1 text-right">{dec(r.y, 3)}</td><td className="num px-2 py-1 text-right">{dec(r.z, 3)}</td></tr>))}</tbody></table>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={create} onCheckedChange={setCreate} />Créer les {nNew} sondage(s) absent(s) du projet</label>
        </>}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!rows || (!nFound && !(create && nNew))} onClick={apply}>Appliquer le nivellement</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
