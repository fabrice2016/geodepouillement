import * as React from 'react'
import { AlertTriangle, Copy, Drill, Gauge, Plus, Trash2 } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useUI } from '@/store/ui'
import { ForeusesTab } from './ForeusesTab'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { EmptyState, Field, NumInput, PageHeader, DateInput } from '@/components/common'
import { confirm } from '@/components/confirm'
import { PE_METHODES, SONDE_CAT, depOf, sondeCalc, type Sonde } from '@/core/raw/api'
import { ok } from '@/core/geocore'
import { parseNum, splitCells } from '@/lib/io'
import { sondeActions } from '@/store/raw'
import { useProject } from '@/store/project'
import { cn, fmtNum } from '@/lib/utils'
import { XYChart } from './charts'

const UNITS: Record<string, string> = { MPa: 'MPa', bar: 'bar', kPa: 'kPa' }
const geo: [string, string, string, string][] = [
  ['lc', 'lc : longueur de la cellule centrale', 'mm', 'B.4.2.2'], ['di', 'di : diamètre intérieur du tube d’étalonnage', 'mm', 'B.4.2.2'],
  ['dc', 'dc : diamètre extérieur de la cellule (tube fendu)', 'mm', 'D.5.2.3'], ['dci', 'dci : diamètre de la partie interne (tube fendu)', 'mm', 'D.5.2.3'],
  ['pm', 'pm : résistance propre de la membrane', 'MPa', ''], ['pel', 'pel : résistance propre de la sonde', 'MPa', ''],
]

/** Page « Étalonnage & calibrage » : sondes pressiométriques et foreuses des paramètres de forage */
export function SondesPage() {
  const tab = useUI((s) => s.etalTab ?? 'sondes')
  return (
    <div className="space-y-4 p-3">
      <PageHeader title="Étalonnage & calibrage" description="Bibliothèque du matériel : sondes pressiométriques (calibrage et étalonnage, NF EN ISO 22476‑4) et foreuses des paramètres de forage (constantes et étalonnage à vide, NF EN ISO 22476‑15). Modifier un étalonnage recalcule les essais rattachés." />
      <Tabs value={tab} onValueChange={(v) => useUI.getState().set({ etalTab: v as 'sondes' | 'forage' })}>
        <TabsList><TabsTrigger value="sondes"><Gauge /> Sondes pressiométriques</TabsTrigger><TabsTrigger value="forage"><Drill /> Paramètres de forage</TabsTrigger></TabsList>
        <TabsContent value="sondes" className="mt-4"><SondesTab /></TabsContent>
        <TabsContent value="forage" className="mt-4"><ForeusesTab /></TabsContent>
      </Tabs>
    </div>
  )
}

function SondesTab() {
  const project = useProject((s) => s.project)
  const { sondes, essais } = depOf(project)
  const [selId, setSelId] = React.useState('')
  const s = sondes.find((x) => x.id === selId) ?? sondes[0]
  const used = (id: string) => essais.filter((e) => e.sonde === id).length
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-sm text-muted-foreground">Calibrage (dilatation propre a, Vp, Vc) et étalonnage à l’air pe(Vr), NF EN ISO 22476‑4, B.4. Une sonde est réutilisée par tous les essais qui s’y rattachent ; modifier son étalonnage recalcule ces essais.</p>
        <Button onClick={() => setSelId(sondeActions.add())}><Plus /> Nouvelle sonde</Button>
      </div>
      {!sondes.length ? (
        <EmptyState icon={<Gauge />} title="Aucune sonde" description="Créez une sonde pour y saisir sa géométrie et ses relevés de calibrage et d’étalonnage, puis rattachez-la à vos essais pressiométriques (onglet Paramètres de l’essai).">
          <Button onClick={() => setSelId(sondeActions.add())}><Plus /> Nouvelle sonde</Button></EmptyState>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <div className="space-y-1">
            {sondes.map((x) => (
              <button key={x.id} onClick={() => setSelId(x.id)} className={cn('flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition', x.id === s?.id ? 'border-primary/50 bg-primary/10' : 'bg-card hover:bg-accent')}>
                <Gauge className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate font-medium">{x.nom}</span><Badge variant="secondary" title="essais rattachés">{used(x.id)}</Badge>
              </button>
            ))}
          </div>
          {s && <Editor key={s.id} s={s} used={used(s.id)} onDeleted={() => setSelId('')} />}
        </div>
      )}
    </div>
  )
}

function Editor({ s, used, onDeleted }: { s: Sonde; used: number; onDeleted: () => void }) {
  const project = useProject((st) => st.project)
  const o = sondeCalc(project, s)
  const patch = (fn: (x: any) => void) => sondeActions.patch(s.id, fn)
  const U = ({ pesée: 1 } as Record<string, number>)[s.unitP] ?? ({ MPa: 1, bar: 0.1, kPa: 0.001 } as Record<string, number>)[s.unitP] ?? 1
  void U
  const cat = s.modele ? SONDE_CAT[s.modele] : null
  const p7 = typeof o.peFn === 'function' ? o.peFn(700) : null

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle className="text-base">Identité et géométrie</CardTitle><CardDescription>{used} essai(s) rattaché(s) à cette sonde.</CardDescription></div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => { const id = sondeActions.duplicate(s.id); void id }}><Copy /> Dupliquer</Button>
            <Button size="sm" variant="outline" className="text-destructive" onClick={async () => { if (await confirm(`Supprimer « ${s.nom} » ?`, used ? `${used} essai(s) repasseront en saisie directe de l’étalonnage.` : '', { action: 'Supprimer', danger: true })) { sondeActions.remove(s.id); onDeleted() } }}><Trash2 /> Supprimer</Button></div></div></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nom de la sonde"><Input className="h-9" defaultValue={s.nom} key={s.nom} onBlur={(e) => e.target.value.trim() && patch((x) => { x.nom = e.target.value.trim() })} /></Field>
          <Field label="Modèle (catalogue)"><Select value={s.modele || '__none'} onValueChange={(v) => patch((x) => { x.modele = v === '__none' ? '' : v; if (v !== '__none' && !ok(x.lc)) x.lc = SONDE_CAT[v].lc })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none">—</SelectItem>{Object.entries(SONDE_CAT).map(([k, q]) => <SelectItem key={k} value={k}>{q.l}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Unité de pression lue"><Select value={s.unitP} onValueChange={(v) => patch((x) => { x.unitP = v })}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(UNITS).map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent></Select></Field>
          {geo.map(([k, l, u, h]) => <Field key={k} label={<>{l} <span className="font-normal opacity-70">({u})</span></>} hint={h}><NumInput className="h-9 border-input text-left" value={s[k]} decimals={3} placeholder="—" onCommit={(v) => patch((x) => { x[k] = v })} /></Field>)}
          <Field label="Date du calibrage"><DateInput value={s.calDate} onChange={(v) => patch((x) => { x.calDate = v || null })} ariaLabel="Date du calibrage" /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><CardTitle className="text-base">Calibrage : dilatation propre (a, Vp, Vc)</CardTitle><CardDescription>Droite Vr = Vp + a·pr ajustée après contact avec le tube d’étalonnage (B.4.2.1) ; Vc = 0,25·π·lc·di² − Vp (B.4.2.2).</CardDescription></div>
          <ToggleGroup type="single" value={s.modeCal === 'direct' ? 'direct' : 'brut'} onValueChange={(v) => v && patch((x) => { x.modeCal = v })}><ToggleGroupItem value="brut">Depuis les relevés</ToggleGroupItem><ToggleGroupItem value="direct">Valeurs saisies</ToggleGroupItem></ToggleGroup></div></CardHeader>
        <CardContent className="space-y-4">
          {s.modeCal === 'direct' ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="a (cm³/MPa)" hint="Pente de Vr = Vp + a·pr"><NumInput className="h-9 border-input text-left" value={s.a} decimals={3} onCommit={(v) => patch((x) => { x.a = v })} /></Field>
              <Field label="Vp (cm³)"><NumInput className="h-9 border-input text-left" value={s.Vp} decimals={3} onCommit={(v) => patch((x) => { x.Vp = v })} /></Field>
              <Field label="Vc saisi directement (cm³)" hint="Remplace Vc = 0,25·π·lc·di² − Vp"><NumInput className="h-9 border-input text-left" value={s.Vcdir} decimals={3} onCommit={(v) => patch((x) => { x.Vcdir = v })} /></Field>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <ReleveTable rows={s.cal.rows} unit={s.unitP} onChange={(fn) => patch((x) => fn(x.cal.rows))} />
              <div>
                {o.info.cal ? <XYChart height={260} xLabel="pression (MPa)" yLabel="Vr (cm³)" series={[{ name: 'Relevés de calibrage', pts: o.info.cal.pts.map((q: any) => ({ x: q.p, y: q.v })), color: '#2563eb', hi: Array.from({ length: o.info.cal.n - o.info.cal.i0 }, (_, i) => o.info.cal.i0 + i) }, { name: 'Droite ajustée Vp + a·pr', pts: [o.info.cal.pts[o.info.cal.i0], o.info.cal.pts[o.info.cal.n - 1]].map((q: any) => ({ x: q.p, y: o.Vp + o.a * q.p })), color: '#ea580c', dots: false }]}
                  handles={[{ x: o.info.cal.pts[o.info.cal.i0].p, label: 'début', color: '#0891b2', onDrag: (x: number) => { let b = 0, bd = Infinity; o.info.cal.pts.forEach((q: any, i: number) => { if (Math.abs(q.p - x) < bd) { bd = Math.abs(q.p - x); b = i } }); const i0 = Math.max(0, Math.min(o.info.cal.n - 2, b)); if (i0 !== o.info.cal.i0) patch((y) => { y.cal.i0 = i0 }) } }]} />
                  : <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">Calibrage : au moins 3 points (pression, V60).</p>}
                {o.info.cal && <p className="mt-1 text-xs text-muted-foreground">Glissez « début » : première lecture après contact avec le tube.</p>}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline" className="gap-1 font-normal">a <b>{ok(o.a) ? fmtNum(o.a) : '—'} cm³/MPa</b></Badge>
            <Badge variant="outline" className="gap-1 font-normal">Vp <b>{ok(o.Vp) ? fmtNum(o.Vp) : '—'} cm³</b></Badge>
            <Badge variant="outline" className="gap-1 font-normal">Vc <b>{ok(o.Vc) ? fmtNum(o.Vc) : '—'} cm³</b></Badge>
            {o.info.cal && <Badge variant="outline" className="gap-1 font-normal">R² <b>{fmtNum(o.info.cal.r2, 3)}</b></Badge>}
            {ok(o.a) && o.a >= 6 && <Badge variant="warning">a ≥ 6 : contrôler l’appareillage (B.4.2.1)</Badge>}
            {!ok(o.Vc) && <Badge variant="warning"><AlertTriangle className="mr-1 h-3 w-3" />Vc inconnu : lc, di et Vp (ou Vc saisi)</Badge>}
            {cat && ok(o.a) && (o.a > cat.a ? <Badge variant="warning">a = {fmtNum(o.a)} &gt; {cat.a} cm³/MPa (catalogue {cat.l})</Badge> : <Badge variant="success">a ≤ {cat.a} cm³/MPa : conforme au catalogue</Badge>)}
            {cat && ok(p7) && (p7 > cat.pe ? <Badge variant="warning">pe(700 cm³) = {fmtNum(p7, 3)} &gt; {fmtNum(cat.pe)} MPa (catalogue)</Badge> : <Badge variant="success">pe(700 cm³) = {fmtNum(p7, 3)} MPa ≤ {fmtNum(cat.pe)}</Badge>)}
            {cat && ok(o.Vc) && <Badge variant={o.Vc >= cat.V0[0] && o.Vc <= cat.V0[1] ? 'success' : 'warning'}>Vc {o.Vc >= cat.V0[0] && o.Vc <= cat.V0[1] ? 'dans' : 'hors de'} la plage V0 du catalogue ({cat.V0[0]} à {cat.V0[1]} cm³)</Badge>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><CardTitle className="text-base">Étalonnage : résistance propre pe(Vr)</CardTitle><CardDescription>Étalonnage à l’air de la sonde (B.4.3) ; fonction pe(Vr) selon D.1.3, tracée en Vr = f(pe) comme la courbe expérimentale de la figure B.4.</CardDescription></div>
          <div className="flex flex-wrap gap-2">
            <ToggleGroup type="single" value={s.modeEta === 'direct' ? 'direct' : 'brut'} onValueChange={(v) => v && patch((x) => { x.modeEta = v })}><ToggleGroupItem value="brut">Depuis les relevés</ToggleGroupItem><ToggleGroupItem value="direct">Valeurs saisies</ToggleGroupItem></ToggleGroup>
            <ToggleGroup type="single" value={s.peMethod} onValueChange={(v) => v && patch((x) => { x.peMethod = v })}>{Object.entries(PE_METHODES).map(([k, l]) => <ToggleGroupItem key={k} value={k}>{l}</ToggleGroupItem>)}</ToggleGroup></div></div></CardHeader>
        <CardContent className="space-y-4">
          {s.modeEta === 'direct' ? (
            <Field label="Une ligne « Vr ; pe » par point (cm³ ; MPa), interpolation linéaire"><Textarea rows={5} className="font-mono text-xs" placeholder={'0;0,05\n700;0,30'} defaultValue={(s.pe ?? []).map((r: number[]) => r.map((x) => String(x).replace('.', ',')).join(';')).join('\n')}
              onBlur={(e) => { const v = e.target.value.split(/\r?\n/).map((l) => splitCells(l).map(parseNum)).filter((r) => r.length >= 2 && r[0] !== null && r[1] !== null); patch((x) => { x.pe = v }) }} /></Field>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <ReleveTable rows={s.eta.rows} unit={s.unitP} onChange={(fn) => patch((x) => fn(x.eta.rows))} />
              <div>{o.info.eta ? <XYChart height={260} xLabel="pe (MPa)" yLabel="Vr (cm³)" series={[{ pts: o.info.eta.pts.map((r: any) => ({ x: r.p, y: r.v })), color: '#9333ea', line: false }, { pts: (() => { const a = o.info.eta.pts, v0 = a[0].v, v1 = a[a.length - 1].v; return Array.from({ length: 61 }, (_, k) => { const v = v0 + ((v1 - v0) * k) / 60; return { x: o.peFn(v), y: v } }) })(), color: '#ea580c', dots: false }]} />
                : <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">Étalonnage : au moins 2 points (pression, V60).</p>}
                <ProbeDims s={s} pelAuto={o.info.eta && typeof o.peFn === 'function' ? o.peFn(Math.max(...o.info.eta.pts.map((r: any) => r.v))) : null} onPel={(v) => patch((x) => { x.pel = v })} /></div>
            </div>
          )}
          <PeInfo q={o.peInfo} />
        </CardContent>
      </Card>
    </div>
  )
}

/** Fiche dimensionnelle de la sonde (Pel : calculé = pe au plus grand Vr de l'étalonnage à l'air, modifiable ; en MPa, diamètres et longueur en cm ; saisis en mm) */
function ProbeDims({ s, pelAuto, onPel }: { s: any; pelAuto: number | null; onPel: (v: number | null) => void }) {
  const cm = (v: number | null | undefined) => (ok(v) ? fmtNum((v as number) / 10, 2) : '—')
  return (
    <table className="mt-3 w-full max-w-[560px] border-collapse text-sm">
      <tbody>
        <tr className="border"><th className="border bg-muted/40 px-3 py-1.5 text-left font-medium">Pel (MPa)</th><td className="num border px-3 py-1.5 text-center" colSpan={2}>
          <div className="flex items-center justify-center gap-2"><NumInput className="h-7 w-24 border-input text-center" value={ok(s.pel) ? s.pel : ok(pelAuto) ? Number(pelAuto.toFixed(3)) : null} decimals={3} placeholder="auto" ariaLabel="Pel (MPa)" onCommit={onPel} />
            {ok(s.pel) ? <button type="button" className="text-xs text-muted-foreground underline" title={ok(pelAuto) ? `Calculé : ${fmtNum(pelAuto, 3)} MPa (pe au plus grand Vr de l’étalonnage)` : ''} onClick={() => onPel(null)}>auto</button> : <span className="text-xs text-muted-foreground">calculé</span>}</div></td></tr>
        <tr><th className="border bg-muted/40 px-3 py-1.5 text-left font-medium">di | lc (cm)</th><td className="num border px-3 py-1.5 text-center">{cm(s.di)}</td><td className="num border px-3 py-1.5 text-center">{cm(s.lc)}</td></tr>
        <tr><th className="border bg-muted/40 px-3 py-1.5 text-left font-medium">dc | dci (cm)</th><td className="num border px-3 py-1.5 text-center">{cm(s.dc)}</td><td className="num border px-3 py-1.5 text-center">{cm(s.dci)}</td></tr>
      </tbody>
    </table>
  )
}

function PeInfo({ q }: { q: any }) {
  if (!q) return null
  if (q.note) return <Badge variant="warning">{q.note} : interpolation linéaire utilisée</Badge>
  return (
    <div className="flex flex-wrap gap-2">
      {q.methode === 'puissance' && <><Badge variant="outline" className="font-normal">m <b className="ml-1">{fmtNum(q.m, 3)}</b></Badge><Badge variant="outline" className="font-normal">b <b className="ml-1">{q.b.toExponential(3)}</b></Badge><Badge variant="outline" className="font-normal">c <b className="ml-1">{fmtNum(q.c, 4)}</b></Badge></>}
      {q.methode === 'hyperbole' && <Badge variant="outline" className="font-normal">A1…A6 <b className="ml-1">{q.A.map((x: number) => fmtNum(x, 3)).join(' ; ')}</b></Badge>}
      {ok(q.erreurMoy) && <Badge variant="outline" className="font-normal">erreur moyenne <b className="ml-1">{fmtNum(q.erreurMoy, 4)} MPa</b></Badge>}
      {ok(q.erreurMax) && <Badge variant="outline" className="font-normal">erreur max. <b className="ml-1">{fmtNum(q.erreurMax, 4)} MPa</b></Badge>}
    </div>
  )
}

function ReleveTable({ rows, unit, onChange }: { rows: { p: number | null; v60: number | null }[]; unit: string; onChange: (fn: (r: any[]) => void) => void }) {
  const [paste, setPaste] = React.useState('')
  return (
    <div className="space-y-2">
      <div className="max-h-64 overflow-auto rounded-lg border scroll-thin">
        <Table>
          <TableHeader className="sticky top-0 bg-card"><TableRow><TableHead className="w-8">#</TableHead><TableHead className="text-right">pression ({unit})</TableHead><TableHead className="text-right">V 60 s (cm³)</TableHead><TableHead className="w-9" /></TableRow></TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i}><TableCell className="num text-xs text-muted-foreground">{i + 1}</TableCell>
                <TableCell className="py-0.5"><NumInput value={r.p} decimals={4} onCommit={(v) => onChange((a) => { a[i].p = v })} /></TableCell>
                <TableCell className="py-0.5"><NumInput value={r.v60} decimals={3} onCommit={(v) => onChange((a) => { a[i].v60 = v })} /></TableCell>
                <TableCell className="py-0.5"><Button variant="ghost" size="icon-sm" aria-label="Supprimer la ligne" className="text-muted-foreground hover:text-destructive" onClick={() => onChange((a) => { a.splice(i, 1) })}><Trash2 /></Button></TableCell></TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">Aucun relevé.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onChange((a) => { a.push({ p: null, v60: null }) })}><Plus /> Ligne</Button>
        <Textarea rows={1} className="h-8 min-h-8 flex-1 font-mono text-xs" placeholder="Coller « pression ; V60 » depuis Excel…" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <Button size="sm" disabled={!paste.trim()} onClick={() => { const v = paste.split(/\r?\n/).map((l) => splitCells(l).map(parseNum)).filter((r) => r.length >= 2 && r[0] !== null && r[1] !== null); onChange((a) => { v.forEach((r) => a.push({ p: r[0], v60: r[1] })) }); setPaste('') }}>Ajouter</Button>
      </div>
    </div>
  )
}
