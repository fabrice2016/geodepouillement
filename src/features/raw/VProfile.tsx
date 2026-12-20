import * as React from 'react'
import { useFigs } from '@/lib/figures'
import { AlertTriangle, BookMarked, FileUp, SlidersHorizontal, MousePointerClick, Plus, RotateCcw, Scissors, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'
import { NumInput, SideCard, Swatch } from '@/components/common'
import { engine, type Essai, type RawResult } from '@/core/raw/api'
import { ok } from '@/core/geocore'
import { actions, useProject } from '@/store/project'
import { rawActions } from '@/store/raw'
import { fmtNum } from '@/lib/utils'
import { useUI } from '@/store/ui'
import { importRawFiles } from '@/lib/actions'
import { SEUIL_DEF, seuilCls, seuilGet, type ClsFn, type SeuilPrefs } from './seuils'
import { SeuilsDialog } from './SeuilsDialog'
import { gdRf } from '@/features/guide/guide'
import { RefBadge } from '@/components/common'
import type { Sondage } from '@/core/types'
import { useInk } from '@/lib/ink'
import { crsLabel, isGeoref, toLonLat } from '@/lib/geo'
import { useProjetAffiche } from '@/lib/useAffiche'

type Row = Record<string, number | null | boolean>
interface Col { l: string; u: string; f: (r: Row) => number | null; vl?: number[] }
const num = (v: unknown) => (ok(v) ? (v as number) : null)

const PROFV: Record<string, Col[]> = {
  cpt: [{ l: 'qc', u: 'MPa', f: (r) => num(r.qc) }, { l: 'fs', u: 'MPa', f: (r) => num(r.fs) }, { l: 'u2', u: 'kPa', f: (r) => num(r.u2) }, { l: 'Rf = fs/qc', u: '%', f: (r) => (ok(r.fs) && (r.qc as number) > 0 ? ((r.fs as number) / (r.qc as number)) * 100 : null), vl: [0.2, 8] }],
  pdg: [{ l: 'qd', u: 'MPa', f: (r) => num(r.qd) }, { l: 'Nd10', u: 'coups/10 cm', f: (r) => num(r.nd) }, { l: 'couple', u: 'N·m', f: (r) => num(r.cr), vl: [100] }],
  scisso: [{ l: 'cu', u: 'kPa', f: (r) => num(r.cu) }, { l: 'cu rés.', u: 'kPa', f: (r) => num(r.cur) }, { l: 'St', u: '', f: (r) => num(r.St), vl: [8] }],
  forage: [{ l: 'VIA', u: 'm/h', f: (r) => num(r.VIA) }, { l: 'PO', u: 'bar', f: (r) => num(r.PO) }, { l: 'CR', u: 'bar', f: (r) => num(r.CR) }, { l: 'PI', u: 'bar', f: (r) => num(r.PI) }, { l: 'PR', u: 'bar', f: (r) => num(r.PR) }, { l: 'Id', u: '', f: (r) => num(r.Id) }],
}
const COL = ['#2563eb', '#ea580c', '#16a34a', '#9333ea', '#dc2626']
const COLK: Record<string, string> = { VIA: '#2563eb', PO: '#ea580c', CR: '#16a34a', PI: '#9333ea', PR: '#0891b2', Id: '#dc2626' }
const colOf = (t: { l: string }, i: number) => COLK[t.l] ?? COL[i % 5]

/* ---------- bandes d'interprétation (classes du guide ISO 22476) ---------- */
interface Seg { top: number; base: number; m: number }
/** Segmentation d'un profil continu : coupures là où la variance intra-segment chute (≥ 16 %), puis aux limites de couches */
function segments(rows: Row[], f: (r: Row) => number | null, bounds: number[]): Seg[] {
  const P = rows.filter((r) => ok(f(r))).map((r) => [r.z as number, f(r) as number])
  if (P.length < 6) return []
  const n = P.length, c1 = [0], c2 = [0]
  P.forEach((p) => { c1.push(c1[c1.length - 1] + p[1]); c2.push(c2[c2.length - 1] + p[1] * p[1]) })
  const sse = (a: number, b: number) => { const m = b - a; if (m <= 0) return 0; const s1 = c1[b] - c1[a]; return c2[b] - c2[a] - (s1 * s1) / m }
  const dz = (P[n - 1][0] - P[0][0]) / Math.max(1, n - 1) || 0.1, mn = Math.max(3, Math.ceil(0.5 / dz))
  const out: [number, number][] = []
  const rec = (a: number, b: number, d: number) => {
    const tot = sse(a, b)
    let best: { k: number; v: number } | null = null
    if (d < 4 && b - a >= 2 * mn && tot > 0) for (let k = a + mn; k <= b - mn; k++) { const v = sse(a, k) + sse(k, b); if (!best || v < best.v) best = { k, v } }
    if (best && (tot - best.v) / tot > 0.16 && out.length < 12) { rec(a, best.k, d + 1); rec(best.k, b, d + 1) } else out.push([a, b])
  }
  rec(0, n, 0)
  let cuts = out
  if (bounds.length) {
    cuts = []
    out.forEach(([a, b]) => { let s0 = a; bounds.forEach((zb) => { for (let i = s0 + 1; i < b; i++) if (P[i - 1][0] < zb && P[i][0] >= zb) { cuts.push([s0, i]); s0 = i; break } }); cuts.push([s0, b]) })
  }
  return cuts.map(([a, b]) => ({ top: P[a][0], base: P[b - 1][0], m: (c1[b] - c1[a]) / (b - a) }))
}
/** Taille de police réduite pour que le libellé tienne dans la bande (96 px utiles), plancher 6,5 px */
const fitFs = (t: string, max: number, k: number) => Math.max(6.5, Math.min(max, 96 / (Math.max(1, t.length) * k)))
/** Propriétés SVG du libellé : police réduite, puis compression si même à 6,5 px il déborde */
const fitProps = (t: string, max: number, k: number) => { const fs = fitFs(t, max, k); return { fontSize: fs, ...(t.length * k * fs > 96 ? { textLength: 96, lengthAdjust: 'spacingAndGlyphs' as const } : {}) } }
const isoCol = (i: number, n: number) => { const a = [239, 227, 189], b = [122, 82, 48], t = n > 1 ? i / (n - 1) : 0; return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * t).toString(16).padStart(2, '0')).join('') }

interface Strip { title: string; unit: string; dec: number; sub: string; f: (r: Row) => number | null; cls: ClsFn; useBounds: boolean }
const ROWF: Record<string, Record<string, (r: Row) => number | null>> = {
  cpt: { qc: (r) => num(r.qc), fs: (r) => num(r.fs), u2: (r) => num(r.u2), rf: (r) => (ok(r.fs) && (r.qc as number) > 0 ? ((r.fs as number) / (r.qc as number)) * 100 : null) },
  pdg: { qd: (r) => num(r.qd), nd: (r) => num(r.nd), cr: (r) => num(r.cr) },
  forage: Object.fromEntries(['Ir', 'Es', 'Rdn', 'POn', 'CRn', 'CR', 'VIA', 'PO', 'PI', 'Id'].map((k) => [k, (r: Row) => num(r[k])])),
}
function stripOf(kind: string, rows: Row[], prefs: SeuilPrefs, layerName: (z: number) => string): Strip | null {
  if (!SEUIL_DEF[kind] || !ROWF[kind]) return null
  let g = seuilGet(prefs, kind)
  let f = ROWF[kind][g.p]
  // forage : sans Ir exploitable, on découpe sur CR (paramètre de repli de l'application d'origine)
  if (kind === 'forage' && !rows.some((r) => ok(f(r)))) { g = seuilGet(prefs, kind, 'CR'); f = ROWF[kind].CR }
  if (!f) return null
  return { title: `Couches (${g.P.l})`, unit: g.P.u, dec: g.P.d, sub: g.guide ? 'guide ISO 22476' : 'seuils personnalisés', f, useBounds: g.guide, cls: seuilCls(g, rows.map(f), layerName) }
}

/**
 * Profil vertical d'un essai continu (CPT, DP, scissomètre, MWD).
 * panel = 'none' : le graphique seul, sur toute la largeur (onglet Courbes) ;
 * panel = 'etal' : graphique + calage MWD et étalonnage début / fin (pointage sur le tracé).
 */
export function VProfile({ e, R, panel = 'none' }: { e: Essai; R: RawResult; panel?: 'none' | 'etal' }) {
  const project = useProjetAffiche(useProject((s) => s.project)) // couleurs : formation en mode Stratigraphie
  const { line: ln } = useInk()
  const sd = project.sondages.find((s) => s.id === e.sd)
  const seuils = useUI((s) => s.seuils)
  const [seuilOpen, setSeuilOpen] = React.useState(false)
  const kind = e.key
  const box = React.useRef<HTMLDivElement>(null)
  const [W, setW] = React.useState(800)
  const H = 620
  const [za, setZa] = React.useState<number | null>(null)
  const [zb, setZb] = React.useState<number | null>(null)
  const [xmax, setXmax] = React.useState<Record<string, number | null>>({})
  const [drag, setDrag] = React.useState<string | null>(null)
  const [pick, setPick] = React.useState<'d' | 'f' | null>(null)
  const [fw, setFw] = React.useState(0.1)
  const [overlay, setOverlay] = React.useState(true)
  const svg = React.useRef<SVGSVGElement>(null)
  React.useEffect(() => {
    const el = box.current
    if (!el) return
    const on = () => setW(Math.max(420, Math.round(el.clientWidth)))
    on(); const ro = new ResizeObserver(on); ro.observe(el); return () => ro.disconnect()
  }, [])

  const rows0 = (R.rows ?? []).filter((r) => ok(r.z)) as Row[]
  const rows = React.useMemo(() => rows0.map((r) => ({ ...r })), [R]) // eslint-disable-line react-hooks/exhaustive-deps
  const M = React.useMemo(() => (kind === 'forage' ? engine.mwdAnnot(e, rows) : null), [e, rows, kind])
  const T = (PROFV[kind] ?? []).filter((t) => rows.some((r) => ok(t.f(r))))
  const layers = project.layers
  const strata = sd ? [...sd.strata].sort((a, b) => a.top - b.top) : []
  const layerName = (z: number) => { const st = strata.find((q) => z >= q.top && z < q.base) ?? [...strata].reverse().find((q) => z >= q.top); return layers.find((l) => l.id === st?.layerId)?.name ?? '' }
  const fg = useFigs(layers.map((l) => l.id), 2)
  if (rows.length < 2 || !T.length) return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Aucune mesure : saisissez ou importez des relevés.</p>

  const zmaxD = Math.max(...rows.map((r) => r.z as number))
  const z0 = za ?? 0, z1 = zb !== null && zb > z0 ? zb : zmaxD
  const strip = stripOf(kind, rows, seuils, layerName)
  const ml = 66, mr = 8 + (strip ? 108 : 0), mt = 50, mb = 10, n = T.length, gap = 10
  const tw = (W - ml - mr - gap * (n - 1)) / n
  const Y = (z: number) => mt + ((z - z0) / (z1 - z0 || 1)) * (H - mt - mb)
  const toZ = (cy: number) => { const r = svg.current!.getBoundingClientRect(); return z0 + ((((cy - r.top) * H) / r.height - mt) / (H - mt - mb)) * (z1 - z0) }
  const step = Math.max(1, Math.ceil(rows.length / 3000))
  const zt: number[] = []
  { const raw = (z1 - z0) / Math.max(4, Math.round(H / 60)), mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), fr = raw / mag, st = (fr < 1.5 ? 1 : fr < 3 ? 2 : fr < 7 ? 5 : 10) * mag; for (let v = Math.ceil(z0 / st) * st; v <= z1 + 1e-9; v += st) zt.push(+v.toFixed(6)) }

  // bandes d'interprétation
  let segs: { top: number; base: number; m: number; c: [number, string, number]; ta: number; tb: number }[] = []
  if (strip) {
    const raw = segments(rows, strip.f, strip.useBounds ? strata.map((q) => q.base) : []).filter((q) => q.base > z0 && q.top < z1)
    const merged: typeof raw = []
    raw.forEach((q) => { const l = merged[merged.length - 1]; if (l && strip.cls(l.m, l)[1] === strip.cls(q.m, q)[1]) { const a = l.base - l.top + 1e-6, b = q.base - q.top + 1e-6; l.m = (l.m * a + q.m * b) / (a + b); l.base = q.base } else merged.push({ ...q }) })
    segs = merged.map((q, i) => ({ ...q, c: strip.cls(q.m, q), ta: i ? (merged[i - 1].base + q.top) / 2 : z0, tb: i < merged.length - 1 ? (q.base + merged[i + 1].top) / 2 : z1 }))
  }

  const moveB = (i: number, z: number) => {
    if (!sd) return
    const up = strata[i], lo = strata[i + 1]
    if (up) actions.moveBoundary(sd.id, up.id, lo?.id ?? null, Math.round(z / 0.05) * 0.05)
  }
  const onClickChart = (ev: React.MouseEvent) => {
    if (!pick || kind !== 'forage') return
    const z = Math.max(0, Math.min(zmaxD, toZ(ev.clientY)))
    const win = rows.filter((r) => Math.abs((r.z as number) - z) <= fw / 2 + 1e-9)
    const sel = win.length ? win : [rows.reduce((a, r) => (Math.abs((r.z as number) - z) < Math.abs((a.z as number) - z) ? r : a), rows[0])]
    rawActions.patch(e.id, (d) => {
      ;['VIA', 'PO', 'CR', 'PI'].forEach((k) => { const v = sel.map((r) => r[k]).filter(ok) as number[]; if (v.length) d.par['c' + k + pick] = +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(3) })
      d.par['zC' + pick] = +z.toFixed(2)
    })
    setPick(null)
  }
  const etal = (e as Essai & { etal?: Record<string, { rows: Row[]; name?: string; date?: string }> }).etal ?? {}
  const eKeys = (['d', 'f'] as const).filter((ph) => etal[ph])
  /** Ouvre le sélecteur de fichiers puis l'aperçu d'import du moteur (choix de la nature : étalonnage début / fin) */
  const pickEtal = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.txt,.csv,.tsv,.lim,.bor,text/plain'; inp.onchange = () => { const fs = Array.from(inp.files ?? []); if (fs.length) importRawFiles(fs) }; inp.click() }
  const FET = { d: { l: 'Étalonnage début', c: '#7c3aed' }, f: { l: 'Étalonnage fin', c: '#dc2626' } }
  const etalRows = (q: { rows: Row[] }) => q.rows.filter((r) => ok(r.z)).map((r) => ({ z: r.z as number, VIA: num(r.VIA), PO: num(r.PO), CR: num(r.CR), PI: num(r.PI), Id: ok(r.PO) && ok(r.CR) && ok(r.VIA) && (r.VIA as number) > 0 ? ((r.PO as number) * (r.CR as number)) / (r.VIA as number) : null }))
  const fillEtal = (ph: 'd' | 'f') => {
    const q = etal[ph]
    if (!q) return
    const R0 = etalRows(q), zm = Math.max(...R0.map((r) => r.z))
    let sel = R0.filter((r) => r.z >= 0.1 && r.z <= zm - 0.1)
    if (!sel.length) sel = R0
    rawActions.patch(e.id, (d) => { ;(['VIA', 'PO', 'CR', 'PI'] as const).forEach((k) => { const v = sel.map((r) => r[k]).filter(ok) as number[]; if (v.length) d.par['c' + k + ph] = +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(3) }) })
  }

  return (
    <div className={panel === 'etal' ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]' : 'grid gap-4'}>
      <div className="min-w-0 space-y-3" ref={box}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-muted-foreground">{fmtNum(z0, 1)} → {fmtNum(z1, 1)} m{Object.values(xmax).some(ok) ? ' · échelles manuelles' : ''}</span>
          <span className="ml-auto flex items-center gap-1">
            <Popover>
              <PopoverTrigger asChild><Button size="xs" variant="outline"><SlidersHorizontal /> Échelles</Button></PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-2 text-sm">
                <div className="text-xs font-medium text-muted-foreground">Plage de profondeur et maximum de chaque piste (vide = automatique)</div>
                <label className="flex items-center justify-between gap-2"><span>Profondeur (m)</span><span className="flex items-center gap-1"><NumInput className="h-8 w-16 border-input" value={za} placeholder="0" onCommit={setZa} /><span className="text-muted-foreground">→</span><NumInput className="h-8 w-16 border-input" value={zb} placeholder={fmtNum(zmaxD, 1)} onCommit={setZb} /></span></label>
                {T.map((t, i) => <label key={t.l} className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: colOf(t, i) }} />{t.l} max{t.u ? <span className="text-xs text-muted-foreground">({t.u})</span> : null}</span><NumInput className="h-8 w-20 border-input" value={xmax[t.l] ?? null} placeholder="auto" onCommit={(v) => setXmax((o) => ({ ...o, [t.l]: v }))} /></label>)}
                <Button size="xs" variant="ghost" className="w-full" onClick={() => { setZa(null); setZb(null); setXmax({}) }}><RotateCcw /> Tout en automatique</Button>
              </PopoverContent>
            </Popover>
            {SEUIL_DEF[kind] && <Button size="xs" variant="outline" onClick={() => setSeuilOpen(true)}>Seuils d’interprétation</Button>}
          </span>
        </div>
        <div className="overflow-hidden rounded-xl border bg-card" style={{ cursor: pick ? 'crosshair' : undefined }}>
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none" role="img" aria-label={`Profil vertical : ${T.map((t) => t.l).join(', ')} en fonction de la profondeur`} style={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} onClick={onClickChart}>
            {fg.defs}
            <defs><clipPath id="vp-cl"><rect x={ml} y={mt} width={W - ml - mr} height={H - mt - mb} /></clipPath></defs>
            <text x={11} y={(mt + H - mb) / 2} textAnchor="middle" transform={`rotate(-90 11 ${(mt + H - mb) / 2})`}>z (m)</text>
            {zt.map((v) => <text key={v} x={ml - 24} y={Y(v) + 4} textAnchor="end">{String(v).replace('.', ',')}</text>)}
            {strata.map((q) => { if (q.base <= z0 || q.top >= z1) return null; const l = layers.find((x) => x.id === q.layerId); return <rect key={q.id} x={ml - 20} y={Y(Math.max(q.top, z0))} width={16} height={Y(Math.min(q.base, z1)) - Y(Math.max(q.top, z0))} fill={l?.color ?? '#ddd'} opacity={0.75} stroke="#555" strokeWidth={0.6}><title>{`${l?.name} · ${fmtNum(q.top)} → ${fmtNum(q.base)} m`}</title></rect> })}
            {strata.map((q) => { if (q.base <= z0 || q.top >= z1 || !fg.has(q.layerId)) return null; return <rect key={'f' + q.id} x={ml - 20} y={Y(Math.max(q.top, z0))} width={16} height={Y(Math.min(q.base, z1)) - Y(Math.max(q.top, z0))} fill={fg.fill(q.layerId)} pointerEvents="none" /> })}
            {T.map((t, i) => {
              const a = ml + i * (tw + gap)
              const pp = rows.filter((r, j) => ok(t.f(r)) && (r.z as number) >= z0 && (r.z as number) <= z1 && j % step === 0)
              const xs = pp.map((r) => t.f(r) as number), x0 = Math.min(0, ...xs)
              // échelle automatique : la plus grande valeur, mesure ou étalonnage (début / fin) affiché
              const xe = kind === 'forage' && overlay ? eKeys.flatMap((ph) => etalRows(etal[ph]).map((r) => (r as Record<string, unknown>)[t.l]).filter((v): v is number => ok(v))) : []
              const sk = xmax[t.l], xm = ok(sk) && (sk as number) > x0 ? (sk as number) : xs.length || xe.length ? Math.max(...xs, ...xe, x0 + 1e-9) * 1.05 : x0 + 1
              const X = (v: number) => a + ((v - x0) / (xm - x0)) * tw
              const nt = Math.max(2, Math.floor(tw / 70)), raw = (xm - x0) / nt, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), fr = raw / mag, st = (fr < 1.5 ? 1 : fr < 3 ? 2 : fr < 7 ? 5 : 10) * mag
              const tk: number[] = []; for (let v = Math.ceil(x0 / st) * st; v <= xm + st * 1e-9; v += st) tk.push(+v.toPrecision(10))
              return (
                <g key={t.l}>
                  <rect x={a} y={mt} width={tw} height={H - mt - mb} fill="hsl(var(--card))" stroke="hsl(var(--border))" />
                  <clipPath id={`vp-cl-${i}`}><rect x={a} y={mt} width={tw} height={H - mt - mb} /></clipPath>
                  {strata.map((q) => { if (q.base <= z0 || q.top >= z1) return null; const l = layers.find((x) => x.id === q.layerId); return <rect key={q.id} x={a} y={Y(Math.max(q.top, z0))} width={tw} height={Y(Math.min(q.base, z1)) - Y(Math.max(q.top, z0))} fill={l?.color ?? '#ddd'} opacity={0.14} pointerEvents="none" /> })}
                  <text x={a + tw / 2} y={13} textAnchor="middle" fontWeight={600} style={{ fill: 'hsl(var(--foreground))' }}>{t.l}</text>
                  <text x={a + tw / 2} y={26} textAnchor="middle">{t.u}</text>
                  {zt.map((v) => <line key={v} x1={a} x2={a + tw} y1={Y(v)} y2={Y(v)} stroke="hsl(var(--border))" />)}
                  {tk.map((v) => v >= x0 && v <= xm && <g key={v}><line x1={X(v)} x2={X(v)} y1={mt} y2={H - mb} stroke="hsl(var(--border))" /><text x={X(v)} y={mt - 6} textAnchor="middle" fontSize={10}>{fmtNum(v, st < 1 ? Math.min(3, Math.ceil(-Math.log10(st))) : 0)}</text></g>)}
                  {(t.vl ?? []).map((v) => v >= x0 && v <= xm && <line key={v} x1={X(v)} x2={X(v)} y1={mt} y2={H - mb} stroke="#D96B27" strokeDasharray="4 3" />)}
                  {kind === 'forage' && overlay && eKeys.map((ph) => { let R0 = etalRows(etal[ph]); if (ph === 'f' && R0.length) { const sh = z1 - Math.max(...R0.map((r) => r.z)); R0 = R0.map((r) => ({ ...r, z: r.z + sh })) } const pe = R0.filter((r) => ok((r as Record<string, unknown>)[t.l])); return pe.length > 1 ? <polyline key={ph} clipPath={`url(#vp-cl-${i})`} fill="none" stroke={FET[ph].c} strokeWidth={1.6} strokeDasharray="5 3" points={pe.map((r) => `${X((r as Record<string, number>)[t.l]).toFixed(1)},${Y(r.z).toFixed(1)}`).join(' ')} /> : null })}
                  <g clipPath={`url(#vp-cl-${i})`}><polyline fill="none" stroke={ln(colOf(t, i))} strokeWidth={1.4} strokeLinejoin="round" points={pp.map((r) => `${Math.min(a + tw, X(t.f(r) as number)).toFixed(1)},${Y(r.z as number).toFixed(1)}`).join(' ')} /></g>
                </g>
              )
            })}
            {kind === 'forage' && M && (M.vides as number[][]).map(([a, b], i) => <rect key={'v' + i} x={ml} y={Y(a)} width={W - ml - mr} height={Math.max(3, Y(b) - Y(a))} fill="#dc2626" opacity={0.3} pointerEvents="none"><title>{`Vide franc ${fmtNum(a)} → ${fmtNum(b)} m`}</title></rect>)}
            {kind === 'forage' && M && ((M.tiges ?? []) as number[]).map((z, i) => <line key={'t' + i} x1={ml} x2={W - mr} y1={Y(z)} y2={Y(z)} stroke="#64748b" strokeWidth={0.8} strokeDasharray="4 3" pointerEvents="none"><title>{`Ajout de tige à ${fmtNum(z)} m`}</title></line>)}
            {kind === 'forage' && M && ((M.decomp ?? []) as [number, number, boolean][]).map(([a, b, up], i) => <rect key={'d' + i} x={ml} y={Y(a)} width={W - ml - mr} height={Math.max(3, Y(b) - Y(a))} fill="#d97706" opacity={0.22} pointerEvents="none"><title>{`${up ? 'Bourrage probable' : 'Terrain décomprimé'} ${fmtNum(a)} → ${fmtNum(b)} m`}</title></rect>)}
            {strip && (
              <g>
                <text x={W - 104 + 50} y={mt - 24} textAnchor="middle" fontWeight={600} style={{ fill: 'hsl(var(--foreground))' }}>{strip.title}</text>
                <text x={W - 104 + 50} y={mt - 10} textAnchor="middle" fontSize={10}>{strip.sub}</text>
                <rect x={W - 104} y={mt} width={100} height={H - mt - mb} fill="hsl(var(--card))" stroke="hsl(var(--border))" />
                {!segs.length && <text x={W - 54} y={mt + 20} textAnchor="middle" fontSize={10}>mesures insuffisantes</text>}
                {segs.map((q, i) => {
                  const ya = Y(Math.max(q.ta, z0)), yb = Y(Math.min(q.tb, z1)), h = yb - ya, dark = q.c[2] > 1 && q.c[0] / (q.c[2] - 1) > 0.45, tc = dark ? '#fff' : '#3a2e18'
                  const parts = String(q.c[1]).split(' : '), fam = parts.length > 1 ? parts[0] : '', nm = parts[parts.length - 1], val = `${fmtNum(q.m, strip.dec)} ${strip.unit}`.trim()
                  return (
                    <g key={i}><title>{`${fmtNum(q.ta)} → ${fmtNum(q.tb)} m · ${q.c[1]} · moyenne ${val}`}</title>
                      <rect x={W - 104} y={ya} width={100} height={h} fill={isoCol(q.c[0], q.c[2])} stroke="hsl(var(--card))" strokeWidth={1.5} />
                      {h > 16 && <text x={W - 54} y={ya + h / 2 - (h > 34 ? 5 : -4)} textAnchor="middle" {...fitProps(nm, 10.5, 0.62)} fontWeight={700} style={{ fill: tc }}>{nm}</text>}
                      {h > 34 && <text x={W - 54} y={ya + h / 2 + 9} textAnchor="middle" fontSize={10} style={{ fill: tc }}>{val}</text>}
                      {h > 52 && fam && <text x={W - 54} y={ya + h / 2 - 17} textAnchor="middle" {...fitProps(fam, 9, 0.56)} style={{ fill: tc }}>{fam}</text>}
                    </g>
                  )
                })}
              </g>
            )}
            {kind === 'forage' && (['d', 'f'] as const).map((ph) => { const z = e.par['zC' + ph]; return ok(z) && z >= z0 && z <= z1 ? <g key={ph} pointerEvents="none"><line x1={ml} x2={W - mr} y1={Y(z)} y2={Y(z)} stroke="#D96B27" strokeWidth={1.5} strokeDasharray="6 4" /><text x={W - mr - 4} y={Y(z) - 4} textAnchor="end" style={{ fill: '#D96B27' }}>{ph === 'd' ? 'étal. début' : 'étal. fin'} · {fmtNum(z)} m</text></g> : null })}
            {/* limites de couches glissables */}
            {strata.map((q, i) => {
              if (i >= strata.length - 1 || q.base <= z0 || q.base >= z1) return null
              const y = Y(q.base)
              return (
                <g key={'b' + q.id} style={{ cursor: 'row-resize', touchAction: 'none' }}
                  onPointerDown={(ev) => { ev.stopPropagation(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); setDrag(q.id) }}
                  onPointerMove={(ev) => { if (drag === q.id) moveB(i, toZ(ev.clientY)) }}
                  onPointerUp={(ev) => { try { (ev.currentTarget as Element).releasePointerCapture(ev.pointerId) } catch { /* ignoré */ } setDrag(null) }}
                  onPointerCancel={() => setDrag(null)} onLostPointerCapture={() => setDrag(null)}
                  onClick={(ev) => ev.stopPropagation()}>
                  <line x1={ml - 20} x2={W - mr} y1={y} y2={y} stroke="transparent" strokeWidth={12} />
                  <line x1={ml - 20} x2={W - mr} y1={y} y2={y} stroke="hsl(var(--primary))" strokeWidth={drag === q.id ? 2 : 1.2} strokeDasharray="6 3" opacity={0.85} />
                  <path d={`M${ml - 21} ${y - 5}l-7 5l7 5z`} fill="hsl(var(--primary))" />
                  <text x={W - mr - 3} y={y - 3.5} textAnchor="end" style={{ fill: 'hsl(var(--primary))' }} fontWeight={600}>{fmtNum(q.base)} m</text>
                  <title>Glisser pour déplacer la limite de couche</title>
                </g>
              )
            })}
          </svg>
        </div>
        {strip && segs.length > 0 && (() => {
          const fsr = kind === 'cpt' ? rows.map((r) => (ok(r.fs) && (r.qc as number) > 0 ? ((r.fs as number) / (r.qc as number)) * 100 : null)).filter(ok) as number[] : []
          const rfTxt = fsr.length ? gdRf(fsr.reduce((a, b) => a + b, 0) / fsr.length) : null
          return (
            <div className="rounded-lg border bg-card">
              <div className="flex items-center gap-1.5 border-b px-3 py-2 text-sm font-semibold"><BookMarked className="h-4 w-4 text-primary" />Lecture selon {strip.sub}<RefBadge kind="indic" note="Grille du guide ou seuils personnalisés, à valider." /></div>
              <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="px-3 py-1.5 font-medium">Prof. (m)</th><th className="px-3 py-1.5 font-medium">Couche</th><th className="px-3 py-1.5 text-right font-medium">Moyenne {strip.title.replace('Couches ', '')}</th><th className="px-3 py-1.5 font-medium">Classe</th></tr></thead>
                <tbody>{segs.map((q, i) => <tr key={i} className="border-t"><td className="num px-3 py-1">{fmtNum(q.ta)} → {fmtNum(q.tb)}</td><td className="px-3 py-1">{layerName((q.top + q.base) / 2) || '—'}</td><td className="num px-3 py-1 text-right">{fmtNum(q.m, strip.dec)} {strip.unit}</td><td className="px-3 py-1 font-medium">{q.c[1]}</td></tr>)}</tbody></table>
              {rfTxt && <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">Rapport de frottement moyen Rf ≈ {fmtNum(fsr.reduce((a, b) => a + b, 0) / fsr.length, 1)} % : {rfTxt} (guide ISO 22476-1).</p>}
            </div>
          )
        })()}
        {SEUIL_DEF[kind] && <SeuilsDialog kind={kind} open={seuilOpen} onOpenChange={setSeuilOpen} />}
        {pick && <p className="flex items-center gap-2 text-sm text-primary"><MousePointerClick className="h-4 w-4" />Cliquez sur le tracé à la profondeur où l’outil est à vide ({pick === 'd' ? 'début' : 'fin'} de forage).</p>}
      </div>

      {panel === 'etal' && <aside className="space-y-3">
        {kind === 'forage' && M && <MwdCard M={M as Record<string, any>} e={e} />}
        {kind === 'forage' && <RecordCard sd={sd} rows={rows} crs={project.crs} hasPR={!!M?.hasPR} />}
        {kind === 'forage' && (
          <SideCard title="Étalonnage début / fin de forage" defaultOpen summary={(ok(e.par.zCd) || ok(e.par.zCf) ? `début ${ok(e.par.zCd) ? fmtNum(e.par.zCd) + ' m' : '—'} · fin ${ok(e.par.zCf) ? fmtNum(e.par.zCf) + ' m' : '—'}` : 'valeurs saisies ou à pointer sur le tracé') + (eKeys.length ? ` · ${eKeys.length} enregistrement(s) importé(s)` : '')}>
              <p className="text-xs text-muted-foreground">Choisissez la phase puis cliquez sur le tracé à la profondeur où l’outil est à vide, ou saisissez la profondeur.</p>
              {(['d', 'f'] as const).map((ph) => (
                <div key={ph} className="space-y-1.5 rounded-lg border p-2.5" style={{ borderColor: pick === ph ? FET[ph].c : undefined }}>
                  <div className="flex items-center justify-between gap-2"><Button size="xs" variant={pick === ph ? 'default' : 'outline'} onClick={() => setPick(pick === ph ? null : ph)}>{ph === 'd' ? 'Début de forage' : 'Fin de forage'}{pick === ph ? ' : cliquez' : ''}</Button>
                    <label className="flex items-center gap-1 text-xs text-muted-foreground">z<NumInput className="h-7 w-16 border-input" value={num(e.par['zC' + ph])} placeholder="—" onCommit={(v) => rawActions.patch(e.id, (d) => { d.par['zC' + ph] = v })} />m</label></div>
                  <div className="flex flex-wrap gap-1">{(['VIA', 'PO', 'CR', 'PI'] as const).map((k) => <span key={k} className="rounded border px-1.5 py-0.5 text-[11px]"><em className="mr-1 not-italic text-muted-foreground">{k}</em><b className="num">{ok(e.par['c' + k + ph]) ? fmtNum(e.par['c' + k + ph], 2).replace(/,?0+$/, '') : '—'}</b></span>)}</div>
                </div>
              ))}
              <label className="flex items-center justify-between text-xs text-muted-foreground">Moyenne sur (m)<NumInput className="h-7 w-16 border-input" value={fw} decimals={2} onCommit={(v) => v && v > 0 && setFw(v)} /></label>
              {eKeys.length === 0 && (
                <div className="space-y-1.5 border-t pt-2">
                  <div className="text-xs font-medium">Étalonnages importés (superposés au tracé)</div>
                  <p className="text-xs text-muted-foreground">Aucun. Importez l’enregistrement fait outil à vide (fichier .txt de l’appareil), puis choisissez « Étalonnage de début de forage » ou « de fin de forage » dans la colonne <b>Nature de l’enregistrement</b>.</p>
                  <Button size="xs" variant="outline" onClick={pickEtal}><FileUp /> Importer un étalonnage…</Button>
                </div>
              )}
              {eKeys.length > 0 && (
                <div className="space-y-2 border-t pt-2">
                  <div className="text-xs font-medium">Étalonnages importés (superposés au tracé)</div>
                  {eKeys.map((ph) => (
                    <div key={ph} className="flex flex-wrap items-center gap-1.5 text-xs"><i className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: FET[ph].c }} /><b>{FET[ph].l}</b><span className="text-muted-foreground">{etal[ph].name} · {etal[ph].rows.length} mesures</span>
                      <Button size="xs" variant="outline" onClick={() => fillEtal(ph)}>Utiliser ses valeurs</Button>
                      <Button size="xs" variant="ghost" onClick={() => rawActions.patch(e.id, (d) => { const x = (d as unknown as { etal?: Record<string, unknown> }).etal; if (x) delete x[ph] })}>Retirer</Button></div>
                  ))}
                  <label className="flex items-center gap-2 text-xs"><Switch checked={overlay} onCheckedChange={setOverlay} /> Superposer</label>
                </div>
              )}
          </SideCard>
        )}
      </aside>}
    </div>
  )
}

/** Enregistrement : renseignements lus dans l'en-tête du relevé (machine, dates, position, contrat) et contrôles d'acquisition de la doctrine DDTM 76 / 27 */
function RecordCard({ sd, rows, crs, hasPR }: { sd?: Sondage; rows: Row[]; crs: string; hasPR: boolean }) {
  const m = sd?.meta ?? {}, zs = rows.map((r) => r.z as number), zmax = Math.max(...zs), n = rows.length
  const t0 = m.debut ? Date.parse(m.debut) : NaN, t1 = m.fin ? Date.parse(m.fin) : NaN, dur = Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0 ? (t1 - t0) / 1000 : null
  const hm = (sec: number) => `${Math.floor(sec / 3600) ? Math.floor(sec / 3600) + ' h ' : ''}${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')} min`
  const fd = (v?: string) => { const d = v ? new Date(v) : null; return d && Number.isFinite(d.getTime()) ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—' }
  const ll = sd && ok(sd.x) && ok(sd.y) && isGeoref(crs) ? toLonLat(crs, sd.x as number, sd.y as number) : null
  const pas = n > 1 ? ((zmax - Math.min(...zs)) / (n - 1)) * 100 : null
  const L: [string, React.ReactNode][] = [
    ['Machine', m.machine || '—'],
    ['Début → fin', `${fd(m.debut)} → ${fd(m.fin)}`],
    ['Durée · avancement moyen', dur ? `${hm(dur)} · ${fmtNum((zmax / dur) * 3600, 1)} m/h (pauses comprises)` : '—'],
    ['Profondeur enregistrée', `${fmtNum(zmax)} m`],
    ['Position', sd && ok(sd.x) && ok(sd.y) ? `${fmtNum(sd.x as number, isGeoref(crs) && crs !== 'wgs84' ? 2 : 6)} ; ${fmtNum(sd.y as number, isGeoref(crs) && crs !== 'wgs84' ? 2 : 6)} (${crsLabel(crs).split(' (')[0]})${ll ? ` · ${fmtNum(ll[1], 5)} °N, ${fmtNum(ll[0], 5)} °E` : ''}` : 'non renseignée'],
    ['Cote de tête', sd && ok(sd.zt) ? `${fmtNum(sd.zt as number, 2)} m NGF` : 'non renseignée : nivellement à faire'],
    ['Contrat / observation', m.obs || '—'],
  ]
  const ctl: { ok: boolean; t: string }[] = [
    { ok: pas === null || pas <= 2.05, t: pas === null ? '' : `Pas d’enregistrement ${fmtNum(pas, 1)} cm${pas <= 2.05 ? ' (≤ 2 cm exigé)' : ' : supérieur aux 1 à 2 cm exigés'}` },
    { ok: hasPR, t: hasPR ? 'Pression de retenue enregistrée (5 paramètres)' : 'Pression de retenue absente : exigée par la DDTM (4 à 5 paramètres)' },
    { ok: !!sd && ok(sd.x) && ok(sd.y), t: sd && ok(sd.x) && ok(sd.y) ? 'Tête de sondage positionnée' : 'Position de la tête à renseigner (X, Y)' },
    { ok: !!sd && ok(sd.zt), t: sd && ok(sd.zt) ? 'Cote NGF de la tête renseignée' : 'Cote NGF de la tête à renseigner' },
  ].filter((c) => c.t)
  return (
    <SideCard title="Enregistrement" sub="en-tête du relevé" summary={`${m.machine || 'machine ?'} · ${fmtNum(zmax)} m`}>
      <Table><TableBody className="text-xs">{L.map(([k, v]) => <TableRow key={k}><TableCell className="py-1 text-muted-foreground">{k}</TableCell><TableCell className="py-1 text-right">{v}</TableCell></TableRow>)}</TableBody></Table>
      <ul className="space-y-1 text-[11px]">{ctl.map((c) => <li key={c.t} className={'flex gap-1.5 ' + (c.ok ? 'text-muted-foreground' : 'text-amber-700 dark:text-amber-400')}>{c.ok ? '✓' : <AlertTriangle className="mt-px h-3 w-3 shrink-0" />}<span>{c.t}</span></li>)}</ul>
    </SideCard>
  )
}

function MwdCard({ M, e }: { M: Record<string, any>; e: Essai }) {
  const v = (x: unknown, d: number) => (ok(x) ? fmtNum(x as number, d) : '—')
  const dr = (a: number, b: number, d: number) => (ok(a) && ok(b) ? ` · dérive ${b - a >= 0 ? '+' : ''}${fmtNum(b - a, d)}` : '')
  return (
    <SideCard title="Calage MWD" sub="ISO 22476-15" summary={M.ok ? `VIAmax ${v(M.VIAmax, 1)} m/h · ${M.vides.length} vide(s) franc(s)` : 'étalonnage à renseigner'}>
        {!M.ok ? <p className="text-xs text-muted-foreground">Renseignez l’étalonnage à vide de début et de fin de forage : les valeurs nettes (PO − PO0, CR − CR0), l’indice Ir = 1 − VIA/VIAmax et le repérage des vides francs en découlent.</p> : (
          <>
            <Table><TableBody className="text-xs">
              <TableRow><TableCell className="py-1 text-muted-foreground">VIAmax (à vide)</TableCell><TableCell className="num py-1 text-right">{v(M.VIAmax, 1)} m/h</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">PO0 début → fin</TableCell><TableCell className="num py-1 text-right">{v(M.PO.d, 1)} → {v(M.PO.f, 1)} bar{dr(M.PO.d, M.PO.f, 1)}</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">CR0 début → fin</TableCell><TableCell className="num py-1 text-right">{v(M.CR.d, 1)} → {v(M.CR.f, 1)} bar{dr(M.CR.d, M.CR.f, 1)}</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">Énergie spécifique Es</TableCell><TableCell className="num py-1 text-right">{M.esN ? `${v(M.esMoy, 1)} MJ/m³` : 'renseigner Sv, km, Dt, Nrot'}</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">Étalonnage utilisé</TableCell><TableCell className="num py-1 text-right">{M.df ? 'début + fin' : 'début seul'} <Button size="xs" variant="ghost" onClick={() => rawActions.patch(e.id, (d) => { d.par.calMode = M.df ? 'd' : 'df' })}>{M.df ? 'Début seul' : 'Début + fin'}</Button></TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">Proches du vide (Ip ≥ 80 %)</TableCell><TableCell className="num py-1 text-right">{(M.proches ?? []).length ? (M.proches as number[][]).map((q) => `${fmtNum(q[0])} → ${fmtNum(q[1])} m`).join(' · ') : 'aucun'}</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">Vides francs</TableCell><TableCell className="num py-1 text-right">{M.vides.length ? (M.vides as [number, number, { pi: boolean | null; pr: boolean | null; bride: boolean }][]).map((q) => `${fmtNum(q[0])} → ${fmtNum(q[1])} m${q[2] ? ` (${[q[2].bride ? 'sous retenue' : '', q[2].pi ? 'PI en chute' : '', q[2].pr ? 'PR en hausse' : ''].filter(Boolean).join(', ')})` : ''}`).join(' · ') : 'aucun'}</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">Terrains décomprimés</TableCell><TableCell className="num py-1 text-right">{(M.decomp ?? []).length ? (M.decomp as [number, number, boolean, boolean][]).map((q) => `${fmtNum(q[0])} → ${fmtNum(q[1])} m${q[2] ? ' (bourrage possible)' : q[3] ? ' (pertes partielles)' : ''}`).join(' · ') : 'aucun'}</TableCell></TableRow>
              {(M.tiges ?? []).length > 0 && <TableRow><TableCell className="py-1 text-muted-foreground">Ajouts de tiges</TableCell><TableCell className="num py-1 text-right" title="Pics parasites à la reprise d'avance : ni vide ni décompression n'est signalé à ±5 cm">{(M.tiges as number[]).map((z) => fmtNum(z)).join(' · ')} m</TableCell></TableRow>}
              <TableRow><TableCell className="py-1 text-muted-foreground">Pression de retenue</TableCell><TableCell className="py-1 text-right">{M.hasPR ? 'enregistrée' : 'non enregistrée : un vide sous retenue peut passer inaperçu'}</TableCell></TableRow>
              <TableRow><TableCell className="py-1 text-muted-foreground">Diagnostic (DDTM 76 / 27)</TableCell><TableCell className="py-1 text-right font-medium">{M.vides.length ? 'Positif : vide franc, à vérifier par caméra ou sonar' : (M.decomp ?? []).length ? 'Décomprimé : constructible sous conditions' : 'Négatif sur ce sondage'}</TableCell></TableRow>
            </TableBody></Table>
            {M.over > 0.5 && <Badge variant="warning" className="whitespace-normal"><AlertTriangle className="mr-1 h-3 w-3 shrink-0" />VIA mesurée supérieure à VIAmax sur {fmtNum(M.over * 100, 0)} % du profil : étalonnage incohérent, Ir non utilisé</Badge>}
            <div className="rounded-md border border-primary/20 bg-primary/5 p-2 text-[11px] leading-snug"><b>Lecture des diagraphies instantanées (guide LCPC) :</b> <RefBadge kind="indic" note="Les seuils de repérage (1,5 × médiane, 40 % de PO, 15 cm) sont des réglages de l’application, à caler sur vos forages." /> vide franc ⇒ VIA augmente fortement, PO et PI chutent brutalement. Terrain décomprimé ou bourrage ⇒ VIA augmente sensiblement, PO constante ou en légère baisse, PI tend à croître (surtout en terrain argileux). Marno-argileux : le bourrage fausse le lien VIA–PO ; on n’interprète qu’en croisant plusieurs paramètres. La VIA maximale d’un vide dépend de sa hauteur : étalonner par des tests de chute libre du train de tiges à plusieurs profondeurs.</div>
            <p className="text-[11px] text-muted-foreground">PO net = PO − PO0, CR net = CR − CR0 (par défaut dérive répartie linéairement entre début et fin). Un vide franc exige la concomitance : VIA en chute libre, PO et CR effondrés ; PI en chute et PR en hausse confirment. Ir = 1 − VIA/VIAmax : Ir &lt; 0,3 ⇒ VIA &gt; 70 % de VIAmax (très décomprimé). Seuils de classe provisoires : à caler sur un forage d’étalonnage.</p>
          </>
        )}
    </SideCard>
  )
}

export function StrataCard({ sd, open }: { sd: Sondage; open?: boolean }) {
  const project = useProject((s) => s.project)
  const strata = [...sd.strata].sort((a, b) => a.top - b.top)
  return (
    <SideCard title={`Couches de ${sd.name}`} defaultOpen={!!open} summary={`${strata.length} strate(s) · glisser les limites sur le graphique`} action={<Button size="icon-sm" variant="ghost" aria-label="Ajouter une strate" onClick={() => actions.addStratum(sd.id)} disabled={!project.layers.length}><Plus /></Button>}>
      <div className="space-y-1.5">
        {strata.map((t) => (
          <div key={t.id} className="flex items-center gap-1.5">
            <Select value={t.layerId} onValueChange={(v) => actions.updateStratum(sd.id, t.id, { layerId: v })}><SelectTrigger className="h-8 min-w-0 flex-1 text-xs"><SelectValue /></SelectTrigger><SelectContent>{project.layers.map((l) => <SelectItem key={l.id} value={l.id}><span className="flex items-center gap-2"><Swatch color={l.color} />{l.name}{l.form?.trim() && <span className="text-muted-foreground">· {l.form.trim()}</span>}</span></SelectItem>)}</SelectContent></Select>
            <NumInput className="h-8 w-14 border-input text-xs" value={t.top} onCommit={(v) => v !== null && actions.updateStratum(sd.id, t.id, { top: v })} />
            <NumInput className="h-8 w-14 border-input text-xs" value={t.base} onCommit={(v) => v !== null && actions.updateStratum(sd.id, t.id, { base: v })} />
            <Button variant="ghost" size="icon-sm" aria-label="Scinder" onClick={() => actions.splitStratum(sd.id, t.id, (t.top + t.base) / 2)}><Scissors /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Supprimer" className="text-muted-foreground hover:text-destructive" onClick={() => actions.deleteStratum(sd.id, t.id)}><Trash2 /></Button>
          </div>
        ))}
        {!strata.length && <p className="text-xs text-muted-foreground">Aucune strate.</p>}
        <p className="pt-1 text-[11px] text-muted-foreground">Glissez une limite sur le graphique pour la déplacer.</p>
      </div>
    </SideCard>
  )
}
