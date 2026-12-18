import * as React from 'react'
import { FileSpreadsheet, ImagePlus, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { readCoupesFiles, type CoupeRow } from '@/lib/coupes'
import { parseCoupeOcr } from '@/lib/coupesImage'
import { parseNum } from '@/lib/io'
import { nameKey } from '@/lib/niveau'
import { actions, useProject } from '@/store/project'
import { CP_INIT, useUI } from '@/store/ui'
import { engine } from '@/core/raw/api'
import { fmtNum } from '@/lib/utils'

/** Import des coupes (strates) depuis un fichier Excel / CSV : sondage, de, à, lithologie */
export function CoupesImport({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const project = useProject((s) => s.project)
  const file = React.useRef<HTMLInputElement>(null)
  const [rows, setRows] = React.useState<CoupeRow[] | null>(null)
  const [fname, setFname] = React.useState('')
  const [create, setCreate] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [ocr, setOcr] = React.useState<string[] | null>(null) // notes de la lecture d'une image (null : pas une image)
  React.useEffect(() => { if (!open) { setRows(null); setFname(''); setOcr(null) } }, [open])
  const known = new Set(project.sondages.map((s) => nameKey(s.name)))
  const layers = new Set(project.layers.map((l) => l.name.trim().toLowerCase()))
  const groups = React.useMemo(() => {
    const m = new Map<string, CoupeRow[]>()
    for (const r of rows ?? []) { const k = nameKey(r.sondage); m.set(k, [...(m.get(k) ?? []), r]) }
    return [...m.entries()].map(([k, rs]) => ({ k, name: rs[0].sondage, rs: [...rs].sort((a, b) => a.top - b.top), found: known.has(k) }))
  }, [rows, project.sondages]) // eslint-disable-line react-hooks/exhaustive-deps
  const newLayers = [...new Set((rows ?? []).map((r) => r.litho.trim().toLowerCase()))].filter((l) => !layers.has(l))
  const nApply = groups.filter((g) => g.found || create).length
  const isImg = (f: File) => /^image\//.test(f.type) || /\.(png|jpe?g|bmp|webp|gif)$/i.test(f.name)
  const loadImage = async (f: File) => {
    setBusy(true)
    try {
      const { ocrImage } = await import('@/lib/ocr')
      const res = parseCoupeOcr(await ocrImage(f))
      if (!res.rows.length) { toast.error('Aucun tableau de couches reconnu', { description: res.notes[0] ?? 'Collez un tableau avec des colonnes SP1, SP2… et les lignes « profondeur base » (cote).' }); return }
      setRows(res.rows); setFname(f.name || 'Image collée'); setOcr(res.notes)
    } catch { toast.error('Image illisible', { description: 'Le moteur de lecture n’a pas pu démarrer (connexion nécessaire la première fois).' }) } finally { setBusy(false) }
  }
  // Ctrl+V d'une capture d'écran, tant que la boîte est ouverte
  React.useEffect(() => {
    if (!open) return
    const on = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => /^image\//.test(x.type)); if (f) { e.preventDefault(); void loadImage(f) } }
    window.addEventListener('paste', on); return () => window.removeEventListener('paste', on)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Colonne stratigraphique : une ligne par couche du tableau (Couche 0, 1, 2…), avec la lithologie du projet à lui attribuer pour tous les sondages */
  const strati = React.useMemo(() => {
    const m = new Map<number, { n: number; nb: number; names: Map<string, number> }>()
    for (const r of rows ?? []) if (r.couche !== undefined) { const e = m.get(r.couche) ?? { n: r.couche, nb: 0, names: new Map() }; e.nb++; e.names.set(r.litho, (e.names.get(r.litho) ?? 0) + 1); m.set(r.couche, e) }
    return [...m.values()].sort((a, b) => a.n - b.n).map((e) => ({ n: e.n, nb: e.nb, litho: [...e.names.entries()].sort((a, b) => b[1] - a[1])[0][0] }))
  }, [rows])
  const setCouche = (n: number, litho: string) => setRows((rs) => (rs ?? []).map((r) => (r.couche === n ? { ...r, litho } : r)))
  const edit = (row: CoupeRow, patch: Partial<CoupeRow>) => setRows((rs) => (rs ?? []).map((r) => (r === row ? { ...r, ...patch, doute: false } : r)))
  const load = async (fs: File[]) => {
    if (fs.length === 1 && isImg(fs[0])) { await loadImage(fs[0]); return }
    setOcr(null)
    setBusy(true)
    try {
      const r = await readCoupesFiles(fs)
      if (!r.length) { toast.error('Aucune strate reconnue', { description: 'Attendu : un PDF ou un export texte (.txt) ou XML de coupes Jean Lutz, ou une colonne Sondage, une profondeur De, une profondeur À et la lithologie (en-tête libre).' }); return }
      setRows(r); setFname(fs.length > 1 ? `${fs.length} fichiers` : fs[0].name)
    } catch { toast.error('Fichier illisible', { description: 'Utilisez un classeur Excel (.xlsx, .xls), un fichier CSV, un export texte ou XML Jean Lutz ou un PDF avec texte.' }) } finally { setBusy(false) }
  }
  const apply = () => {
    const r = actions.applyCoupes(rows!, { create, key: nameKey })
    // figuré d'origine → figuré des coupes imprimables, sans remplacer un figuré déjà choisi pour la lithologie
    const u = useUI.getState(), lit = { ...(u.cp.lit ?? {}) }
    let nf = 0
    for (const [lid, nom] of Object.entries(r.figs)) { if (lit[lid]?.fig) continue; const k = engine.coupeApi.cpAutoFig(nom); if (k) { lit[lid] = { ...(lit[lid] ?? {}), fig: k }; nf++ } }
    if (nf) u.set({ cp: { ...CP_INIT, ...u.cp, lit } })
    toast.success(`Coupes importées : ${r.strates} strate(s) sur ${r.sondages} sondage(s)${r.crees ? `, ${r.crees} sondage(s) créé(s)` : ''}${r.couches ? `, ${r.couches} lithologie(s) ajoutée(s)` : ''}${r.outils ? `, outil de forage repris sur ${r.outils} sondage(s)` : ''}${r.nappes ? `, nappe reprise sur ${r.nappes} sondage(s)` : ''}${r.eaux ? `, ${r.eaux} autre(s) niveau(x) d’eau dans l’équipement` : ''}${nf ? `, ${nf} figuré(s) repris` : ''}`)
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Importer des coupes (strates)</DialogTitle><DialogDescription>Fichier Excel ou CSV avec une ligne par strate : sondage, profondeur de début, profondeur de fin (m/TN) et lithologie (une colonne « nappe » facultative est aussi lue) — ou PDF de coupes Jean Lutz (EXGTE), un forage par page, ou capture d’un tableau de couches collée avec Ctrl+V (lecture OCR, à vérifier), ou export texte (.txt) ou XML (.epf.xml) Jean Lutz, un forage par fichier : plusieurs fichiers peuvent être choisis ensemble. Le texte et le PDF reprennent aussi X, Y et Z ; le XML n'a pas de nom de sondage, il est tiré du nom du fichier (ASP1.epf.xml → SP1), et il donne en plus l'outil de forage et son diamètre (Équipement du forage), le figuré de chaque couche (coupes imprimables) et le niveau d'eau (le niveau stabilisé s'il est indiqué devient la nappe, avec la date du relevé, les autres vont dans les niveaux d'eau mesurés de l'équipement ; « Néant » efface la nappe). Les lithologies sont rapprochées de celles du projet par leur nom ; les nouvelles sont créées. La coupe des sondages concernés est remplacée.</DialogDescription></DialogHeader>
        <input ref={file} type="file" multiple accept=".xlsx,.xlsm,.xls,.ods,.csv,.txt,.xml,.pdf,image/*,text/csv,application/pdf" className="hidden" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void load(fs) }} />
        {!rows ? (
          <button type="button" onClick={() => file.current?.click()} disabled={busy} className="grid w-full place-items-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground hover:bg-accent/40">
            <FileSpreadsheet className="h-8 w-8" /> {busy ? 'Lecture… (une image prend quelques secondes)' : <>Choisir un fichier Excel, CSV, texte, XML ou PDF<span className="flex items-center gap-1 text-xs"><ImagePlus className="h-4 w-4" /> ou collez une capture d’écran (Ctrl+V)</span></>}
          </button>
        ) : <>
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="font-medium">{fname}</span><span className="text-muted-foreground">{rows.length} strate(s) · {groups.length} sondage(s) · {newLayers.length} nouvelle(s) lithologie(s)</span>
            <Button size="xs" variant="outline" className="ml-auto" onClick={() => file.current?.click()}><Upload /> Autre fichier</Button></div>
          {ocr && <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
            <b>Lecture par reconnaissance de texte</b> : vérifiez et corrigez les valeurs ci-dessous avant d’importer ; les cellules en orange sont douteuses.
            {ocr.length > 0 && <ul className="mt-1 list-disc pl-4 text-muted-foreground">{ocr.slice(0, 8).map((n, i) => <li key={i}>{n}</li>)}</ul>}</div>}
          {ocr && strati.length > 0 && <div className="rounded-lg border p-2.5">
            <div className="mb-1.5 text-xs font-medium">Lithologie du projet à attribuer à chaque couche du tableau (appliquée à tous les sondages)</div>
            <div className="grid gap-1.5 sm:grid-cols-2">{strati.map((c) => (
              <label key={c.n} className="flex items-center gap-2 text-xs"><span className="w-20 shrink-0 text-muted-foreground">Couche {c.n} <span className="opacity-70">({c.nb})</span></span>
                <Input key={c.litho} list="coupes-litho" className="h-8" defaultValue={c.litho} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.litho) setCouche(c.n, v) }} /></label>))}</div>
          </div>}
          <datalist id="coupes-strat">{[...new Set([...project.sondages.flatMap((x) => x.strata.map((t) => t.strat ?? '')), ...(rows ?? []).map((r) => r.strat ?? '')].filter(Boolean))].map((n) => <option key={n} value={n} />)}</datalist>
          <datalist id="coupes-litho">{project.layers.map((l) => l.name).filter((n, i, a) => a.indexOf(n) === i).map((n) => <option key={n} value={n} />)}</datalist>
          {ocr ? <div className="max-h-[45vh] overflow-auto rounded-lg border">
            <table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="px-2 py-1.5 text-left">Sondage</th><th className="px-2 py-1.5 text-right">Toit (m)</th><th className="px-2 py-1.5 text-right">Base (m)</th><th className="px-2 py-1.5 text-left">Lithologie</th><th className="px-2 py-1.5 text-left">Stratigraphie</th><th className="w-8" /></tr></thead>
              <tbody>{[...rows].sort((p, q) => (nameKey(p.sondage) < nameKey(q.sondage) ? -1 : nameKey(p.sondage) > nameKey(q.sondage) ? 1 : p.top - q.top)).map((r, i) => (
                <tr key={`${r.sondage}|${r.top}|${r.base}|${r.litho}|${i}`} className="border-t">
                  <td className="px-1 py-0.5"><Input className="h-8 w-24" defaultValue={r.sondage} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.sondage && edit(r, { sondage: e.target.value.trim() })} /></td>
                  <td className="px-1 py-0.5"><Input className="h-8 w-20 text-right" defaultValue={fmtNum(r.top, 2)} onBlur={(e) => { const v = parseNum(e.target.value); if (v !== null && v !== r.top) edit(r, { top: v }) }} /></td>
                  <td className="px-1 py-0.5"><Input className={`h-8 w-20 text-right ${r.doute ? 'border-amber-500 bg-amber-500/10' : ''}`} defaultValue={fmtNum(r.base, 2)} onBlur={(e) => { const v = parseNum(e.target.value); if (v !== null && v !== r.base) edit(r, { base: v }) }} /></td>
                  <td className="px-1 py-0.5"><Input className="h-8" list="coupes-litho" defaultValue={r.litho} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.litho && edit(r, { litho: e.target.value.trim() })} /></td>
                  <td className="px-1 py-0.5"><Input className="h-8" list="coupes-strat" defaultValue={r.strat ?? ''} placeholder="ex. Alluvions anciennes" onBlur={(e) => e.target.value.trim() !== (r.strat ?? '') && edit(r, { strat: e.target.value.trim() || undefined })} /></td>
                  <td className="px-1"><Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Retirer cette strate" onClick={() => setRows((rs) => { const n = (rs ?? []).filter((x) => x !== r); return n.length ? n : null })}><Trash2 /></Button></td></tr>))}</tbody></table>
          </div> : (
          <div className="max-h-[45vh] overflow-auto rounded-lg border">
            <table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="px-2 py-1.5 text-left">Sondage</th><th className="px-2 py-1.5 text-left">Dans le projet</th><th className="px-2 py-1.5 text-right">Strates</th><th className="px-2 py-1.5 text-left">Coupe</th></tr></thead>
              <tbody>{groups.map((g) => (
                <tr key={g.k} className="border-t align-top"><td className="px-2 py-1 font-medium">{g.name}</td>
                  <td className="px-2 py-1">{g.found ? 'oui (coupe remplacée)' : <span className={create ? 'text-primary' : 'text-muted-foreground'}>{create ? 'créé' : 'absent (ignoré)'}</span>}</td>
                  <td className="num px-2 py-1 text-right">{g.rs.length}</td>
                  <td className="px-2 py-1 text-xs text-muted-foreground">{g.rs.map((r) => `${fmtNum(r.top, 2)}–${fmtNum(r.base, 2)} ${r.litho}${r.fig ? ` [${r.fig}]` : ''}`).join(' · ')}
                    {g.rs[0].outil && <div className="mt-0.5 text-foreground/80">Outil : {g.rs[0].outil.txt ?? g.rs[0].outil.k}{g.rs[0].outil.k ? '' : ' (non reconnu : repris dans l’en-tête des coupes)'}</div>}
                    {g.rs[0].eaux && <div className="mt-0.5 text-foreground/80">Eau : {g.rs[0].sec ? `néant (${g.rs[0].eaux.map((e) => e.txt).join(' ; ')})` : g.rs[0].eaux.map((e) => `${fmtNum(e.z, 2)} m${e.txt ? ` ${e.txt}` : ''}${e.date ? ` le ${e.date.split('-').reverse().join('/')}` : ''}${e.z === g.rs[0].nappe ? ' (nappe)' : g.rs[0].autres?.some((a) => a.z === e.z) ? ' (équipement)' : ''}`).join(' · ')}</div>}</td></tr>))}</tbody></table>
          </div>
          )}
          <label className="flex items-center gap-2 text-sm"><Switch checked={create} onCheckedChange={setCreate} />Créer les sondages absents du projet</label>
        </>}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button><Button disabled={!rows || !nApply} onClick={apply}>Importer {rows ? `${nApply} coupe(s)` : ''}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
