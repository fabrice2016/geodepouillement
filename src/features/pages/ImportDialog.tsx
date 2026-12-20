import * as React from 'react'
import { FileUp, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { CATALOG, TEST } from '@/core/catalog'
import { parseNum, splitCells } from '@/lib/io'
import { decodeText } from '@/lib/coupes'
import { nameKey } from '@/lib/niveau'
import { emNfColumn, guess, isPressioBilan, rowKeeper, sondageColumnByContent, type Map1 } from '@/lib/mesuresMap'
import { actions, activeSondage, useProject } from '@/store/project'
import { essaisSous, rawActions } from '@/store/raw'
import { cn } from '@/lib/utils'

export function ImportDialog({ open, onOpenChange, defaultTest }: { open: boolean; onOpenChange: (o: boolean) => void; defaultTest: string }) {
  const project = useProject((s) => s.project)
  const active = activeSondage(project)
  const [text, setText] = React.useState('')
  const [fileName, setFileName] = React.useState('')
  const [maps, setMaps] = React.useState<Map1[]>([])
  const [replace, setReplace] = React.useState(false)
  const [create, setCreate] = React.useState(true)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const table = React.useMemo(() => text.split(/\r?\n/).filter((l) => l.trim()).map(splitCells), [text])
  const numericShare = (r: string[]) => r.filter((c) => parseNum(c) !== null).length / Math.max(1, r.length)
  const hasHeader = table.length > 0 && numericShare(table[0]) < 0.5
  const keep = React.useMemo(() => rowKeeper(hasHeader ? table[0] : null), [table, hasHeader])
  const body = React.useMemo(() => (hasHeader ? table.slice(1) : table).filter(keep), [table, hasHeader, keep])
  const onlyPressio = hasHeader && isPressioBilan(table[0])
  const ncol = Math.max(0, ...table.map((r) => r.length))
  const emNf = onlyPressio ? emNfColumn(table[0]) : -1 // bilan : « Em NF » remplace « Em » quand il est renseigné

  // proposer un mappage à chaque changement de contenu
  React.useEffect(() => {
    if (!table.length) { setMaps([]); return }
    if (hasHeader) {
      const m = Array.from({ length: ncol }, (_, i) => guess(table[0][i] ?? '', onlyPressio))
      if (!m.includes('sondage')) { const c = sondageColumnByContent(body, m, project.sondages.map((s) => s.name)); if (c >= 0) m[c] = 'sondage' } // colonne de noms de sondages non reconnue par son en-tête
      setMaps(m)
    } else setMaps(Array.from({ length: ncol }, (_, i) => (i === 0 ? 'z' : TEST[defaultTest]?.cols[i - 1] ? `p:${defaultTest}.${TEST[defaultTest].cols[i - 1].k}` : 'ignore')))
  }, [text, hasHeader, ncol, defaultTest, onlyPressio]) // eslint-disable-line react-hooks/exhaustive-deps

  const sdCol = maps.indexOf('sondage'), zCol = maps.indexOf('z')
  const items = React.useMemo(() => {
    const out: { sondage: string; test: string; row: Record<string, number | null> }[] = []
    if (zCol < 0) return out
    for (const r of body) {
      const z = parseNum(r[zCol] ?? '')
      if (z === null) continue
      const sondage = sdCol >= 0 ? (r[sdCol] ?? '').trim() : active?.name ?? ''
      if (!sondage) continue
      const by: Record<string, Record<string, number | null>> = {}
      maps.forEach((m, i) => {
        if (!m.startsWith('p:')) return
        const [t, k] = m.slice(2).split('.')
        const v = parseNum(r[i] ?? '')
        ;(by[t] ||= { z })[k] = v
      })
      if (emNf >= 0 && by.pressio && 'EM' in by.pressio) { const v = parseNum(r[emNf] ?? ''); if (v !== null && v > 0) by.pressio.EM = v }
      for (const [t, row] of Object.entries(by)) if (Object.entries(row).some(([k, v]) => k !== 'z' && v !== null)) out.push({ sondage, test: t, row })
    }
    return out
  }, [body, maps, sdCol, zCol, active, emNf])

  const summary = React.useMemo(() => {
    const m = new Map<string, number>()
    items.forEach((i) => m.set(i.test, (m.get(i.test) || 0) + 1))
    return [...m.entries()]
  }, [items])
  const nSd = new Set(items.map((i) => nameKey(i.sondage))).size
  const parSd = React.useMemo(() => { const m = new Map<string, { n: string; z: Set<number> }>(); items.forEach((i) => { const k = nameKey(i.sondage), e = m.get(k) ?? { n: i.sondage, z: new Set<number>() }; e.z.add(i.row.z as number); m.set(k, e) }); return [...m.values()].map((e) => [e.n, e.z.size] as [string, number]) }, [items]) // essais distincts (profondeurs) par sondage
  const unknown = [...new Set(items.map((i) => i.sondage))].filter((n) => !project.sondages.some((s) => nameKey(s.name) === nameKey(n)))

  const run = () => {
    if (onlyPressio) { // bilan déjà dépouillé : essais retenus dans Essais bruts, d'où les mesures, sondages et coupes se mettent à jour
      const b = rawActions.importBilan(items.filter((i) => i.test === 'pressio').map((i) => ({ sondage: i.sondage, row: i.row })), { replace, create }, fileName)
      toast.success(`${b.created} essai(s) pressiométrique(s) créé(s)${b.updated ? ` · ${b.updated} mis à jour` : ''}${b.removed ? ` · ${b.removed} remplacé(s)` : ''} dans Essais bruts`)
      setText(''); setFileName(''); onOpenChange(false); return
    }
    // mesures d'un sondage déjà alimentées par des essais bruts : écrites là, elles seraient écrasées au prochain recalcul.
    // Le pressiomètre passe alors par les essais bruts (comme un bilan) ; les autres types sont laissés de côté, avec un avertissement.
    const sdOf = (n: string) => project.sondages.find((s) => nameKey(s.name) === nameKey(n))
    const sous = (i: (typeof items)[number]) => { const sd = sdOf(i.sondage); return !!sd && essaisSous(project, sd.id, i.test).length > 0 }
    const viaBruts = items.filter((i) => i.test === 'pressio' && sous(i)), bloques = items.filter((i) => i.test !== 'pressio' && sous(i))
    const directs = items.filter((i) => !viaBruts.includes(i) && !bloques.includes(i))
    if (viaBruts.length) { const b = rawActions.importBilan(viaBruts.map((i) => ({ sondage: i.sondage, row: i.row })), { replace, create }, fileName); toast.info(`Pressiomètre : ${b.created} essai(s) créé(s)${b.updated ? `, ${b.updated} mis à jour` : ''} dans Essais bruts`, { description: 'Ces sondages ont déjà des essais bruts pressiométriques : les valeurs y sont importées.' }) }
    const r = directs.length ? actions.importRows(directs, { replace, create }) : { added: 0, created: 0 }
    if (bloques.length) { const sds = [...new Set(bloques.map((i) => `${i.sondage} (${TEST[i.test]?.label ?? i.test})`))]; toast.warning(`${bloques.length} mesure(s) non importée(s)`, { description: `Déjà calculées depuis des essais bruts : ${sds.slice(0, 6).join(', ')}${sds.length > 6 ? '…' : ''}. Importez-les dans Essais bruts.`, duration: 10000 }) }
    if (directs.length || !viaBruts.length) toast.success(`${r.added} mesure(s) importée(s)${r.created ? ` · ${r.created} sondage(s) créé(s)` : ''}`)
    setText('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Importer des mesures</DialogTitle>
          <DialogDescription>Collez un tableau (Excel, CSV, TSV) ou choisissez un fichier. Les en-têtes sont reconnus automatiquement ; ajustez si besoin. L’export « bilan » du pressiomètre (.txt) est lu directement : seules les lignes « Essai » sont gardées, pas les calibrages ni étalonnages. Chaque ligne va dans le sondage nommé dans la colonne « sondage » (tous les sondages du fichier sont traités) ; sans cette colonne, tout va dans <b>{active?.name ?? '—'}</b>.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><FileUp /> Choisir un fichier…</Button>
            <input ref={fileRef} type="file" hidden accept=".csv,.txt,.tsv,.dat,text/plain,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setFileName(f.name); setText(decodeText(await f.arrayBuffer())) }; e.target.value = '' }} />
            {hasHeader && table.length > 0 && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Wand2 className="h-3.5 w-3.5" /> En-têtes détectés</span>}
          </div>
          <Textarea rows={5} placeholder={'Sondage;z;EM;Pl\nSP01;3;6,2;0,7\nSP01;6;9,1;1,1'} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-xs" />
        </div>

        {table.length > 0 && (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-lg border scroll-thin">
              <Table>
                <TableHeader>
                  <TableRow>{Array.from({ length: ncol }, (_, i) => (
                    <TableHead key={i} className="min-w-40 py-2">
                      {hasHeader && <div className="mb-1 truncate font-semibold text-foreground">{table[0][i]}</div>}
                      <Select value={maps[i] ?? 'ignore'} onValueChange={(v) => setMaps((m) => m.map((x, j) => (j === i ? v : x)))}>
                        <SelectTrigger className={cn('h-8 text-xs', maps[i] === 'ignore' && 'text-muted-foreground')}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ignore">(ignorer)</SelectItem>
                          <SelectItem value="sondage">Sondage</SelectItem>
                          <SelectItem value="z">Profondeur z (m)</SelectItem>
                          <SelectItem value="p:pressio.Pls">Pressiomètre · Pl* importé (MPa)</SelectItem>
                          <SelectItem value="p:pressio.Pfs">Pressiomètre · Pf* importé (MPa)</SelectItem>
                          {CATALOG.map((t) => <SelectGroup key={t.key}><SelectLabel>{t.label}</SelectLabel>{t.cols.map((c) => <SelectItem key={t.key + c.k} value={`p:${t.key}.${c.k}`}>{t.label} · {c.l}{c.u ? ` (${c.u})` : ''}</SelectItem>)}</SelectGroup>)}
                        </SelectContent>
                      </Select>
                    </TableHead>
                  ))}</TableRow>
                </TableHeader>
                <TableBody>
                  {body.slice(0, 5).map((r, i) => <TableRow key={i}>{Array.from({ length: ncol }, (_, j) => <TableCell key={j} className="num py-1 text-xs">{r[j]}</TableCell>)}</TableRow>)}
                </TableBody>
              </Table>
              {body.length > 5 && <div className="border-t px-3 py-1 text-xs text-muted-foreground">Aperçu : {5} premières lignes sur {body.length} (toutes sont importées)</div>}
              {onlyPressio && <div className="border-t px-3 py-1 text-xs text-muted-foreground">Bilan déjà dépouillé : essais retenus dans Essais bruts, Pl* et Pf* du fichier conservés tels quels{emNf >= 0 ? ' ; EM prend la valeur « Em NF » quand elle est renseignée' : ''}. Modifiables ensuite dans Essais bruts (une saisie de Pl, Pf ou p0 reprend le calcul).</div>}
            </div>
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              {zCol < 0 ? <span className="text-destructive">Aucune colonne « profondeur z » : choisissez-la dans l’en-tête.</span>
                : items.length === 0 ? <span className="text-destructive">Aucune mesure exploitable : attribuez au moins une colonne à un essai.</span>
                : <>
                  {sdCol < 0 && <div className="mb-1 text-xs font-medium text-destructive">Aucune colonne « Sondage » : toutes les mesures iront dans {active?.name ?? '—'}. Attribuez « Sondage » à la colonne des noms pour répartir entre les sondages.</div>}
                  <b>{items.length}</b> mesure(s) dans <b>{nSd}</b> sondage(s) : {summary.map(([t, n]) => `${TEST[t].label} (${n})`).join(', ')}.
                  {nSd > 1 && <div className="mt-1 text-xs text-muted-foreground">Par sondage : {parSd.map(([n, c]) => `${n} (${c})`).join(', ')}</div>}
                  {unknown.length > 0 && <div className="mt-1 text-xs text-muted-foreground">{unknown.length} sondage(s) inconnu(s) : {unknown.slice(0, 6).join(', ')}{unknown.length > 6 ? '…' : ''}</div>}
                </>}
            </div>
            <div className="flex flex-wrap gap-5 text-sm">
              <label className="flex items-center gap-2"><Checkbox checked={create} onCheckedChange={(v) => setCreate(!!v)} /> Créer les sondages inconnus</label>
              <label className="flex items-center gap-2"><Checkbox checked={replace} onCheckedChange={(v) => setReplace(!!v)} /> Remplacer les mesures existantes de ces essais</label>
            </div>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!items.length} onClick={run}>Importer {items.length ? `(${items.length})` : ''}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
