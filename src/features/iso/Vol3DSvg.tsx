import * as React from 'react'
import { depthMax } from '@/core/calc'
import { ok } from '@/core/geocore'
import { pv } from '@/core/catalog'
import type { Project, Sondage } from '@/core/types'
import type { IsoCfg } from '@/store/ui'
import { posOf } from '@/features/pages/Plan'
import { fmtNum } from '@/lib/utils'
import { rampCss, type ParamOpt } from './field'

/**
 * Vue 3D « volume des couches » reprise de l'application d'origine (SiteView.render3d) :
 * SVG natif, projection perspective maison, épaisseurs des couches interpolées entre sondages (IDW),
 * champ volumique du paramètre selon la position relative dans la couche, tubes de verre, nappe.
 */
const niceStep = (v: number) => { const e = Math.pow(10, Math.floor(Math.log10(v || 1))), m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e }
type Q = { x: number; y: number; d: number }
const pt = (q: Q) => q.x.toFixed(1) + ',' + q.y.toFixed(1)

export interface Vol3DApi { view: (k: 'iso' | 'front' | 'side' | 'top') => void; svg: () => SVGSVGElement | null }

export function Vol3DSvg({ project, list, opt, cfg, api }: { project: Project; list: Sondage[]; opt?: ParamOpt; cfg: IsoCfg; api?: React.MutableRefObject<Vol3DApi | null> }) {
  const box = React.useRef<HTMLDivElement>(null)
  const svgRef = React.useRef<SVGSVGElement>(null)
  const [size, setSize] = React.useState({ W: 900, H: 600 })
  const [cam, setCam] = React.useState({ az: -35, el: 28, zoom: 1, px: 0, py: 0 })
  const drag = React.useRef<{ x: number; y: number; c: typeof cam; pan: boolean } | null>(null)
  const raf = React.useRef(0)
  const [moving, setMoving] = React.useState(false)
  React.useEffect(() => {
    const el = box.current!; const on = () => setSize({ W: Math.max(320, el.clientWidth), H: Math.max(380, el.clientHeight) })
    on(); const ro = new ResizeObserver(on); ro.observe(el); return () => ro.disconnect()
  }, [])
  React.useEffect(() => {
    const el = box.current!; const h = (e: WheelEvent) => { e.preventDefault(); const f = Math.exp(-e.deltaY * 0.0012); setCam((c) => ({ ...c, zoom: Math.max(0.2, Math.min(8, c.zoom * f)) })) }
    el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h)
  }, [])
  React.useEffect(() => {
    if (!api) return
    api.current = {
      view: (k) => setCam((c) => ({ ...c, px: 0, py: 0, ...({ iso: { az: -35, el: 28 }, front: { az: 0, el: 4 }, side: { az: -90, el: 4 }, top: { az: 0, el: 89 } } as const)[k] })),
      svg: () => svgRef.current,
    }
  })

  // ---------- données indépendantes de la caméra (mises en cache) ----------
  const model = React.useMemo(() => {
    const ngf = cfg.ngf
    const lv = list.filter((s) => ok(s.zt)).map((s) => s.zt as number), zr = lv.length ? Math.max(...lv) : 0
    const P = list.map((sd) => { const q = posOf(project, sd); return { sd, x: q.x, y: q.y, h: ngf ? (ok(sd.zt) ? (sd.zt as number) : zr) : 0 } })
    if (!P.length) return null
    const dm = P.map((p) => Math.max(1, depthMax(p.sd)))
    const x0 = Math.min(...P.map((p) => p.x)), x1 = Math.max(...P.map((p) => p.x)), y0 = Math.min(...P.map((p) => p.y)), y1 = Math.max(...P.map((p) => p.y))
    const top = Math.max(...P.map((p) => p.h)), bot = Math.min(...P.map((p, k) => p.h - dm[k]))
    const dx = x1 - x0, dy = y1 - y0, ext = Math.max(dx, dy, 10)
    // ordre des couches : toit moyen
    const ids = project.layers.map((l) => l.id), tp: Record<string, number | null> = {}
    ids.forEach((id) => { const v: number[] = []; P.forEach((p) => { const a = p.sd.strata.filter((q) => q.layerId === id); if (a.length) v.push(Math.min(...a.map((q) => q.top))) }); tp[id] = v.length ? v.reduce((t, x) => t + x, 0) / v.length : null })
    const order = ids.filter((id) => tp[id] != null).sort((a, b) => (tp[a] as number) - (tp[b] as number))
    const th = P.map((p) => { const m: Record<string, number> = {}; p.sd.strata.forEach((a) => { m[a.layerId] = (m[a.layerId] || 0) + (a.base - a.top) }); return m })
    const ng = 22, mg = (dx + dy) * 0.04 + ext * 0.03, ax0 = x0 - mg, ax1 = x1 + mg, ay0 = y0 - mg, ay1 = y1 + mg, eps = ext * ext * 1e-4
    const col = (gx: number, gy: number) => {
      let sw = 0, sh = 0; const sl: Record<string, number> = {}; order.forEach((id) => (sl[id] = 0))
      P.forEach((p, k) => { const w = 1 / ((p.x - gx) ** 2 + (p.y - gy) ** 2 + eps); sw += w; sh += w * p.h; order.forEach((id) => { sl[id] += w * (th[k][id] || 0) }) })
      const h = sh / sw, L: { id: string; e0: number; e1: number }[] = []; let e = h
      order.forEach((id) => { const t = sl[id] / sw; if (t > 0.02) { const e0 = Math.max(e, bot), e1 = Math.max(e - t, bot); if (e0 > e1 + 1e-6) L.push({ id, e0, e1 }); e -= t } })
      if (L.length) L[L.length - 1].e1 = bot
      return { h, L }
    }
    const N: ReturnType<typeof col>[][] = []
    for (let j = 0; j <= ng; j++) { N[j] = []; for (let i = 0; i <= ng; i++) N[j][i] = col(ax0 + ((ax1 - ax0) * i) / ng, ay0 + ((ay1 - ay0) * j) / ng) }
    return { P, dm, x0, x1, y0, y1, top, bot, dx, dy, ext, order, N, ng, ax0, ax1, ay0, ay1, eps }
  }, [project.sondages, project.layers, list, cfg.ngf]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- champ volumique : valeur à (x, y, position relative dans la couche) ----------
  const field = React.useMemo(() => {
    if (!model || !opt || cfg.vcol !== 'param') return null
    const { P, eps } = model, lg = !!opt.param.log
    const valOf = (sd: Sondage) => (sd.data[opt.test] ?? []).map((r) => ({ z: r.z, v: pv(opt.test, opt.param, r, { proj: project, sd }) })).filter((r) => ok(r.z) && ok(r.v) && (!lg || (r.v as number) > 0)) as { z: number; v: number }[]
    const all = P.flatMap((p) => valOf(p.sd).map((r) => r.v))
    if (!all.length) return null
    const lo = Math.min(...all), hi = Math.max(...all), den = (lg ? Math.log(hi) - Math.log(lo) : hi - lo) || 1, nl = Math.max(3, cfg.nlev)
    const tN = (v: number) => Math.max(0, Math.min(1, (lg ? Math.log(v) - Math.log(lo) : v - lo) / den))
    const fT = (v: number) => rampCss(cfg.fmode === 'bands' ? (Math.min(Math.floor(tN(v) * nl), nl - 1) + 0.5) / nl : Math.round(tN(v) * 40) / 40)
    const tol = cfg.fdist
    const prof = (rows: { z: number; v: number }[]) => {
      const a = [...rows].sort((x, y) => x.z - y.z), n = a.length
      if (!n) return () => null
      const f = (v: number) => (lg ? Math.log(v) : v), g = (v: number) => (lg ? Math.exp(v) : v)
      return (d: number): number | null => {
        if (d < a[0].z - tol || d > a[n - 1].z + tol) return null
        if (d <= a[0].z) return a[0].v
        if (d >= a[n - 1].z) return a[n - 1].v
        let l = 0, h = n - 1; while (h - l > 1) { const m = (l + h) >> 1; if (a[m].z < d) l = m; else h = m }
        const gap = a[l + 1].z - a[l].z; if (gap > 4 && d - a[l].z > tol && a[l + 1].z - d > tol) return null
        const u = (d - a[l].z) / (gap || 1); return g(f(a[l].v) * (1 - u) + f(a[l + 1].v) * u)
      }
    }
    const rows = P.map((p) => valOf(p.sd))
    const lfc = new Map<string, { d0: number; d1: number; f: (d: number) => number | null; mean: number | null } | null>()
    const lf = (k: number, id: string) => {
      const key = k + '|' + id
      if (!lfc.has(key)) {
        const sa = P[k].sd.strata.filter((q) => q.layerId === id && q.base > q.top)
        if (!sa.length) lfc.set(key, null)
        else { const d0 = Math.min(...sa.map((q) => q.top)), d1 = Math.max(...sa.map((q) => q.base)), r = rows[k].filter((q) => q.z >= d0 - 1e-9 && q.z <= d1 + 1e-9); lfc.set(key, { d0, d1, f: prof(r), mean: r.length ? r.reduce((t, q) => t + q.v, 0) / r.length : null }) }
      }
      return lfc.get(key)!
    }
    const lmean = new Map<string, number | null>()
    const meanOf = (id: string) => { if (!lmean.has(id)) { const v: number[] = []; P.forEach((_, k) => { const l = lf(k, id); if (l) rows[k].forEach((q) => { if (q.z >= l.d0 - 1e-9 && q.z <= l.d1 + 1e-9) v.push(q.v) }) }); lmean.set(id, v.length ? v.reduce((t, x) => t + x, 0) / v.length : null) } return lmean.get(id)! }
    const cache = new Map<string, { v: number; sd: string } | null>()
    const at = (gx: number, gy: number, id: string, ph: number) => {
      const mk = id + '|' + gx.toFixed(2) + '|' + gy.toFixed(2) + '|' + ph.toFixed(3)
      if (cache.has(mk)) return cache.get(mk)!
      const cand: { k: number; l: NonNullable<ReturnType<typeof lf>>; d2: number }[] = []
      P.forEach((p, k) => { const l = lf(k, id); if (l) cand.push({ k, l, d2: (p.x - gx) ** 2 + (p.y - gy) ** 2 + eps }) })
      let r: { v: number; sd: string } | null = null
      if (cand.length) {
        cand.sort((a, b) => a.d2 - b.d2)
        if (cfg.fmode === 'layer') { const m = meanOf(id); r = m == null ? null : { v: m, sd: P[cand[0].k].sd.name } }
        else {
          const want = cfg.fint === 'idw' ? 4 : 3, use: { d2: number; v: number }[] = []
          for (let q = 0; q < cand.length && use.length < want; q++) { const c = cand[q], v = c.l.f(c.l.d0 + ph * (c.l.d1 - c.l.d0)); if (ok(v)) use.push({ d2: c.d2, v: v as number }) }
          if (use.length) { let sw = 0, sv = 0; use.forEach((c) => { const w = 1 / Math.max(c.d2, 1e-6); sw += w; sv += w * (lg ? Math.log(c.v) : c.v) }); const m = sv / sw; r = { v: lg ? Math.exp(m) : m, sd: P[cand[0].k].sd.name } }
        }
      }
      cache.set(mk, r); return r
    }
    return { at, fT, lo, hi, lg }
  }, [model, opt, cfg.vcol, cfg.fmode, cfg.fdist, cfg.fint, cfg.nlev, cfg.pal, cfg.palRev, project]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!model) return <div ref={box} className="h-[calc(100vh-15rem)] min-h-[460px] w-full" />
  const { W, H } = size
  const { P, dm, x0, x1, y0, y1, top, bot, dx, dy, ext, order, N, ng, ax0, ax1, ay0, ay1 } = model
  const ve = cfg.ve, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, zm = (top + bot) / 2
  const pad = Math.max(ext * 0.25, 5), half = Math.sqrt(dx * dx + dy * dy + ((top - bot) * ve) ** 2) / 2 + pad
  const az = (cam.az * Math.PI) / 180, el = (cam.el * Math.PI) / 180, ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el)
  const k = ((Math.min(W, H) * 0.47) / half) * cam.zoom, D = 4 * half
  const pr = (Xw: number, Yw: number, E: number): Q => {
    const a = Xw - cx, b = Yw - cy, z = (E - zm) * ve, x1_ = a * ca - b * sa, y1_ = a * sa + b * ca, up = z * ce + y1_ * se, d = y1_ * ce - z * se, f = D / (D + d)
    return { x: W / 2 + cam.px + k * x1_ * f, y: H / 2 + cam.py - k * up * f, d }
  }
  const hidden = new Set(cfg.volHide)
  // matière : grain multiplicatif (bruit étiré à l'horizontale sur les parois = lits des strates), puis éclairage de la face
  const mf = (id: string, slope: number, fx: number, fy: number, amp: number) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">`
    + (moving ? '' : `<feTurbulence type="fractalNoise" baseFrequency="${fx} ${fy}" numOctaves="3" seed="11" result="n"/><feColorMatrix in="n" type="matrix" values="${amp} 0 0 0 ${(1 - amp * 0.5).toFixed(3)}  ${amp} 0 0 0 ${(1 - amp * 0.5).toFixed(3)}  ${amp} 0 0 0 ${(1 - amp * 0.5).toFixed(3)}  0 0 0 0 1" result="g"/><feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="1" k2="0" k3="0" k4="0"/>`)
    + `<feComponentTransfer><feFuncR type="linear" slope="${slope}"/><feFuncG type="linear" slope="${slope}"/><feFuncB type="linear" slope="${slope}"/></feComponentTransfer></filter>`
  const fx = mf('v3wD', 0.78, 0.012, 0.22, 0.55) + mf('v3wL', 0.97, 0.012, 0.22, 0.55) + mf('v3top', 1.06, 0.35, 0.35, 0.45)
  const lay = (id: string) => project.layers.find((l) => l.id === id)
  const lc = (id: string) => lay(id)?.color ?? '#ccc'
  const vlab = (v: number) => fmtNum(Math.abs(v) < 1e-9 ? 0 : cfg.ngf ? v : -v, 0)
  const parts: string[] = []
  // plan de référence et grille
  const gx0 = x0 - pad, gx1 = x1 + pad, gy0 = y0 - pad, gy1 = y1 + pad, gs = niceStep(Math.max(gx1 - gx0, gy1 - gy0) / 7)
  parts.push(`<polygon points="${[[gx0, gy0], [gx1, gy0], [gx1, gy1], [gx0, gy1]].map((q) => pt(pr(q[0], q[1], top))).join(' ')}" fill="#e9eff6" stroke="#b7c4d4"/>`)
  for (let v = Math.ceil(gx0 / gs) * gs; v < gx1; v += gs) parts.push(`<polyline points="${pt(pr(v, gy0, top))} ${pt(pr(v, gy1, top))}" stroke="#cfd9e5" fill="none"/>`)
  for (let v = Math.ceil(gy0 / gs) * gs; v < gy1; v += gs) parts.push(`<polyline points="${pt(pr(gx0, v, top))} ${pt(pr(gx1, v, top))}" stroke="#cfd9e5" fill="none"/>`)
  if (order.length && P.length > 1) { const sh = [[ax0, ay0], [ax1, ay0], [ax1, ay1], [ax0, ay1]].map((q) => pr(q[0], q[1], bot)), ox = Math.min(W, H) * 0.035, oy = Math.min(W, H) * 0.012; parts.push(`<polygon points="${sh.map((q) => pt({ ...q, x: q.x + ox, y: q.y + oy })).join(' ')}" fill="#0f172a" fill-opacity=".30" filter="url(#v3blur)"/>`) }
  const nn = pr(cx, gy1, top); parts.push(`<text x="${nn.x}" y="${nn.y - 5}" text-anchor="middle" font-size="12" font-weight="700" fill="#1f2937">N ↑</text>`)
  // règle des cotes
  const rs = niceStep((top - bot) / 5), ra = pr(gx0, gy0, top), rb = pr(gx0, gy0, bot)
  parts.push(`<line x1="${ra.x}" y1="${ra.y}" x2="${rb.x}" y2="${rb.y}" stroke="#4a5a6d"/>`)
  for (let v = Math.ceil(bot / rs) * rs; v <= top + 1e-9; v += rs) { const q = pr(gx0, gy0, v); parts.push(`<line x1="${q.x - 3}" y1="${q.y}" x2="${q.x + 3}" y2="${q.y}" stroke="#4a5a6d"/><text x="${q.x - 6}" y="${q.y + 3}" text-anchor="end" font-size="10" fill="#4a5a6d">${vlab(v)}</text>`) }

  const items: { d: number; g: string }[] = []
  // sondages : tubes de verre fins, nappe, nom
  const rw = Math.max(0.5, ext * 0.015)
  P.forEach((p, i) => {
    const act = p.sd.id === project.activeId, E = (d: number) => p.h - d, R = (off: number, e: number) => pr(p.x + ca * off, p.y - sa * off, e)
    const w = rw * 1.7, tt_ = R(0, E(0)), bt = R(0, E(dm[i])), ta = R(-w, E(0)), tb = R(w, E(0))
    const wpx = Math.max(3.5, Math.max(7, Math.abs(tb.x - ta.x)) * 0.3), cxp = (tt_.x + bt.x) / 2, yt = Math.min(tt_.y, bt.y), hh = Math.max(wpx * 1.4, Math.abs(bt.y - tt_.y)), xl = cxp - wpx / 2
    let g = `<g><title>${p.sd.name} · prof. ${fmtNum(dm[i], 1)} m${ok(p.sd.nappe) ? ' · nappe ' + fmtNum(p.sd.nappe as number, 2) + ' m/TN' : ''}</title>`
    if (cfg.tubes) {
    g += `<clipPath id="v3t${i}"><rect x="${xl.toFixed(1)}" y="${yt.toFixed(1)}" width="${wpx.toFixed(1)}" height="${hh.toFixed(1)}" rx="${(wpx / 2).toFixed(1)}"/></clipPath><g clip-path="url(#v3t${i})"><rect x="${xl.toFixed(1)}" y="${yt.toFixed(1)}" width="${wpx.toFixed(1)}" height="${hh.toFixed(1)}" fill="#eef3f8"/>`
      p.sd.strata.forEach((a) => { const c0 = lc(a.layerId); g += `<polygon points="${[R(-w, E(a.top)), R(w, E(a.top)), R(w, E(a.base)), R(-w, E(a.base))].map(pt).join(' ')}" fill="${c0}" stroke="${c0}" stroke-width=".5"/>` })
      g += `</g><rect x="${xl.toFixed(1)}" y="${yt.toFixed(1)}" width="${wpx.toFixed(1)}" height="${hh.toFixed(1)}" rx="${(wpx / 2).toFixed(1)}" fill="url(#v3body)" stroke="${act ? '#1d4ed8' : '#64748b'}" stroke-width="${act ? 2 : 0.6}"/>`
  }
    if (cfg.tubes && ok(p.sd.nappe)) { const w1 = R(-rw * 2, E(p.sd.nappe as number)), w2 = R(rw * 2, E(p.sd.nappe as number)); g += `<line x1="${w1.x}" y1="${w1.y}" x2="${w2.x}" y2="${w2.y}" stroke="#1d7fd1" stroke-width="3.2"/>` }
    if (cfg.names) g += `<text x="${tt_.x}" y="${tt_.y - 9}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${act ? '#1d4ed8' : '#111827'}" style="paint-order:stroke;stroke:#f7f9fc;stroke-width:3px">${p.sd.name}</text>`
    items.push({ d: pr(p.x, p.y, zm).d, g: g + '</g>' })
  })
  // bloc des couches
  if (order.length && P.length > 1) {
    const X_ = (i: number) => ax0 + ((ax1 - ax0) * i) / ng, Y_ = (j: number) => ay0 + ((ay1 - ay0) * j) / ng
    const fv = field?.at, fT = field?.fT
    const vis = (n_: (typeof N)[number][number]) => n_.L.find((l) => !hidden.has(l.id))
    const topF: { d: number; g: string }[] = []
    for (let j = 0; j < ng; j++) for (let i = 0; i < ng; i++) {
      const c = N[j][i], q = ([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as [number, number][]).map(([ii, jj]) => { const v_ = vis(N[jj][ii]); return pr(X_(ii), Y_(jj), v_ ? v_.e0 : N[jj][ii].h) }), id0 = vis(c)?.id
      if (!id0) continue
      const rv = fv ? fv((X_(i) + X_(i + 1)) / 2, (Y_(j) + Y_(j + 1)) / 2, id0, 0) : null, fc = fv ? (rv ? fT!(rv.v) : '#ddd') : lc(id0)
      topF.push({ d: (q[0].d + q[2].d) / 2, g: `<polygon points="${q.map(pt).join(' ')}" fill="${fc}" stroke="${fc}" stroke-width=".7">${rv ? `<title>${lay(id0)?.name} · ${fmtNum(rv.v, 2)} ${opt?.unit ?? ''} (proche de ${rv.sd})</title>` : ''}</polygon>` })
    }
    const near = (a: Q, b: Q) => a.d < b.d
    const wy0 = pr(cx, ay0, zm), wy1 = pr(cx, ay1, zm), wx0 = pr(ax0, cy, zm), wx1 = pr(ax1, cy, zm)
    const walls = [near(wy0, wy1) ? { fix: 'y', v: ay0, j: 0 } : { fix: 'y', v: ay1, j: ng }, near(wx0, wx1) ? { fix: 'x', v: ax0, i: 0 } : { fix: 'x', v: ax1, i: ng }] as { fix: 'x' | 'y'; v: number; i?: number; j?: number }[]
    const hmax = Math.max(...P.map((p) => p.h))
    const wls: { d: number; g: string }[][] = [[], []], wext: string[] = ['', '']
    walls.forEach((w, wi) => {
      const wl = wls[wi], PW = (k2: number, e: number) => (w.fix === 'y' ? pr(X_(k2), w.v, e) : pr(w.v, Y_(k2), e)), nodeAt = (kk: number) => (w.fix === 'y' ? N[w.j!][kk] : N[kk][w.i!])
      for (let kk = 0; kk < ng; kk++) {
        const A = nodeAt(kk), B = nodeAt(kk + 1), P_ = PW
        new Set(A.L.concat(B.L).map((l) => l.id).filter((id) => !hidden.has(id))).forEach((id) => {
          const a = A.L.find((l) => l.id === id), b = B.L.find((l) => l.id === id), a_ = (a || b)!, b_ = (b || a)!
          if (fv) {
            const gx = w.fix === 'y' ? (X_(kk) + X_(kk + 1)) / 2 : w.v, gy = w.fix === 'y' ? w.v : (Y_(kk) + Y_(kk + 1)) / 2
            const ns = Math.max(1, Math.min(8, Math.ceil((a_.e0 - a_.e1 + (b_.e0 - b_.e1)) / 2 / ((hmax - bot) / 16))))
            for (let q = 0; q < ns; q++) {
              const f0 = q / ns, f1 = (q + 1) / ns, r = fv(gx, gy, id, (f0 + f1) / 2), c0 = r ? fT!(r.v) : '#ddd'
              const pts = [P_(kk, a_.e0 + (a_.e1 - a_.e0) * f0), P_(kk + 1, b_.e0 + (b_.e1 - b_.e0) * f0), P_(kk + 1, b_.e0 + (b_.e1 - b_.e0) * f1), P_(kk, a_.e0 + (a_.e1 - a_.e0) * f1)]
              wl.push({ d: pts.reduce((t, z) => t + z.d, 0) / 4, g: `<polygon points="${pts.map(pt).join(' ')}" fill="${c0}" stroke="${c0}" stroke-width=".6">${r ? `<title>${lay(id)?.name} · ${fmtNum(r.v, 2)} ${opt?.unit ?? ''}</title>` : ''}</polygon>` })
            }
            return
          }
          const pts = [P_(kk, a_.e0), P_(kk + 1, b_.e0), P_(kk + 1, b_.e1), P_(kk, a_.e1)]
          wl.push({ d: pts.reduce((t, z) => t + z.d, 0) / 4, g: `<polygon points="${pts.map(pt).join(' ')}" fill="${lc(id)}" stroke="${lc(id)}" stroke-width=".6"/>` })
        })
      }
      // contacts entre couches (traits fins sombres), arête haute lumineuse, arêtes verticales
      let ex = ''
      order.filter((id) => !hidden.has(id)).forEach((id) => {
        let seg: string[] = []; const flush = () => { if (seg.length > 1) ex += `<polyline points="${seg.join(' ')}" fill="none" stroke="#0f172a" stroke-opacity=".32" stroke-width="1"/>`; seg = [] }
        for (let kk = 0; kk <= ng; kk++) { const l = nodeAt(kk).L.find((q) => q.id === id); if (l && l.e1 > bot + 1e-6) seg.push(pt(PW(kk, l.e1))); else flush() }
        flush()
      })
      const tl: string[] = []; for (let kk = 0; kk <= ng; kk++) tl.push(pt(PW(kk, nodeAt(kk).h)))
      ex += `<polyline points="${tl.join(' ')}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.6" stroke-linejoin="round"/>`
      ex += `<polyline points="${pt(PW(0, nodeAt(0).h))} ${pt(PW(0, bot))}" stroke="#0f172a" stroke-opacity=".4"/><polyline points="${pt(PW(ng, nodeAt(ng).h))} ${pt(PW(ng, bot))}" stroke="#0f172a" stroke-opacity=".4"/>`
      wext[wi] = ex
    })
    // la paroi vue à gauche est à l'ombre, celle de droite est éclairée
    const wsx = walls.map((w) => (w.fix === 'y' ? pr(cx, w.v, zm) : pr(w.v, cy, zm)).x), dark = wsx[0] <= wsx[1] ? 0 : 1
    const grp = (wi: number) => `<g opacity="${cfg.vop}"><g filter="url(#${wi === dark ? 'v3wD' : 'v3wL'})">${wls[wi].sort((a, b) => b.d - a.d).map((x) => x.g).join('')}</g>${wext[wi]}</g>`
    items.push({ d: 1e9, g: grp(dark) + grp(1 - dark) })
    items.push({ d: 1e9 - 1, g: `<g opacity="${cfg.vop}"><g filter="url(#v3top)">${topF.sort((a, b) => b.d - a.d).map((x) => x.g).join('')}</g></g>` })
  }
  items.sort((a, b) => b.d - a.d)
  // surface de la nappe (polygone trié par angle)
  const wp = P.filter((p) => ok(p.sd.nappe)); let water = ''
  if (cfg.wSurf && wp.length > 2) {
    const mx = wp.reduce((t, p) => t + p.x, 0) / wp.length, my = wp.reduce((t, p) => t + p.y, 0) / wp.length
    water = `<polygon points="${[...wp].sort((a, b) => Math.atan2(a.y - my, a.x - mx) - Math.atan2(b.y - my, b.x - mx)).map((p) => pt(pr(p.x, p.y, p.h - (p.sd.nappe as number)))).join(' ')}" fill="#1d7fd1" fill-opacity=".18" stroke="#1d7fd1" stroke-opacity=".5" stroke-dasharray="5 3"><title>Surface de nappe</title></polygon>`
  }
  // légendes
  let leg = ''
  if (!field) {
    // une entrée par nom affiché (en mode Formation, les faciès d'une même formation n'en font qu'une), dans l'ordre de la pile
    const ent = new Map<string, { id: string; nom: string; vu: boolean }>()
    for (const id of order) { const nom = lay(id)?.name ?? id, k = nom.trim().toLowerCase(), e = ent.get(k); if (e) e.vu ||= !hidden.has(id); else ent.set(k, { id, nom, vu: !hidden.has(id) }) }
    let ly = H - 14; [...ent.values()].reverse().forEach((e) => { leg += `<rect x="10" y="${ly - 9}" width="12" height="12" fill="${e.vu ? lc(e.id) : 'none'}" stroke="#4a5a6d" stroke-width=".5"/><text x="28" y="${ly + 1}" font-size="11" fill="#1f2937">${e.nom}</text>`; ly -= 16 })
  }
  else {
    const bx = W - 70, by = 40, bh = Math.min(240, H * 0.45), { lo, hi, lg } = field
    const vA = (u: number) => fmtNum(lg ? Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * u) : lo + (hi - lo) * u, 2)
    leg += `<defs><linearGradient id="v3ramp" x1="0" y1="1" x2="0" y2="0">${[0, 0.25, 0.5, 0.75, 1].map((u) => `<stop offset="${u * 100}%" stop-color="${rampCss(u)}"/>`).join('')}</linearGradient></defs><rect x="${bx}" y="${by}" width="14" height="${bh}" fill="url(#v3ramp)" stroke="#4a5a6d" stroke-width=".6"/>`
    for (let q = 0; q <= 4; q++) { const y = by + bh - (q / 4) * bh; leg += `<line x1="${bx + 14}" x2="${bx + 18}" y1="${y}" y2="${y}" stroke="#4a5a6d"/><text x="${bx + 20}" y="${y + 3}" font-size="10" fill="#4a5a6d">${vA(q / 4)}</text>` }
    leg += `<text x="${bx - 2}" y="${by - 8}" text-anchor="end" font-size="10.5" font-weight="700" fill="#1f2937">Paramètre — ${opt?.param.l ?? ''}${opt?.unit ? ` (${opt.unit})` : ''}${lg ? ' · log' : ''}</text>`
  }
  const html = `<defs><radialGradient id="v3bg" cx="50%" cy="42%" r="78%"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#dfe6ef"/></radialGradient><filter id="v3blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${Math.max(6, Math.min(W, H) * 0.02).toFixed(1)}"/></filter>${fx}</defs><rect width="${W}" height="${H}" fill="url(#v3bg)"/><defs><linearGradient id="v3body" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#334155" stop-opacity=".45"/><stop offset="22%" stop-color="#fff" stop-opacity=".8"/><stop offset="45%" stop-color="#fff" stop-opacity=".08"/><stop offset="78%" stop-color="#94a3b8" stop-opacity=".25"/><stop offset="100%" stop-color="#1e293b" stop-opacity=".5"/></linearGradient></defs>`
    + parts.join('') + items.map((i) => i.g).join('') + water + leg
    + `<text x="${W - 8}" y="14" text-anchor="end" font-size="10" fill="#6b7280">${cfg.ngf ? 'Cotes NGF' : 'Profondeurs'} · exagération ×${ve} · glisser : tourner · Maj+glisser : déplacer · molette : zoom · double-clic : réinitialiser</text>`

  const onDown = (e: React.PointerEvent) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, c: cam, pan: e.shiftKey || e.button === 2 }; setMoving(true) }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const ddx = e.clientX - d.x, ddy = e.clientY - d.y
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => setCam(d.pan ? { ...d.c, px: d.c.px + ddx, py: d.c.py + ddy } : { ...d.c, az: d.c.az + ddx * 0.4, el: Math.max(-5, Math.min(89, d.c.el + ddy * 0.3)) }))
  }
  return (
    <div ref={box} className="relative h-[calc(100vh-15rem)] min-h-[460px] w-full select-none overflow-hidden rounded-xl border bg-[#f7f9fc]" style={{ touchAction: 'none', cursor: drag.current ? 'grabbing' : 'grab' }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null; setMoving(false) }} onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={() => setCam({ az: -35, el: 28, zoom: 1, px: 0, py: 0 })}>
      <svg ref={svgRef} width={W} height={H} viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg" style={{ fontFamily: 'Inter, Arial, sans-serif' }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}
