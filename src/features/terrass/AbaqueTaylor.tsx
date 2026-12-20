import * as React from 'react'
import { Check, MousePointerClick, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { NumInput } from '@/components/common'
import { cisCouche } from '@/core/talus'
import { betaAdmissible, betaPassant, courbeBeta, fsTalus, hMax, hPourV, pointA, type Talus } from '@/core/taylorAbaque'
import { useProject } from '@/store/project'

const fr = (v: number, d = 2) => (isFinite(v) ? v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '∞')
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI
const C = { prim: 'hsl(var(--primary))', talus: 'hsl(25 90% 48%)', ink: 'hsl(var(--foreground))', mut: 'hsl(var(--muted-foreground))', grid: 'hsl(var(--border))', ok: 'hsl(var(--success))', ko: 'hsl(var(--destructive))' }
const BETAS = [10, 20, 30, 40, 50, 60, 70, 80, 90]
const PHI_MAX = 45

interface Props { open: boolean; onOpenChange: (v: boolean) => void; beta: number; fs: number; hDefaut?: number; onApply?: (hPourV: number) => void }

/** Angle de talus par l'abaque de Taylor-Biarez : saisie, abaque interactif, coupe du talus et Fs en fonction de β */
export function AbaqueTaylorDialog({ open, onOpenChange, beta: beta0, fs: fs0, hDefaut, onApply }: Props) {
  const project = useProject((s) => s.project)
  const [s, setS] = React.useState<Talus>({ gam: 20, c: 5, phi: 30, H: 3 })
  const [Fs, setFs] = React.useState(fs0)
  const [beta, setBeta] = React.useState(beta0)
  const [sol, setSol] = React.useState('libre')
  React.useEffect(() => { if (open) { setBeta(Math.round(beta0 * 10) / 10); setFs(fs0); if (hDefaut && hDefaut > 0) setS((x) => ({ ...x, H: Math.round(hDefaut * 100) / 100 })) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // couches du projet utilisées dans les sondages, avec leurs paramètres retenus (saisis, sinon moyennes des essais)
  const couches = React.useMemo(() => {
    const used = new Set(project.sondages.flatMap((sd) => sd.strata.map((x) => x.layerId)))
    return project.layers.filter((l) => used.has(l.id)).map((l) => ({ l, p: cisCouche(project, l.id) })).filter(({ p }) => p.c !== null || p.phi !== null || p.cu !== null)
  }, [project])
  const choisir = (id: string) => {
    setSol(id)
    const k = couches.find((x) => x.l.id === id); if (!k) return
    const ct = id.endsWith('|ct'), p = k.p
    setS((x) => ({ ...x, gam: p.gam, c: ct ? p.cu ?? 0 : p.c ?? 0, phi: ct ? 0 : Math.min(PHI_MAX, p.phi ?? 0) }))
  }

  const ok = s.gam > 0 && s.H > 0 && s.c >= 0 && s.phi >= 0 && Fs > 0
  const r = React.useMemo(() => {
    if (!ok) return null
    const A = pointA(s), bAdm = betaAdmissible(s, Fs), fs = fsTalus(s, beta)
    return { A, B: [A[0] / Fs, A[1] / Fs] as [number, number], bAdm, fs, Ct: isFinite(fs) ? ([A[0] / fs, A[1] / fs] as [number, number]) : null, hmax: hMax(s, beta, Fs) }
  }, [s, Fs, beta, ok])
  const set = (k: keyof Talus) => (v: number | null) => { if (v !== null) { setS((x) => ({ ...x, [k]: k === 'phi' ? Math.min(PHI_MAX, v) : v })); setSol('libre') } }
  const verdict = r && (r.fs >= Fs - 1e-9)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto scroll-thin">
        <DialogHeader>
          <DialogTitle>Angle de talus · abaque de Taylor-Biarez</DialogTitle>
          <DialogDescription>Talus homogène de hauteur H et d’angle β. Point A = (c / γH ; tan φ) ; le point B où la droite OA coupe la courbe de l’angle β donne Fs = OA / OB.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
          {/* —— saisie —— */}
          <div className="space-y-4">
            <section className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sol</h3>
              <Select value={sol} onValueChange={choisir}>
                <SelectTrigger className="h-8 text-xs" aria-label="Reprendre les paramètres d’une couche"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="libre">Saisie libre</SelectItem>
                  {!couches.length && <SelectItem value="aucune" disabled>Aucune couche avec c′, φ′ ou cu (Formations &amp; faciès)</SelectItem>}
                  {couches.map(({ l, p }) => [
                    (p.c !== null || p.phi !== null) && <SelectItem key={l.id} value={l.id}>{l.name} · long terme (c′ {p.c ?? '–'}, φ′ {p.phi ?? '–'})</SelectItem>,
                    p.cu !== null ? <SelectItem key={l.id + '|ct'} value={l.id + '|ct'}>{l.name} · court terme (cu {p.cu})</SelectItem> : null,
                  ])}
                </SelectContent>
              </Select>
              <Champ l="γ" u="kN/m³" v={s.gam} on={set('gam')} d={1} />
              <Champ l="c" u="kPa" v={s.c} on={set('c')} d={1} />
              <Champ l="φ" u="°" v={s.phi} on={set('phi')} d={1} max={PHI_MAX} />
            </section>
            <section className="space-y-3 rounded-lg border bg-muted/30 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Talus</h3>
              <Champ l="H" u="m" v={s.H} on={set('H')} d={2} />
              <Slider min={0.5} max={15} step={0.1} value={[s.H]} onValueChange={([v]) => setS((x) => ({ ...x, H: v }))} aria-label="Hauteur du talus" />
              <Champ l="β" u="°" v={beta} on={(v) => v !== null && setBeta(Math.min(90, Math.max(1, v)))} d={1} />
              <Slider min={5} max={90} step={0.5} value={[beta]} onValueChange={([v]) => setBeta(v)} aria-label="Angle du talus" />
              <p className="text-right text-xs text-muted-foreground">soit {fr(hPourV(beta), 2)} H pour 1 V · {fr(100 * Math.tan(rad(beta)), 0)} %</p>
              <Champ l="Fs visé" u="" v={Fs} on={(v) => v !== null && v > 0 && setFs(v)} d={2} />
            </section>
            {r && <Resultats r={r} beta={beta} Fs={Fs} verdict={!!verdict} s={s} onApply={onApply && r.bAdm !== null ? () => { onApply(Math.ceil(hPourV(r.bAdm!) * 20) / 20); onOpenChange(false) } : undefined} />}
          </div>
          {/* —— graphiques —— */}
          <div className="min-w-0 space-y-4">
            {r ? <Abaque A={r.A} B={r.B} Ct={r.Ct} bAdm={r.bAdm} beta={beta} Fs={Fs} fs={r.fs} onPick={(b) => setBeta(Math.round(b * 2) / 2)} /> : <p className="text-sm text-muted-foreground">Renseignez γ, H et Fs (strictement positifs).</p>}
            {r && <div className="grid gap-4 md:grid-cols-2">
              <CoupeTalus H={s.H} beta={beta} bAdm={r.bAdm} fs={r.fs} Fs={Fs} />
              <FsBeta s={s} beta={beta} Fs={Fs} bAdm={r.bAdm} />
            </div>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Champ({ l, u, v, on, d, max }: { l: string; u: string; v: number; on: (v: number | null) => void; d: number; max?: number }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="w-16 shrink-0 font-medium">{l}</span>
      <NumInput className="h-8 w-full rounded-md border border-input bg-background px-2 text-right num" value={v} decimals={d} min={0} max={max} ariaLabel={l} onCommit={on} />
      <span className="w-12 shrink-0 text-xs text-muted-foreground">{u}</span>
    </label>
  )
}

function Resultats({ r, beta, Fs, verdict, s, onApply }: { r: { bAdm: number | null; fs: number; hmax: number; A: [number, number] }; beta: number; Fs: number; verdict: boolean; s: Talus; onApply?: () => void }) {
  return (
    <section className="space-y-2.5">
      <div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
        <div className="text-xs text-muted-foreground">Pente admissible pour Fs = {fr(Fs)}</div>
        {r.bAdm === null
          ? <div className="mt-0.5 text-lg font-semibold">talus vertical admissible</div>
          : <><div className="mt-0.5 text-2xl font-semibold tabular-nums" style={{ color: C.prim }}>β ≤ {fr(r.bAdm, 1)}°</div>
            <div className="text-xs text-muted-foreground">{fr(hPourV(r.bAdm), 2)} H pour 1 V · {fr(100 * Math.tan(rad(r.bAdm)), 0)} %</div></>}
        {onApply && <Button size="sm" variant="outline" className="mt-2 h-7 w-full text-xs" onClick={onApply} title="Reporte cette pente (arrondie au 1/20 supérieur) comme talus de fouille du projet">Appliquer au talus de fouille</Button>}
      </div>
      <div className={`rounded-lg border p-3 ${verdict ? 'border-[hsl(var(--success))]/40 bg-[hsl(var(--success))]/5' : 'border-destructive/40 bg-destructive/5'}`}>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{verdict ? <Check className="size-3.5" style={{ color: C.ok }} /> : <TriangleAlert className="size-3.5" style={{ color: C.ko }} />}Talus à β = {fr(beta, 1)}°, H = {fr(s.H)} m</div>
        <div className="mt-0.5 text-xl font-semibold tabular-nums">Fs = {isFinite(r.fs) ? fr(r.fs) : '> 50'}</div>
        <div className="text-xs text-muted-foreground">{verdict ? 'au moins égal' : 'inférieur'} au Fs visé ({fr(Fs)}) · hauteur maximale à cette pente : {isFinite(r.hmax) ? `${fr(r.hmax)} m` : 'illimitée'}</div>
      </div>
      <div className="rounded-lg border p-3 text-xs text-muted-foreground">
        <div>Point A : c / γH = <b className="num text-foreground">{fr(r.A[0], 4)}</b> · tan φ = <b className="num text-foreground">{fr(r.A[1], 4)}</b></div>
        <div className="mt-1">Sans cohésion : Fs = tan φ / tan β = <b className="num text-foreground">{fr(Math.tan(rad(s.phi)) / Math.tan(rad(beta)))}</b></div>
      </div>
    </section>
  )
}

/* —— abaque interactif —— */
const AW = 680, AH = 470, M = { l: 58, r: 18, t: 18, b: 46 }
function Abaque({ A, B, Ct, bAdm, beta, Fs, fs, onPick }: { A: [number, number]; B: [number, number]; Ct: [number, number] | null; bAdm: number | null; beta: number; Fs: number; fs: number; onPick: (b: number) => void }) {
  const xMax = Math.max(0.26, Math.ceil(A[0] * 1.1 * 50) / 50), yMax = Math.max(1, Math.min(1.05, A[1] * 1.05))
  const W = AW - M.l - M.r, H = AH - M.t - M.b
  const X = (x: number) => M.l + (x / xMax) * W, Y = (y: number) => M.t + H - (y / yMax) * H
  const path = (pts: [number, number][]) => pts.filter((p) => p[0] <= xMax * 1.001).map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')
  const [hov, setHov] = React.useState<[number, number] | null>(null)
  const ref = React.useRef<SVGSVGElement>(null)
  const lire = (e: React.MouseEvent): [number, number] | null => {
    const svg = ref.current; if (!svg) return null
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
    const q = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    const x = ((q.x - M.l) / W) * xMax, y = ((M.t + H - q.y) / H) * yMax
    return x >= 0 && x <= xMax && y >= 0 && y <= yMax ? [x, y] : null
  }
  const bh = hov ? betaPassant(hov[0], hov[1]) : null
  const xt = Array.from({ length: Math.round(xMax / 0.05) + 1 }, (_, i) => i * 0.05)
  const yt = Array.from({ length: Math.floor(yMax * 10 + 1e-9) + 1 }, (_, i) => i / 10)
  const lab = (b: number): [number, number, 'start' | 'middle'] => b < 45 ? [X(0) + 4, Y(Math.tan(rad(b))) - 4, 'start'] : (() => { const c = courbeBeta(b, yMax); const p = c.reduce((a, q) => (Math.abs(q[1] - yMax) < Math.abs(a[1] - yMax) ? q : a)); return [X(p[0]), Y(yMax) - 4, 'middle'] })()
  return (
    <figure className="rounded-lg border bg-card p-2">
      <svg ref={ref} viewBox={`0 0 ${AW} ${AH}`} className="w-full select-none" style={{ cursor: hov ? 'crosshair' : 'default' }}
        onMouseMove={(e) => setHov(lire(e))} onMouseLeave={() => setHov(null)} onClick={(e) => { const p = lire(e); const b = p && betaPassant(p[0], p[1]); if (b !== null && b !== undefined) onPick(b) }}
        role="img" aria-label="Abaque de Taylor-Biarez">
        {/* quadrillage */}
        {xt.map((x) => <line key={'x' + x} x1={X(x)} x2={X(x)} y1={Y(0)} y2={Y(yMax)} stroke={C.grid} strokeWidth={x % 0.1 < 1e-9 || Math.abs((x % 0.1) - 0.1) < 1e-9 ? 1 : 0.6} />)}
        {Array.from({ length: Math.round(xMax / 0.01) + 1 }, (_, i) => i * 0.01).map((x) => <line key={'xf' + x} x1={X(x)} x2={X(x)} y1={Y(0)} y2={Y(yMax)} stroke={C.grid} strokeWidth={0.35} />)}
        {yt.map((y) => <line key={'y' + y} x1={X(0)} x2={X(xMax)} y1={Y(y)} y2={Y(y)} stroke={C.grid} strokeWidth={0.8} />)}
        {/* axes */}
        <line x1={X(0)} x2={X(xMax)} y1={Y(0)} y2={Y(0)} stroke={C.ink} strokeWidth={1.2} />
        <line x1={X(0)} x2={X(0)} y1={Y(0)} y2={Y(yMax)} stroke={C.ink} strokeWidth={1.2} />
        {xt.map((x) => <text key={'tx' + x} x={X(x)} y={Y(0) + 15} fontSize={11} textAnchor="middle" fill={C.mut}>{fr(x, 2)}</text>)}
        {yt.map((y) => <text key={'ty' + y} x={X(0) - 6} y={Y(y) + 4} fontSize={11} textAnchor="end" fill={C.mut}>{fr(y, 1)}</text>)}
        <text x={X(xMax / 2)} y={AH - 8} fontSize={12} textAnchor="middle" fill={C.ink}>c / (γ·H) = 1 / Ns</text>
        <text transform={`translate(15 ${Y(yMax / 2)}) rotate(-90)`} fontSize={12} textAnchor="middle" fill={C.ink}>tan φ</text>
        {/* courbes de l'abaque */}
        {BETAS.map((b) => { const [lx, ly, an] = lab(b); return (
          <g key={b}><path d={path(courbeBeta(b, yMax))} fill="none" stroke={C.ink} strokeOpacity={0.55} strokeWidth={1.3} />
            <text x={lx} y={ly} fontSize={10.5} textAnchor={an} fill={C.mut}>{b}°</text></g>) })}
        {/* courbe du talus étudié et courbe admissible */}
        <path d={path(courbeBeta(beta, yMax))} fill="none" stroke={C.talus} strokeWidth={2.2} strokeDasharray="7 4" />
        {bAdm !== null && <path d={path(courbeBeta(bAdm, yMax))} fill="none" stroke={C.prim} strokeWidth={2.6} />}
        {/* droite OA et points */}
        <line x1={X(0)} y1={Y(0)} x2={X(Math.min(A[0], xMax))} y2={Y(A[0] > xMax ? (A[1] * xMax) / A[0] : A[1])} stroke={C.ink} strokeWidth={1.6} />
        {Ct && <Pt x={X(Ct[0])} y={Y(Ct[1])} c={C.talus} t={`Fs = ${isFinite(fs) ? fr(fs) : '∞'}`} below />}
        <Pt x={X(B[0])} y={Y(B[1])} c={C.prim} t={`B (Fs = ${fr(Fs)})`} />
        <Pt x={X(A[0])} y={Y(A[1])} c={C.ink} t="A" big />
        {/* lecture au survol */}
        {hov && <g pointerEvents="none">
          <line x1={X(hov[0])} x2={X(hov[0])} y1={Y(0)} y2={Y(yMax)} stroke={C.mut} strokeDasharray="3 3" strokeWidth={0.8} />
          <line x1={X(0)} x2={X(xMax)} y1={Y(hov[1])} y2={Y(hov[1])} stroke={C.mut} strokeDasharray="3 3" strokeWidth={0.8} />
          {bh !== null && <path d={path(courbeBeta(bh, yMax))} fill="none" stroke={C.mut} strokeWidth={1.2} strokeDasharray="2 3" />}
        </g>}
        {/* légende */}
        <g transform={`translate(${X(xMax) - 205} ${M.t + 8})`} fontSize={11}>
          <rect width={200} height={bAdm !== null ? 50 : 32} rx={6} fill="hsl(var(--card))" stroke={C.grid} />
          <line x1={10} x2={34} y1={16} y2={16} stroke={C.talus} strokeWidth={2.2} strokeDasharray="7 4" /><text x={40} y={20} fill={C.ink}>talus étudié, β = {fr(beta, 1)}°</text>
          {bAdm !== null && <><line x1={10} x2={34} y1={36} y2={36} stroke={C.prim} strokeWidth={2.6} /><text x={40} y={40} fill={C.ink}>admissible, β = {fr(bAdm, 1)}°</text></>}
        </g>
      </svg>
      <figcaption className="flex min-h-6 items-center gap-2 px-1 text-xs text-muted-foreground">
        {hov ? <span className="num">c/γH = {fr(hov[0], 3)} · tan φ = {fr(hov[1], 3)} (φ = {fr(deg(Math.atan(hov[1])), 1)}°) · courbe passante : {bh === null ? 'au-delà de 90°' : `β = ${fr(bh, 1)}°`}</span>
          : <><MousePointerClick className="size-3.5" /> Survolez l’abaque pour lire la courbe passante ; cliquez pour prendre cet angle comme talus étudié.</>}
      </figcaption>
    </figure>
  )
}

function Pt({ x, y, c, t, big, below }: { x: number; y: number; c: string; t: string; big?: boolean; below?: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r={big ? 5.5 : 4.5} fill={c} stroke="hsl(var(--card))" strokeWidth={1.5} />
      <text x={x + 8} y={below ? y + 16 : y - 7} fontSize={12} fontWeight={600} fill={c} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">{t}</text>
    </g>
  )
}

/* —— coupe du talus : pente étudiée et pente admissible —— */
function CoupeTalus({ H, beta, bAdm, fs, Fs }: { H: number; beta: number; bAdm: number | null; fs: number; Fs: number }) {
  const VW = 340, VH = 210, x0 = 70, yTop = 50, yBot = 170
  const k = (yBot - yTop) / H                                  // px par mètre (verticale)
  const lng = (b: number) => Math.min(240, (H / Math.tan(rad(b))) * k)   // emprise horizontale du talus
  const xs = x0 + lng(beta), xa = bAdm !== null ? x0 + lng(bAdm) : x0
  const arc = (b: number, xp: number, r: number, c: string) => { const a = rad(b); return <path d={`M${xp - r} ${yBot}A${r} ${r} 0 0 1 ${xp - r * Math.cos(a)} ${yBot - r * Math.sin(a)}`} fill="none" stroke={c} strokeWidth={1.2} /> }
  const ok = fs >= Fs - 1e-9
  return (
    <figure className="rounded-lg border bg-card p-2">
      <figcaption className="px-1 pb-1 text-xs font-medium">Coupe du talus</figcaption>
      <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full" role="img" aria-label="Coupe du talus">
        <defs><pattern id="hach-talus" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke={C.mut} strokeOpacity={0.35} strokeWidth="1.2" /></pattern></defs>
        {/* massif */}
        <path d={`M8 ${yTop}H${x0}L${xs} ${yBot}H${VW - 8}V${VH - 10}H8Z`} fill="url(#hach-talus)" />
        <path d={`M8 ${yTop}H${x0}L${xs} ${yBot}H${VW - 8}`} fill="none" stroke={ok ? C.talus : C.ko} strokeWidth={2.4} strokeLinejoin="round" />
        {bAdm !== null && <path d={`M${x0} ${yTop}L${xa} ${yBot}`} stroke={C.prim} strokeWidth={2} strokeDasharray="6 4" />}
        {arc(beta, xs, 26, ok ? C.talus : C.ko)}
        <text x={xs - 32} y={yBot - 8} fontSize={11} textAnchor="end" fill={ok ? C.talus : C.ko} fontWeight={600} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">{fr(beta, 1)}°</text>
        {bAdm !== null && <text x={(x0 + xa) / 2 - 7} y={(yTop + yBot) / 2 + 4} fontSize={11} textAnchor="end" fill={C.prim} fontWeight={600} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">{fr(bAdm, 1)}° adm.</text>}
        {/* cote H */}
        <line x1={44} x2={44} y1={yTop} y2={yBot} stroke={C.ink} strokeWidth={1} />
        <line x1={38} x2={50} y1={yTop} y2={yTop} stroke={C.ink} /><line x1={38} x2={50} y1={yBot} y2={yBot} stroke={C.ink} />
        <text transform={`translate(36 ${(yTop + yBot) / 2}) rotate(-90)`} fontSize={12} textAnchor="middle" fill={C.ink} stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">H = {fr(H, 2)} m</text>
        <text x={x0 + 4} y={yTop - 10} fontSize={11} fill={C.mut}>{fr(hPourV(beta), 2)} H / 1 V</text>
        <text x={VW - 10} y={22} fontSize={12} textAnchor="end" fontWeight={600} fill={ok ? C.ok : C.ko}>Fs = {isFinite(fs) ? fr(fs) : '> 50'} {ok ? '≥' : '<'} {fr(Fs)}</text>
      </svg>
    </figure>
  )
}

/* —— Fs en fonction de β —— */
function FsBeta({ s, beta, Fs, bAdm }: { s: Talus; beta: number; Fs: number; bAdm: number | null }) {
  const VW = 340, VH = 210, m = { l: 34, r: 10, t: 14, b: 28 }, W = VW - m.l - m.r, Hh = VH - m.t - m.b
  const pts = React.useMemo(() => Array.from({ length: 81 }, (_, i) => { const b = 10 + i; return [b, fsTalus(s, b)] as [number, number] }), [s])
  const yMax = Math.min(5, Math.max(2, Math.ceil(Fs * 2)))
  const X = (b: number) => m.l + ((b - 10) / 80) * W, Y = (f: number) => m.t + Hh - (Math.min(f, yMax) / yMax) * Hh
  const d = pts.filter((p) => isFinite(p[1])).map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')
  const fsb = fsTalus(s, beta)
  return (
    <figure className="rounded-lg border bg-card p-2">
      <figcaption className="px-1 pb-1 text-xs font-medium">Fs en fonction de l’angle du talus</figcaption>
      <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full" role="img" aria-label="Coefficient de sécurité en fonction de l’angle">
        {[10, 30, 50, 70, 90].map((b) => <g key={b}><line x1={X(b)} x2={X(b)} y1={m.t} y2={m.t + Hh} stroke={C.grid} /><text x={X(b)} y={VH - 10} fontSize={10} textAnchor="middle" fill={C.mut}>{b}°</text></g>)}
        {Array.from({ length: yMax + 1 }, (_, i) => i).map((f) => <g key={f}><line x1={m.l} x2={m.l + W} y1={Y(f)} y2={Y(f)} stroke={C.grid} /><text x={m.l - 5} y={Y(f) + 3.5} fontSize={10} textAnchor="end" fill={C.mut}>{f}</text></g>)}
        <rect x={m.l} y={Y(Fs)} width={W} height={m.t + Hh - Y(Fs)} fill={C.ko} fillOpacity={0.06} />
        <line x1={m.l} x2={m.l + W} y1={Y(Fs)} y2={Y(Fs)} stroke={C.ko} strokeDasharray="5 3" strokeWidth={1.2} />
        <text x={m.l + W - 2} y={Y(Fs) - 4} fontSize={10} textAnchor="end" fill={C.ko}>Fs visé {fr(Fs)}</text>
        <path d={d} fill="none" stroke={C.ink} strokeWidth={2} />
        {bAdm !== null && <><line x1={X(bAdm)} x2={X(bAdm)} y1={Y(Fs)} y2={m.t + Hh} stroke={C.prim} strokeWidth={1.4} /><circle cx={X(bAdm)} cy={Y(Fs)} r={4} fill={C.prim} /></>}
        {beta >= 10 && isFinite(fsb) && <circle cx={X(beta)} cy={Y(fsb)} r={4.5} fill={C.talus} stroke="hsl(var(--card))" strokeWidth={1.5} />}
      </svg>
    </figure>
  )
}
