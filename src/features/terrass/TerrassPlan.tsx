import * as React from 'react'
import { Download, LocateFixed, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { groupColor } from '@/core/calc'
import { toPlanXY, planCrs } from '@/lib/geo'
import { exportSvg } from '@/features/iso/shared'
import { isoSegs } from '@/features/iso/field'
import { PlanImage, type Frame } from '@/features/plan/Basemap'
import { cn, fmtNum } from '@/lib/utils'
import type { Project } from '@/core/types'
import { bordDe, decoupe, type Modele } from './modele'
import { PhaseBar, usePhase, usePhasage } from './phasage'
import { hToit, libelleElev } from '@/core/elevation'

const f2 = (v: number) => fmtNum(v, 2)
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))))
const DEB0 = hex('#fed7aa'), DEB1 = hex('#c2410c'), REM0 = hex('#bbf7d0'), REM1 = hex('#15803d'), PUR = hex('#a8a29e'), TN0 = hex('#f5f5f4'), TN1 = hex('#a8a29e'), VIDE = hex('#fafaf9')
/** pas « rond » des courbes de niveau pour un dénivelé donné */
const pasCourbes = (dz: number) => [0.1, 0.2, 0.25, 0.5, 1, 2, 5].find((p) => dz / p <= 14) ?? 10

/** Vue de dessus des terrassements : carte des épaisseurs déblayées / remblayées, emprises, talus, purges, fouilles et fondations selon la phase */
export function TerrassPlan({ project, m, hSem }: { project: Project; m: Modele; hSem: number }) {
  const phase = usePhase(), { vides, vs } = usePhasage(), ph = phase === 0 ? 8 : phase
  const ref = React.useRef<SVGSVGElement>(null), boite = React.useRef<HTMLDivElement>(null)
  const [W, setW] = React.useState(900)
  const [fond, setFond] = React.useState(true)
  const [courbes, setCourbes] = React.useState(true)
  const [view, setView] = React.useState({ k: 1, x: 0, y: 0 })
  const [hover, setHover] = React.useState<{ px: number; py: number; n: number } | null>(null)
  const drag = React.useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  React.useLayoutEffect(() => { const el = boite.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(Math.max(360, Math.floor(e.contentRect.width)))); ro.observe(el); return () => ro.disconnect() }, [])
  const H = Math.max(420, Math.min(640, Math.round(W * 0.62)))
  const { x0, y0, step, nx, ny } = m, gw = nx * step, gh = ny * step
  const sc0 = Math.min((W - 40) / gw, (H - 40) / gh), ox = (W - gw * sc0) / 2, oy = (H - gh * sc0) / 2
  const sc = sc0 * view.k
  const X = (x: number) => (ox + (x - x0) * sc0) * view.k + view.x
  const Y = (y: number) => (oy + (gh - (y - y0)) * sc0) * view.k + view.y
  const inv = (px: number, py: number) => ({ x: x0 + ((px - view.x) / view.k - ox) / sc0, y: y0 + gh - ((py - view.y) / view.k - oy) / sc0 })

  // image des cellules (un pixel par nœud) selon la phase
  const img = React.useMemo(() => {
    const w = nx + 1, h = ny + 1, cv = document.createElement('canvas'); cv.width = w; cv.height = h
    const ctx = cv.getContext('2d')!, id = ctx.createImageData(w, h)
    let mc = 0.01, mr = 0.01, mp = 0.01, t0 = Infinity, t1 = -Infinity
    for (let n = 0; n < m.tn.length; n++) { const d = m.tn[n] - m.des[n]; if (d > mc) mc = d; if (-d > mr) mr = -d; if (m.purge[n] > mp) mp = m.purge[n]; t0 = Math.min(t0, m.tn[n]); t1 = Math.max(t1, m.tn[n]) }
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const n = j * w + i, d = m.tn[n] - m.des[n], o = ((ny - j) * w + i) * 4 // ligne retournée : le nord en haut
      let c: number[] | null = null, a = 150
      if (ph >= 7 && m.plein[n]) continue // dallage : tracé vectoriel exact plus bas
      else if (ph >= 3 && m.purge[n] > 0.02 && m.plein[n]) c = mix(hex('#e7e5e4'), PUR, m.purge[n] / mp)
      else if (ph >= 4 && d < -0.02) c = mix(REM0, REM1, -d / mr)
      else if (ph >= 2 && d > 0.02) { c = vides ? mix(DEB0, DEB1, d / mc) : VIDE; a = vides ? 150 : 235 }
      else if (ph === 1) { c = mix(TN0, TN1, (m.tn[n] - t0) / ((t1 - t0) || 1)); a = 70 }
      if (!c) continue
      id.data[o] = c[0]; id.data[o + 1] = c[1]; id.data[o + 2] = c[2]; id.data[o + 3] = a
    }
    ctx.putImageData(id, 0, 0)
    return { url: cv.toDataURL('image/png'), mc, mr, mp, t0, t1 }
  }, [m, ph, vides])

  // courbes : terrain naturel (phase 1), sinon épaisseurs de déblai / remblai
  const iso = React.useMemo(() => {
    if (!courbes) return []
    const w = nx + 1, h = ny + 1
    if (ph === 1) {
      const p = pasCourbes(img.t1 - img.t0), out: { l: number; segs: number[][]; c: string }[] = []
      for (let L = Math.ceil(img.t0 / p) * p; L <= img.t1; L += p) out.push({ l: +L.toFixed(2), segs: isoSegs(m.tn, w, h, L), c: '#78716c' })
      return out
    }
    const v = new Float32Array(m.tn.length); for (let n = 0; n < v.length; n++) v[n] = m.tn[n] - m.des[n]
    const p = pasCourbes(Math.max(img.mc, img.mr)), out: { l: number; segs: number[][]; c: string }[] = []
    for (let L = p; L <= img.mc; L += p) out.push({ l: L, segs: isoSegs(v, w, h, L), c: '#9a3412' })
    if (ph >= 4) for (let L = p; L <= img.mr; L += p) out.push({ l: -L, segs: isoSegs(v, w, h, -L), c: '#166534' })
    return out
  }, [m, ph, courbes, img])
  // limite extérieure des terrassements (pied ou crête des talus)
  const limite = React.useMemo(() => { const v = new Float32Array(m.tn.length); for (let n = 0; n < v.length; n++) v[n] = Math.abs(m.tn[n] - m.des[n]); return isoSegs(v, nx + 1, ny + 1, 0.03) }, [m])
  // dallage (phase 7) : surface exacte du fond de forme plein de chaque emprise, en coordonnées du plan
  const dalles = React.useMemo(() => (ph >= 7 ? m.emps.map((e, k) => (e.zFini === null ? null : decoupe(m, bordDe(m, k)))) : []), [m, ph])
  const seg = (s: number[]) => `M${X(x0 + (s[0] - 0.5) * step).toFixed(1)} ${Y(y0 + (s[1] - 0.5) * step).toFixed(1)}L${X(x0 + (s[2] - 0.5) * step).toFixed(1)} ${Y(y0 + (s[3] - 0.5) * step).toFixed(1)}`

  const frame: Frame = { crs: planCrs(project.crs), W, H, X, Y, inv, sc, cssScale: 1 }
  const toSvg = (e: React.PointerEvent | React.WheelEvent) => { const r = ref.current!.getBoundingClientRect(); return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H } }
  const zoomAt = (f: number, px = W / 2, py = H / 2) => setView((v) => { const k = Math.max(0.5, Math.min(20, v.k * f)); return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k } })
  const nodeAt = (px: number, py: number) => { const g = inv(px, py), i = Math.round((g.x - x0) / step), j = Math.round((g.y - y0) / step); return i < 0 || j < 0 || i > nx || j > ny ? -1 : j * (nx + 1) + i }
  const hv = hover && hover.n >= 0 ? hover.n : -1
  const gridStep = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => s * sc >= 70) ?? 200
  const empNom = (k: number) => m.emps[k]

  return (
    <Card className="overflow-hidden" data-tdessus>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 text-xs">
        <h2 className="mr-auto text-sm font-semibold">Vue de dessus des terrassements</h2>
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={courbes} onCheckedChange={setCourbes} />Courbes</label>
        {project.planImg && <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={fond} onCheckedChange={setFond} />Plan de masse</label>}
        <Button variant="outline" size="icon-sm" aria-label="Zoom avant" onClick={() => zoomAt(1.3)}><ZoomIn /></Button>
        <Button variant="outline" size="icon-sm" aria-label="Zoom arrière" onClick={() => zoomAt(1 / 1.3)}><ZoomOut /></Button>
        <Button variant="outline" size="icon-sm" aria-label="Recadrer" onClick={() => setView({ k: 1, x: 0, y: 0 })}><LocateFixed /></Button>
        <Button variant="outline" size="sm" className="h-8" onClick={() => { const c = ref.current?.closest('[data-tdessus]'); exportSvg(ref.current, 'terrassements-dessus', 'png', project, { titre: `Vue de dessus des terrassements · ${project.name}`, legendes: [c?.querySelector('[data-tlegende]') ?? null], note: [...(c?.querySelectorAll('[data-tnote] > span') ?? [])].map((e) => e.textContent?.trim()).filter(Boolean).join(' · ') }) }}><Download /> PNG</Button>
      </div>
      <PhaseBar />
      <div ref={boite} className="relative bg-card">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Vue de dessus des terrassements" className="block touch-none select-none" style={{ cursor: drag.current ? 'grabbing' : 'crosshair' }}
          onWheel={(e) => { const { px, py } = toSvg(e); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, px, py) }}
          onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); const { px, py } = toSvg(e); drag.current = { sx: px, sy: py, ox: view.x, oy: view.y } }}
          onPointerMove={(e) => { const { px, py } = toSvg(e); const d = drag.current; if (d) setView((v) => ({ ...v, x: d.ox + px - d.sx, y: d.oy + py - d.sy })); setHover({ px, py, n: nodeAt(px, py) }) }}
          onPointerUp={() => { drag.current = null }} onPointerLeave={() => setHover(null)}>
          {fond && project.planImg && <PlanImage img={project.planImg} op={0.75} toPlan={(x, y) => toPlanXY(project.crs, x, y)} f={frame} />}
          <image href={img.url} x={X(x0 - step / 2)} y={Y(y0 + gh + step / 2)} width={(gw + step) * sc} height={(gh + step) * sc} preserveAspectRatio="none" style={{ imageRendering: 'auto' }} />
          {dalles.map((d, k) => d && <g key={'dal' + k}>
            <path d={d.polys.map((P) => 'M' + P.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('L') + 'Z').join('')} fill="#e2e8f0" opacity={0.92} />
            <path d={d.bords.map(([a, b]) => `M${X(a[0]).toFixed(1)} ${Y(a[1]).toFixed(1)}L${X(b[0]).toFixed(1)} ${Y(b[1]).toFixed(1)}`).join('')} fill="none" stroke="#475569" strokeWidth={1.2} />
          </g>)}
          {iso.map((q) => <g key={q.l}><path d={q.segs.map(seg).join('')} fill="none" stroke={q.c} strokeWidth={0.8} strokeOpacity={0.7} />
            {q.segs.length > 0 && (() => { const s = q.segs[Math.floor(q.segs.length / 2)]; return <text x={X(x0 + (s[0] - 0.5) * step)} y={Y(y0 + (s[1] - 0.5) * step)} fontSize={9} fill={q.c} stroke="#fff" strokeWidth={2.5} paintOrder="stroke">{ph === 1 ? f2(q.l) : `${f2(Math.abs(q.l))} m`}</text> })()}</g>)}
          {ph >= 2 && <path d={limite.map(seg).join('')} fill="none" stroke="#44403c" strokeWidth={1.2} strokeDasharray="4 3" />}
          {m.emps.map((e, k) => { const c = groupColor(project, e.grp), top = Math.min(...e.pts.map((q) => Y(q[1]))), cx = e.pts.reduce((s, q) => s + X(q[0]), 0) / e.pts.length
            return <g key={k}>
              <polygon points={e.pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')} fill={ph >= 8 && e.elev ? '#94a3b8' : 'none'} fillOpacity={0.28} stroke={c} strokeWidth={ph >= 7 ? 2.4 : 1.8} strokeDasharray={e.trace ? undefined : '6 4'} />
              {ph >= 8 && e.elev && <text x={cx} y={top + 25} textAnchor="middle" fontSize={9.5} fontWeight={600} fill="#334155" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">{`${libelleElev(e.elev)} · ${e.elev.toit === 'pans' ? 'faîtage' : 'acrotère'} ${f2(e.elev.zHaut + hToit(e.elev))} NGF`}</text>}
              <text x={cx} y={top - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill={c} stroke="#fff" strokeWidth={3} paintOrder="stroke">{`${e.grp || 'Sans ouvrage'}${e.trace ? '' : ' (enveloppe)'}`}</text>
              <text x={cx} y={top + 12} textAnchor="middle" fontSize={9.5} fill="#334155" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">{ph >= 7 && e.zFini !== null ? `${e.nom} ${f2(e.zFini)}` : ph >= 2 ? `fond de forme ${f2(e.zFF)}` : e.zFini !== null ? `niveau fini projeté ${f2(e.zFini)}` : ''}</text>
            </g> })}
          {ph >= 5 && m.plots.map((p, i) => { const s = p.b * sc, x = X(p.x) - s / 2, y = Y(p.y) - s / 2, h = p.zFF - p.z
            return <rect key={'f' + i} x={x} y={y} width={s} height={s} fill={ph >= 6 ? (h > hSem ? '#94a3b8' : '#cbd5e1') : '#fff'} stroke={ph >= 6 ? '#334155' : '#ea580c'} strokeWidth={1.2} strokeDasharray={ph >= 6 ? undefined : '3 2'}>
              <title>{`${p.nom} : ${ph >= 6 ? 'fondation' : 'fouille'} de ${f2(h)} m sous le fond de forme, assise ${f2(p.z)}${h > hSem ? ` (semelle ${f2(hSem)} m + gros béton ${f2(h - hSem)} m)` : ''}`}</title></rect> })}
          {m.sond.map((s, i) => <g key={'s' + i} transform={`translate(${X(s.x)},${Y(s.y)})`}><circle r={3.5} fill="#1e293b" stroke="#fff" strokeWidth={1.5} /><text y={-7} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#0f172a" stroke="#fff" strokeWidth={3} paintOrder="stroke">{s.nom}</text></g>)}
          <g transform={`translate(${W - 34},${H - 44})`}><circle r={16} fill="#fff" stroke="#cbd5e1" /><path d="M0 -12 L4.5 4 L0 0 L-4.5 4 Z" fill="#0f172a" /><text y={13} textAnchor="middle" fontSize={8.5} fontWeight={700}>N</text></g>
          <g transform={`translate(16,${H - 18})`}><line x2={gridStep * sc} stroke="#0f172a" strokeWidth={2} /><text y={-5} fontSize={10}>{gridStep} m</text></g>
        </svg>
        {hv >= 0 && hover && (() => { const t = m.tn[hv], d = m.des[hv], k = m.emp[hv]
          return <div className="pointer-events-none absolute z-10 rounded-md border bg-card/95 px-2.5 py-1.5 text-[11px] shadow" style={{ left: Math.min(hover.px + 14, W - 200), top: Math.max(4, hover.py - 70) }}>
            {k >= 0 && <div className="font-semibold">{empNom(k).grp || 'Sans ouvrage'}</div>}
            <div>TN <b className="num">{f2(t)}</b>{Math.abs(t - d) > 0.02 && <> · {m.plein[hv] ? 'fond de forme' : 'talus'} <b className="num">{f2(d)}</b></>}</div>
            {Math.abs(t - d) > 0.02 && <div className={cn('font-semibold', t > d ? 'text-[#c2410c]' : 'text-[#15803d]')}>{t > d ? 'Déblai' : 'Remblai'} {f2(Math.abs(t - d))} m</div>}
            {m.purge[hv] > 0.02 && <div className="text-[#78716c]">Purge {f2(m.purge[hv])} m</div>}
          </div> })()}
      </div>
      <div data-tlegende className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 text-xs">
          {ph >= 2 && <Leg c={['#fed7aa', '#c2410c']} t={`Déblai 0 → ${f2(img.mc)} m`} />}
          {ph >= 3 && img.mp > 0.02 && <Leg c={['#e7e5e4', '#a8a29e']} t={`Purge 0 → ${f2(img.mp)} m`} />}
          {ph >= 4 && img.mr > 0.02 && <Leg c={['#bbf7d0', '#15803d']} t={`Remblai 0 → ${f2(img.mr)} m`} />}
          {ph >= 7 && <Leg c={['#e2e8f0', '#e2e8f0']} t={vs ? 'Plancher sur vide sanitaire' : 'Dallage'} />}
          {ph >= 8 && m.emps.some((e) => e.elev) && <Leg c={['#cbd5e1', '#cbd5e1']} t="Bâtiment (élévation)" />}
          <span className="inline-flex items-center gap-1.5"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke="#44403c" strokeDasharray="4 3" /></svg>Limite des terrassements</span>
      </div>
      <div data-tnote className="flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground">
        <span>Volumes du modèle (talus compris) : déblai <b className="num text-foreground">{fmtNum(m.vol.deb, 0)} m³</b> · remblai <b className="num text-foreground">{fmtNum(m.vol.rem, 0)} m³</b>{m.vol.purge > 0.5 && <> · purges <b className="num text-foreground">{fmtNum(m.vol.purge, 0)} m³</b></>}</span>
        <span className="ml-auto">Terrain naturel et purges interpolés entre sondages ; tout reste dans les emprises tracées sur le plan d’implantation (tirets : enveloppe des sondages élargie de 2 m), talus compris, crête sur le contour ; talus {fmtNum(m.pen, 2)} H / 1 V. Ordres de grandeur, à confirmer avec un levé topographique.</span>
      </div>
    </Card>
  )
}

function Leg({ c, t }: { c: [string, string]; t: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-7 rounded-sm border" style={{ background: `linear-gradient(90deg, ${c[0]}, ${c[1]})` }} />{t}</span>
}
