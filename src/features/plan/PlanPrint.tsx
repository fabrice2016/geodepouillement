import * as React from 'react'
import { createPortal } from 'react-dom'
import { ImagePlus, Printer, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { groupColor, groupsOf } from '@/core/calc'
import { iconOf, typeLabel } from './sondIcon'
import { DATA_KEYS, TEST } from '@/core/catalog'
import { ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { crsLabel, planCrs, toPlanXY } from '@/lib/geo'
import { fmtNum } from '@/lib/utils'
import { PLAN_BG, useUI, type PlanBg } from '@/store/ui'
import { Basemap, PlanImage, creditsOf, type Frame } from './Basemap'

/** Plan de situation (cartes locale et régionale) et plan d'implantation à l'échelle, avec cartouche, légende, échelle graphique et nord */
export interface PPCfg {
  fmt: 'A4' | 'A3'; ori: 'l' | 'p'
  sit: boolean; imp: boolean
  scale: number; sitL: number; sitR: number // dénominateurs d'échelle (0 = automatique pour l'implantation)
  grid: boolean; legend: boolean; table: boolean; names: boolean; tests: boolean
  title: string; ind: string; date: string; dessin: string; chef: string; appr: string; chantier: string; adresse: string; dossier: string; org: string
}
export const PP_INIT: PPCfg = { fmt: 'A3', ori: 'l', sit: true, imp: true, scale: 0, sitL: 25000, sitR: 250000, grid: true, legend: true, table: false, names: true, tests: true, title: 'PLAN D’IMPLANTATION', ind: 'A', date: '', dessin: '', chef: '', appr: '', chantier: '', adresse: '', dossier: '', org: '' }
export const IMP_SCALES = [100, 200, 250, 500, 1000, 1500, 2000, 2500, 5000, 10000]
const fr = (n: number) => n.toLocaleString('fr-FR').replace(/ /g, ' ')
const today = () => new Date().toLocaleDateString('fr-FR')
const dims = (fmt: 'A4' | 'A3', ori: 'l' | 'p') => { const a = fmt === 'A3' ? [420, 297] : [297, 210]; return ori === 'l' ? { W: a[0], H: a[1] } : { W: a[1], H: a[0] } }
type Pt = { s: Sondage; x: number; y: number; auto: boolean }
const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]
const GRID = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]
const FONT = 'Arial, Helvetica, sans-serif'

interface Common { project: Project; cfg: PPCfg; pts: Pt[]; geo: boolean; pc: string }

/** Zone cartographique : fond (tuiles, plan de masse), graticule, puis tracé fourni par l'appelant en coordonnées de feuille (mm) */
function MapArea({ x, y, w, h, cx, cy, den, bg, planImg, project, pc, grid, k, credit, children }: {
  x: number; y: number; w: number; h: number; cx: number; cy: number; den: number; bg: PlanBg; planImg: boolean; project: Project; pc: string; grid: boolean; k: number; credit?: boolean
  children: (f: { X: (v: number) => number; Y: (v: number) => number; sc: number }) => React.ReactNode
}) {
  const id = React.useId().replace(/:/g, '')
  const sc = 1000 / den // mm de feuille par mètre terrain
  const X = (v: number) => w / 2 + (v - cx) * sc, Y = (v: number) => h / 2 - (v - cy) * sc
  const inv = (u: number, v: number) => ({ x: cx + (u - w / 2) / sc, y: cy - (v - h / 2) / sc })
  const frame: Frame = { crs: pc, W: w, H: h, X, Y, inv, sc, cssScale: 6 }
  const geoBg = pc !== 'local' && (bg.base !== 'none' || bg.over.length > 0)
  const c0 = inv(0, h), c1 = inv(w, 0)
  const step = GRID.find((s) => s * sc >= 38 * k) ?? 100000
  const gx: number[] = [], gy: number[] = []
  for (let v = Math.ceil(c0.x / step) * step; v <= c1.x; v += step) gx.push(v)
  for (let v = Math.ceil(c0.y / step) * step; v <= c1.y; v += step) gy.push(v)
  const halo = { stroke: '#fff', strokeWidth: 0.9 * k, paintOrder: 'stroke' as const }
  const cr = geoBg ? creditsOf(bg) : ''
  return (
    <g transform={`translate(${x},${y})`}>
      <clipPath id={'mc' + id}><rect width={w} height={h} /></clipPath>
      <rect width={w} height={h} fill="#fff" />
      <g clipPath={`url(#mc${id})`}>
        {planImg && project.planImg && <PlanImage img={project.planImg} op={0.9} toPlan={(a, b) => toPlanXY(project.crs, a, b)} f={frame} />}
        {geoBg && <Basemap bg={bg} f={frame} />}
        {grid && <g fontFamily={FONT} fontSize={3.0 * k} fill="#111">
          {gx.map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={0} y2={h} stroke="#000" strokeOpacity={0.3} strokeWidth={0.3 * k} strokeDasharray={`${2 * k} ${1.5 * k}`} /><text x={X(v) + 1} y={h - 1.5 * k} {...halo}>{`X=${fr(Math.round(v))}`}</text></g>)}
          {gy.map((v) => <g key={'y' + v}><line y1={Y(v)} y2={Y(v)} x1={0} x2={w} stroke="#000" strokeOpacity={0.3} strokeWidth={0.3 * k} strokeDasharray={`${2 * k} ${1.5 * k}`} /><text transform={`translate(${3.4 * k},${Y(v) - 1}) rotate(-90)`} {...halo}>{`Y=${fr(Math.round(v))}`}</text></g>)}
        </g>}
        {children({ X, Y, sc })}
        {cr && credit !== false && <text x={w - 1.5} y={h - 1.2} textAnchor="end" fontFamily={FONT} fontSize={2.8 * k} fill="#111" stroke="#fff" strokeWidth={0.8 * k} paintOrder="stroke">{cr}</text>}
      </g>
      <rect width={w} height={h} fill="none" stroke="#000" strokeWidth={0.4} />
    </g>
  )
}

const ScaleBar = ({ x, y, sc, k, right }: { x: number; y: number; sc: number; k: number; right?: boolean }) => {
  const L = NICE.find((m) => m * sc >= 22 * k) ?? 100000
  const seg = 4, sw = (L * sc) / seg
  const lab = (m: number) => (m >= 1000 ? `${fmtNum(m / 1000, 0)} km` : `${fmtNum(m, 0)} m`)
  return (
    <g transform={`translate(${right ? x - L * sc - 12 * k : x},${y})`} fontFamily={FONT} fontSize={3.1 * k}>
      <rect x={-2 * k} y={-5.5 * k} width={L * sc + 14 * k} height={10.5 * k} fill="#fff" fillOpacity={0.85} />
      {Array.from({ length: seg }, (_, i) => <rect key={i} x={i * sw} y={0} width={sw} height={1.8 * k} fill={i % 2 ? '#fff' : '#000'} stroke="#000" strokeWidth={0.25} />)}
      <text x={0} y={-1.2 * k} textAnchor="middle">0</text>
      <text x={L * sc} y={-1.2 * k} textAnchor="middle">{lab(L)}</text>
      <text x={0} y={5 * k} fontSize={2.9 * k}>échelle graphique</text>
    </g>
  )
}
const North = ({ x, y, k }: { x: number; y: number; k: number }) => (
  <g transform={`translate(${x},${y}) scale(${k})`}>
    <circle r={9} fill="#fff" fillOpacity={0.9} stroke="#000" strokeWidth={0.35} />
    <path d="M0 -7.2 L2.6 2.4 L0 0.6 Z" fill="#000" /><path d="M0 -7.2 L-2.6 2.4 L0 0.6 Z" fill="#fff" stroke="#000" strokeWidth={0.3} />
    <text y={7.6} textAnchor="middle" fontFamily={FONT} fontSize={3.2} fontWeight={700}>N</text>
  </g>
)

/** Cartouche : indice, libellé, dates et intervenants, chantier, repère, échelle, logo */
const ACC = '#3398a8'
const CART_H = 36 // hauteur du cartouche (mm) : la même pour le cartouche et pour la place réservée sous les cartes
function Cartouche({ W, H, M, k, cfg, project, title, scaleTxt, logo }: { W: number; H: number; M: number; k: number; cfg: PPCfg; project: Project; title: string; scaleTxt: string; logo: string }) {
  const CH = CART_H * k, x0 = M, y0 = H - M - CH, w = W - 2 * M, LW = 56 * k, BAR = 2 * k
  const xs = x0 + BAR, lw = w - LW - BAR
  const r1 = 5 * k, r2 = 8.5 * k, yr3 = y0 + r1 + r2, r3 = CH - r1 - r2
  const fr0 = [0.07, 0.4, 0.13, 0.13, 0.14, 0.13]
  const cx = fr0.reduce<number[]>((a, f) => [...a, a[a.length - 1] + f * lw], [xs])
  const labels = ['IND.', 'LIBELLÉ', 'DATE', 'DESSIN', 'CHARGÉ D’AFFAIRE', 'APPROUVÉ']
  const vals = [cfg.ind, title, cfg.date || today(), cfg.dessin, cfg.chef, cfg.appr]
  const ln = { stroke: '#94a3b8', strokeWidth: 0.25 }
  const t = (v: string, n = 70) => (v.length > n ? v.slice(0, n - 1) + '…' : v)
  const crs = project.crs === 'local' ? 'Repère local' : crsLabel(planCrs(project.crs)).replace(/\s*\(.*\)/, '')
  const half = xs + lw * 0.5
  const info: [string, string][] = [['N° DE DOSSIER', cfg.dossier || project.dossier || '—'], ['COORDONNÉES', crs], ['ÉCHELLE', scaleTxt], ['FORMAT', `${cfg.fmt} · ${cfg.ori === 'l' ? 'paysage' : 'portrait'}`]]
  const lab = { fontSize: 2.8 * k, fill: '#334155', fontWeight: 700, letterSpacing: 0.1 * k } as const
  return (
    <g fontFamily={FONT}>
      <rect x={x0} y={y0} width={w} height={CH} fill="#fff" stroke="#0f172a" strokeWidth={0.6} />
      <rect x={x0} y={y0} width={BAR} height={CH} fill={ACC} />
      <rect x={xs} y={y0} width={lw} height={r1} fill="#f1f5f9" />
      <line x1={xs} x2={xs + lw} y1={y0 + r1} y2={y0 + r1} {...ln} /><line x1={xs} x2={xs + lw} y1={yr3} y2={yr3} stroke="#475569" strokeWidth={0.35} />
      <line x1={xs + lw} x2={xs + lw} y1={y0} y2={y0 + CH} stroke="#0f172a" strokeWidth={0.5} />
      {cx.slice(1, -1).map((v, i) => <line key={i} x1={v} x2={v} y1={y0} y2={yr3} {...ln} />)}
      {labels.map((l, i) => <text key={l} x={cx[i] + 1.4 * k} y={y0 + r1 - 1.6 * k} {...lab}>{l}</text>)}
      {vals.map((v, i) => <text key={i} x={i === 1 ? (cx[i] + cx[i + 1]) / 2 : cx[i] + 1.4 * k} textAnchor={i === 1 ? 'middle' : 'start'} y={y0 + r1 + r2 / 2 + (i === 1 ? 2 : 1.1) * k} fontSize={i === 1 ? 5.2 * k : 3.6 * k} fontWeight={700} fill="#0f172a" letterSpacing={i === 1 ? 0.3 * k : 0}>{t(v, i === 1 ? 38 : 22)}</text>)}
      <text x={xs + 2 * k} y={yr3 + 4 * k} {...lab}>CHANTIER</text>
      <text x={xs + 2 * k} y={yr3 + 9 * k} fontSize={4.2 * k} fontWeight={700} fill="#0f172a">{t(cfg.chantier || project.name, 52)}</text>
      <text x={xs + 2 * k} y={yr3 + 14 * k} {...lab}>ADRESSE</text>
      <text x={xs + 2 * k} y={yr3 + 18.4 * k} fontSize={3.6 * k} fontWeight={700} fill="#0f172a">{t(cfg.adresse || project.adresse || project.adresseGeo?.label || '—', 70)}</text>
      <line x1={half} x2={half} y1={yr3 + 2 * k} y2={y0 + CH - 2 * k} {...ln} />
      {info.map(([l, v], i) => {
        const col = i % 2, row = Math.floor(i / 2)
        const bx = half + 3 * k + col * lw * 0.25, by = yr3 + 4 * k + row * (r3 - 2) / 2
        return <g key={l}><text x={bx} y={by} {...lab}>{l}</text><text x={bx} y={by + 4.4 * k} fontSize={Math.min(3.6 * k, (lw * 0.25 - 4 * k) / (Math.max(1, v.length) * 0.58))} fontWeight={700} fill="#0f172a">{v}</text></g>
      })}
      <rect x={xs + lw} y={y0} width={LW} height={CH} fill="#fff" />
      {logo ? <image href={logo} x={xs + lw + 3 * k} y={y0 + 3 * k} width={LW - 6 * k} height={CH - 6 * k} preserveAspectRatio="xMidYMid meet" />
        : (() => {
          const n = cfg.org ? 14 : 18, lines: string[] = []
          for (const wd of (cfg.org || project.name).split(/\s+/)) { const l = lines[lines.length - 1]; if (l && (l + ' ' + wd).length <= n) lines[lines.length - 1] = l + ' ' + wd; else lines.push(wd) }
          const L = lines.slice(0, 3), fs = (cfg.org ? 6 : 4.2) * k
          return <text textAnchor="middle" fontSize={fs} fontWeight={700} fill="#0f172a">{L.map((l, i) => <tspan key={i} x={xs + lw + LW / 2} y={y0 + CH / 2 + (i - (L.length - 1) / 2) * fs * 1.25 + fs * 0.35}>{t(l, 20)}</tspan>)}</text>
        })()}
    </g>
  )
}

const Sheet = ({ W, H, children }: { W: number; H: number; children: React.ReactNode }) => (
  <div className="cpage" style={{ ['--pw' as string]: `${W}mm`, ['--ph' as string]: `${H}mm` }}>
    <svg viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg" data-w={W} data-h={H}><rect width={W} height={H} fill="#fff" />{children}</svg>
  </div>
)

/** Essais in situ réalisés dans un sondage (une pastille par type d'essai : pressiomètre, pénétromètre dynamique, SPT…) */
const TPAL = ['#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#a16207', '#be123c', '#475569']
const INSITU = DATA_KEYS.filter((k) => TEST[k]?.tab === 'insitu')
const testColor = (key: string) => TPAL[INSITU.indexOf(key) % TPAL.length]
const testsOf = (s: Sondage) => INSITU.filter((k) => (s.data[k]?.length ?? 0) > 0).map((k) => ({ key: k, label: TEST[k].label, col: testColor(k) }))
const bboxOf = (pts: Pt[]) => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y)
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
}

function ImplPage({ project, cfg, pts, geo, pc, bg, logo, k, W, H }: Common & { bg: PlanBg; logo: string; k: number; W: number; H: number }) {
  const M = 7 * k, CH = CART_H * k, mx = M, my = M, mw = W - 2 * M, mh = H - 2 * M - CH
  const b = bboxOf(pts)
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2
  const need = (span: number, size: number) => (Math.max(span, 30) * 1000) / (size * 0.78) // dénominateur minimal pour que l'emprise tienne
  const fit = Math.max(need(b.x1 - b.x0, mw), need(b.y1 - b.y0, mh))
  const den = cfg.scale > 0 ? cfg.scale : IMP_SCALES.find((s) => s >= fit) ?? Math.ceil(fit / 1000) * 1000
  const groups = groupsOf(project)
  const gcount = (g?: string) => pts.filter((p) => p.s.grp === g).length
  const legend = [...groups.map((g) => ({ g, n: gcount(g), col: groupColor(project, g) })), ...(pts.some((p) => !p.s.grp) ? [{ g: '', n: pts.filter((p) => !p.s.grp).length, col: groupColor(project, undefined) }] : [])]
  const anyAuto = pts.some((p) => p.auto)
  const tk = cfg.tests ? INSITU.map((k) => ({ t: { key: k, label: TEST[k].label, col: testColor(k) }, n: pts.filter((p) => testsOf(p.s).some((x) => x.key === k)).length })).filter((x) => x.n > 0) : []
  const ty = Object.values(pts.reduce<Record<string, { t: string; href: string; wide: boolean; n: number }>>((a, p) => { const ic = iconOf(p.s); if (ic) (a[ic.type] ??= { ...ic, t: ic.type, n: 0 }).n++; return a }, {}))
  const oT = ty.length ? 6 + 5.2 * ty.length : 0 // place prise par la rubrique « types de sondage »
  const nL = legend.length + (anyAuto ? 1 : 0), LH = (tk.length ? 17.3 + 5.2 * (nL + tk.length) + oT : 10.9 + 5.2 * nL + oT) * k // hauteur exacte du cadre de légende
  const LWd = Math.max(60, 12 + 2.3 * Math.max(...legend.map((l) => (l.g || 'Sondages').length + 6), ...tk.map((x) => x.t.label.length + 6), ...ty.map((x) => typeLabel(x.t).length + 8), anyAuto ? 32 : 0, 22)) * k
  const rows = pts.slice(0, 32)
  const colsT = [['Sondage', 0], ['X (m)', 24], ['Y (m)', 48], ['Z (m)', 74], ['Prof. (m)', 92]] as const
  return (
    <Sheet W={W} H={H}>
      <rect x={M / 2} y={M / 2} width={W - M} height={H - M} fill="none" stroke="#000" strokeWidth={0.3} />
      <MapArea x={mx} y={my} w={mw} h={mh} cx={cx} cy={cy} den={den} bg={bg} planImg={bg.img} project={project} pc={pc} grid={cfg.grid} k={k}>
        {({ X, Y, sc }) => (
          <g fontFamily={FONT}>
            {pts.map((p) => {
              const col = groupColor(project, p.s.grp), px = X(p.x), py = Y(p.y), r = 2.4 * k
              return (
                <g key={p.s.id} transform={`translate(${px},${py})`}>
                  {(() => { const ic = iconOf(p.s); return ic
                    ? <><circle r={r + 0.9 * k} fill="#fff" stroke={col} strokeWidth={0.7 * k} /><image href={ic.href} x={-r * (ic.wide ? 1.15 : 0.95)} y={-r * 0.95} width={r * (ic.wide ? 2.3 : 1.9)} height={r * 1.9} /></>
                    : <><circle r={r + 0.6 * k} fill="#fff" stroke="#000" strokeWidth={0.3} /><circle r={r} fill={col} stroke="#000" strokeWidth={0.25 * k} /><path d={`M${-r} 0H${r}M0 ${-r}V${r}`} stroke="#fff" strokeWidth={0.45 * k} /></> })()}
                  {p.auto && <circle r={r + 2 * k} fill="none" stroke="#000" strokeWidth={0.3 * k} strokeDasharray={`${0.8 * k} ${0.8 * k}`} />}
                  {cfg.names && <text x={r + 1.6 * k} y={-r} fontSize={3.8 * k} fontWeight={700} fill="#000" stroke="#fff" strokeWidth={1 * k} paintOrder="stroke">{p.s.name}</text>}
                  {cfg.tests && testsOf(p.s).map((t, i) => <rect key={t.key} x={r + 1.6 * k + i * 2.5 * k} y={-r + 1 * k} width={2 * k} height={2 * k} fill={t.col} stroke="#000" strokeWidth={0.2 * k} />)}
                </g>
              )
            })}
            <North x={mw - 13 * k} y={13 * k} k={k} />
            <ScaleBar x={mw - 3 * k} y={mh - 9 * k} sc={sc} k={k} right />
            {cfg.legend && (
              <g transform={`translate(${3 * k},${mh - LH - 3 * k})`}>
                <rect width={LWd} height={LH} fill="#fff" fillOpacity={0.94} stroke="#0f172a" strokeWidth={0.35} />
                <text x={3 * k} y={6 * k} fontSize={4 * k} fontWeight={700}>LÉGENDE</text>
                {legend.map((l, i) => <g key={l.g} transform={`translate(${6 * k},${(11.6 + i * 5.2) * k})`}><circle r={1.9 * k} fill="#fff" stroke={l.col} strokeWidth={0.7 * k} /><text x={5 * k} y={1.3 * k} fontSize={3.7 * k} fontWeight={700}>{l.g || 'Sondages'} ({l.n})</text></g>)}
                {anyAuto && <g transform={`translate(${6 * k},${(11.6 + legend.length * 5.2) * k})`}><circle r={1.9 * k} fill="none" stroke="#000" strokeWidth={0.3 * k} strokeDasharray={`${0.7 * k} ${0.7 * k}`} /><text x={5 * k} y={1.3 * k} fontSize={3.7 * k} fontWeight={700}>Position indicative (non relevée)</text></g>}
                {ty.length > 0 && <text x={3 * k} y={(11.6 + nL * 5.2 + 2.6) * k} fontSize={3.3 * k} fontWeight={700} fill="#475569">TYPES DE SONDAGE</text>}
                {ty.map((x, i) => <g key={x.t} transform={`translate(${6 * k},${(11.6 + nL * 5.2 + 6.4 + i * 5.2) * k})`}><image href={x.href} x={-2.5 * k * (x.wide ? 1.2 : 1)} y={-2.5 * k} width={5 * k * (x.wide ? 1.2 : 1)} height={5 * k} /><text x={5 * k} y={1.3 * k} fontSize={3.7 * k} fontWeight={700}>{typeLabel(x.t)} ({x.n})</text></g>)}
                {tk.length > 0 && <text x={3 * k} y={(11.6 + nL * 5.2 + oT + 2.6) * k} fontSize={3.3 * k} fontWeight={700} fill="#475569">ESSAIS IN SITU RÉALISÉS</text>}
                {tk.map((x, i) => <g key={x.t.key} transform={`translate(${6 * k},${(11.6 + nL * 5.2 + oT + 6.4 + i * 5.2) * k})`}><rect x={-1.8 * k} y={-1.8 * k} width={3.6 * k} height={3.6 * k} fill={x.t.col} stroke="#000" strokeWidth={0.25 * k} /><text x={5 * k} y={1.2 * k} fontSize={3.7 * k} fontWeight={700}>{x.t.label} ({x.n})</text></g>)}
                
              </g>
            )}
            {cfg.table && (
              <g transform={`translate(${3 * k},${3 * k})`}>
                <rect width={112 * k} height={(8 + rows.length * 4.2) * k} fill="#fff" fillOpacity={0.93} stroke="#000" strokeWidth={0.3} />
                {colsT.map(([h, dx]) => <text key={h} x={(2 + dx) * k} y={5 * k} fontSize={3.4 * k} fontWeight={700}>{h}</text>)}
                {rows.map((p, i) => [p.s.name, fmtNum(p.x, 2), fmtNum(p.y, 2), ok(p.s.zt) ? fmtNum(p.s.zt as number, 2) : '—', fmtNum(Math.max(0, ...p.s.strata.map((t) => t.base)), 1)].map((c, j) => <text key={i + '-' + j} x={(2 + colsT[j][1]) * k} y={(9 + i * 4.2) * k} fontSize={3.3 * k}>{c}</text>))}
                {pts.length > rows.length && <text x={2 * k} y={(9 + rows.length * 4.2) * k} fontSize={3.1 * k}>… {pts.length - rows.length} autre(s) sondage(s)</text>}
              </g>
            )}
          </g>
        )}
      </MapArea>
      <Cartouche W={W} H={H} M={M} k={k} cfg={cfg} project={project} title={cfg.title || 'PLAN D’IMPLANTATION'} scaleTxt={`1/${fr(den)}`} logo={logo} />
      {!geo && <text x={W / 2} y={my + 6 * k} textAnchor="middle" fontFamily={FONT} fontSize={3 * k} fill="#555">Repère local : pas de fond cartographique (renseignez un repère géoréférencé et les coordonnées des sondages).</text>}
    </Sheet>
  )
}

function SitPage({ project, cfg, pts, pc, logo, k, W, H }: Common & { logo: string; k: number; W: number; H: number }) {
  const M = 7 * k, CH = CART_H * k, G = 4 * k
  const b = bboxOf(pts), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2
  const aw = W - 2 * M, ah = H - 2 * M - CH
  const land = W > H
  const mw = land ? (aw - G) / 2 : aw, mh = land ? ah : (ah - G) / 2
  const bg: PlanBg = { ...PLAN_BG, base: 'ign-plan', over: [], img: false, op: 1 }
  const maps = [{ den: cfg.sitL, t: 'SITUATION LOCALE' }, { den: cfg.sitR, t: 'SITUATION GÉNÉRALE' }]
  return (
    <Sheet W={W} H={H}>
      <rect x={M / 2} y={M / 2} width={W - M} height={H - M} fill="none" stroke="#000" strokeWidth={0.3} />
      <text x={W / 2} y={M + 0.5} textAnchor="middle" fontFamily={FONT} fontSize={0.1} />
      {maps.map((m, i) => {
        const x = M + (land ? i * (mw + G) : 0), y = M + (land ? 0 : i * (mh + G))
        return (
          <MapArea key={i} x={x} y={y} w={mw} h={mh} cx={cx} cy={cy} den={m.den} bg={bg} planImg={false} project={project} pc={pc} grid={false} k={k}>
            {({ sc }) => (
              <g fontFamily={FONT}>
                <circle cx={mw / 2} cy={mh / 2} r={6 * k} fill="#f59e0b" fillOpacity={0.9} stroke="#fff" strokeWidth={1.2 * k} />
                <circle cx={mw / 2} cy={mh / 2} r={9 * k} fill="none" stroke="#f59e0b" strokeWidth={0.8 * k} />
                <circle cx={mw / 2} cy={mh / 2} r={1.6 * k} fill="#fff" />
                <rect x={3 * k} y={3 * k} width={78 * k} height={9 * k} fill="#fff" fillOpacity={0.92} stroke="#000" strokeWidth={0.3} />
                <text x={5 * k} y={9.2 * k} fontSize={3.8 * k} fontWeight={700}>{m.t} · 1/{fr(m.den)}</text>
                <North x={mw - 13 * k} y={13 * k} k={k} />
                <ScaleBar x={8 * k} y={mh - 9 * k} sc={sc} k={k} />
              </g>
            )}
          </MapArea>
        )
      })}
      <Cartouche W={W} H={H} M={M} k={k} cfg={cfg} project={project} title="PLAN DE SITUATION" scaleTxt={`1/${fr(cfg.sitL)} · 1/${fr(cfg.sitR)}`} logo={logo} />
    </Sheet>
  )
}

function Pages({ project, cfg, list, pos, bg, logo }: { project: Project; cfg: PPCfg; list: Sondage[]; pos: (s: Sondage) => { x: number; y: number; auto: boolean }; bg: PlanBg; logo: string }) {
  const pc = planCrs(project.crs)
  const all: Pt[] = list.map((s) => ({ s, ...pos(s) }))
  const geoRef = pc !== 'local' && all.some((p) => !p.auto)
  const pts = geoRef ? all.filter((p) => !p.auto) : all // le cadrage ne tient compte que des sondages positionnés
  const draw = geoRef ? all : all
  const { W, H } = dims(cfg.fmt, cfg.ori)
  const k = Math.min(W, H) / 297
  if (!pts.length) return null
  const c = { project, cfg, pts: draw, geo: geoRef, pc }
  return (
    <div className="cpages">
      {cfg.sit && geoRef && <SitPage {...c} pts={pts} logo={logo} k={k} W={W} H={H} />}
      {cfg.imp && <ImplPage {...c} bg={bg} logo={logo} k={k} W={W} H={H} />}
    </div>
  )
}

export function PlanPrintDialog({ open, onOpenChange, project, list, pos }: { open: boolean; onOpenChange: (o: boolean) => void; project: Project; list: Sondage[]; pos: (s: Sondage) => { x: number; y: number; auto: boolean } }) {
  const ui = useUI()
  const cfg: PPCfg = { ...PP_INIT, ...ui.planPrint }
  const set = (p: Partial<PPCfg>) => ui.set({ planPrint: { ...ui.planPrint, ...p } })
  const bg = { ...PLAN_BG, ...ui.planBg }
  const logo = ui.printLogo
  const [printing, setPrinting] = React.useState(false)
  const { W, H } = dims(cfg.fmt, cfg.ori)
  const geoRef = planCrs(project.crs) !== 'local' && list.some((s) => !pos(s).auto)
  const go = () => { setPrinting(true); onOpenChange(false); setTimeout(() => { window.print(); setPrinting(false) }, 500) }
  const txt = (k: keyof PPCfg, label: string, ph?: string) => (
    <label className="grid gap-1 text-xs text-muted-foreground">{label}<Input className="h-8" value={(cfg[k] as string) ?? ''} placeholder={ph} onChange={(e) => set({ [k]: e.target.value } as Partial<PPCfg>)} /></label>
  )
  const sw = (k: 'sit' | 'imp' | 'grid' | 'legend' | 'table' | 'names' | 'tests', label: string) => <label className="flex items-center justify-between gap-2 text-sm">{label}<Switch checked={cfg[k]} onCheckedChange={(v) => set({ [k]: v } as Partial<PPCfg>)} /></label>
  const sel = (label: string, value: string, opts: [string, string][], on: (v: string) => void) => (
    <label className="grid gap-1 text-xs text-muted-foreground">{label}<Select value={value} onValueChange={on}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent>{opts.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></label>
  )
  const fmtScale = (n: number) => `1/${fr(n)}`
  return (
    <>
      <style>{`@media print { @page { size: ${cfg.fmt} ${cfg.ori === 'l' ? 'landscape' : 'portrait'}; margin: 0 } }`}</style>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="h-[92vh] w-[96vw] max-w-[1280px] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden p-4">
          <DialogHeader><DialogTitle>Imprimer le plan de situation et d’implantation</DialogTitle><DialogDescription>Feuille {cfg.fmt} ({W} × {H} mm) avec cartouche, légende, échelle graphique et nord. Le fond de carte affiché sur le plan est repris ; patientez que les tuiles soient chargées avant d’imprimer.</DialogDescription></DialogHeader>
          <div className="grid min-h-0 gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
            <div className="min-h-0 space-y-3 overflow-y-auto pr-1 scroll-thin">
              <Button className="w-full" onClick={go}><Printer /> Imprimer / PDF</Button>
              <div className="space-y-2 rounded-lg border p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Feuille et pages</div>
                <div className="grid grid-cols-2 gap-2">
                  {sel('Format', cfg.fmt, [['A3', 'A3'], ['A4', 'A4']], (v) => set({ fmt: v as PPCfg['fmt'] }))}
                  {sel('Orientation', cfg.ori, [['l', 'Paysage'], ['p', 'Portrait']], (v) => set({ ori: v as PPCfg['ori'] }))}
                </div>
                {sw('sit', 'Plan de situation (cartes locale et générale)')}
                {!geoRef && cfg.sit && <p className="text-[11px] text-amber-600">Le plan de situation demande un repère géoréférencé et des coordonnées de sondages.</p>}
                {sw('imp', 'Plan d’implantation')}
                {cfg.sit && <div className="grid grid-cols-2 gap-2">
                  {sel('Échelle carte locale', String(cfg.sitL), [10000, 25000, 50000].map((n) => [String(n), fmtScale(n)]), (v) => set({ sitL: +v }))}
                  {sel('Échelle carte générale', String(cfg.sitR), [100000, 250000, 500000, 1000000].map((n) => [String(n), fmtScale(n)]), (v) => set({ sitR: +v }))}
                </div>}
                {cfg.imp && sel('Échelle d’implantation', String(cfg.scale), [['0', 'Automatique (ajustée aux sondages)'], ...IMP_SCALES.map((n) => [String(n), fmtScale(n)] as [string, string])], (v) => set({ scale: +v }))}
              </div>
              {cfg.imp && <div className="space-y-2 rounded-lg border p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Plan d’implantation</div>
                {sw('names', 'Noms des sondages')}{sw('tests', 'Essais in situ (repères et légende)')}{sw('legend', 'Légende')}{sw('grid', 'Quadrillage et coordonnées')}{sw('table', 'Tableau des coordonnées')}
              </div>}
              <div className="space-y-2 rounded-lg border p-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cartouche</div>
                {txt('title', 'Libellé du plan d’implantation')}
                <div className="grid grid-cols-2 gap-2">{txt('ind', 'Indice')}{txt('date', 'Date', today())}</div>
                <div className="grid grid-cols-3 gap-2">{txt('dessin', 'Dessin')}{txt('chef', 'Chargé d’affaire')}{txt('appr', 'Approuvé')}</div>
                {txt('chantier', 'Chantier', project.name)}{txt('adresse', 'Adresse', project.adresse || project.adresseGeo?.label)}{txt('dossier', 'N° de dossier', project.dossier)}
                {!logo && txt('org', 'Société (texte si pas de logo)')}
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-accent"><ImagePlus className="h-3.5 w-3.5" />{logo ? 'Changer le logo' : 'Ajouter un logo'}
                    <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => ui.set({ printLogo: String(r.result) }); r.readAsDataURL(f); e.target.value = '' }} /></label>
                  {logo && <Button size="xs" variant="ghost" onClick={() => ui.set({ printLogo: '' })}><Trash2 /> Retirer</Button>}
                </div>
              </div>
            </div>
            <div className="min-h-0 overflow-y-auto rounded-lg bg-muted/40 p-3 scroll-thin">
              {open && <Pages project={project} cfg={cfg} list={list} pos={pos} bg={bg} logo={logo} />}
              {open && !geoRef && !cfg.imp && <p className="p-6 text-center text-sm text-muted-foreground">Rien à imprimer avec ces réglages.</p>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {printing && createPortal(<div id="print-area" className="pp-root"><Pages project={project} cfg={cfg} list={list} pos={pos} bg={bg} logo={logo} /></div>, document.body)}
    </>
  )
}
