import * as React from 'react'
import { useFigs } from '@/lib/figures'
import { depthMax, groupColor } from '@/core/calc'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { pointsOf, ramp, rampCss, tOf, type Pt, type PtFilter } from './field'
import { canvasUrl, fmtV, SvgLegend, type ViewProps } from './shared'
import type { Sondage, Stratum } from '@/core/types'

type Fn = (d: number) => number | null
/** Profil continu d'un paramètre : profondeur → valeur interpolée (null hors mesures, au-delà de la portée `tol`) ; `rng` limite aux mesures d'un intervalle */
function profFn(pts: Pt[], log: boolean, tol: number, rng?: [number, number], sig = 0): Fn {
  const a = (rng ? pts.filter((p) => p.z >= rng[0] - 1e-9 && p.z <= rng[1] + 1e-9) : pts).slice().sort((x, y) => x.z - y.z)
  const n = a.length
  if (!n) return () => null
  const f = (v: number) => (log ? Math.log(v) : v), g = (v: number) => (log ? Math.exp(v) : v)
  const memo = new Map<number, number | null>() // valeurs lissées, au centimètre près
  return (d) => {
    if (d < a[0].z - tol || d > a[n - 1].z + tol) return null
    if (d <= a[0].z) return a[0].v
    if (d >= a[n - 1].z) return a[n - 1].v
    let lo = 0, hi = n - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m].z < d) lo = m; else hi = m }
    const gap = a[lo + 1].z - a[lo].z
    if (gap > 4 && d - a[lo].z > tol && a[lo + 1].z - d > tol) return null
    if (sig > 0) { // lissage : moyenne pondérée par un noyau gaussien (écart-type sig) ; les pics mesurés sont atténués
      const key = Math.round(d * 200), m = memo.get(key); if (m !== undefined) return m
      let i = 0, j = n - 1; const d0 = d - 4 * sig
      while (i < j) { const k = (i + j) >> 1; if (a[k].z < d0) i = k + 1; else j = k }
      let sw = 0, sv = 0
      for (; i < n && a[i].z <= d + 4 * sig; i++) { const t = (a[i].z - d) / sig, w = Math.exp(-0.5 * t * t); sw += w; sv += w * f(a[i].v) }
      const r = sw > 0 ? g(sv / sw) : null; memo.set(key, r); return r
    }
    const u = (d - a[lo].z) / (gap || 1)
    return g(f(a[lo].v) * (1 - u) + f(a[lo + 1].v) * u)
  }
}

interface Pl { id: string; wedge?: boolean; pts: [number, number][]; ia?: number }
/** Corrélation de deux sondages voisins : même couche = k-ième occurrence ; sinon zone non corrélée (hachurée, biseau à mi-distance, ou masquée) */
function corr(a: Sondage, ha: number, b: Sondage, hb: number, wm: 'hatch' | 'wedge' | 'off'): Pl[] {
  const by = (s: Sondage) => { const m: Record<string, Stratum[]> = {}; s.strata.filter((x) => x.base > x.top).slice().sort((u, v) => u.top - v.top).forEach((x) => (m[x.layerId] ||= []).push(x)); return m }
  const A = by(a), B = by(b), out: Pl[] = [], ids = [...new Set([...Object.keys(A), ...Object.keys(B)])]
  ids.forEach((id) => {
    const n = Math.max((A[id] ?? []).length, (B[id] ?? []).length)
    for (let k = 0; k < n; k++) {
      const sa = (A[id] ?? [])[k], sb = (B[id] ?? [])[k]
      if (sa && sb) out.push({ id, ia: k, pts: [[0, ha - sa.top], [1, hb - sb.top], [1, hb - sb.base], [0, ha - sa.base]] })
      else if (wm === 'off') continue
      else if (sa) out.push({ id, wedge: true, pts: wm === 'wedge' ? [[0, ha - sa.top], [0.5, ha - (sa.top + sa.base) / 2], [0, ha - sa.base]] : [[0, ha - sa.top], [1, ha - sa.top], [1, ha - sa.base], [0, ha - sa.base]] })
      else if (sb) out.push({ id, wedge: true, pts: wm === 'wedge' ? [[1, hb - sb.top], [0.5, hb - (sb.top + sb.base) / 2], [1, hb - sb.base]] : [[0, hb - sb.top], [1, hb - sb.top], [1, hb - sb.base], [0, hb - sb.base]] })
    }
  })
  return out.sort((u, v) => (v.wedge ? 1 : 0) - (u.wedge ? 1 : 0))
}

/** Coupe stratigraphique corrélée : panneaux de lithologie entre sondages voisins, avec le champ du paramètre interpolé couche par couche */
/** Points dont les étiquettes ne se chevauchent pas (au moins gap px entre deux étiquettes) */
export function espaces(pts: { z: number; v: number }[], y: (z: number) => number, gap: number) {
  const out: { y: number; v: number }[] = []
  for (const p of [...pts].sort((a, b) => a.z - b.z)) { const yy = y(p.z); if (!out.length || yy - out[out.length - 1].y >= gap) out.push({ y: yy, v: p.v }) }
  return out
}
/** Étiquettes des valeurs, à droite de la colonne, avec un liseré blanc pour rester lisibles sur le champ coloré */
export const ValLabels = ({ pts, x }: { pts: { y: number; v: number }[]; x: number }) => (
  <g fontSize={8.5} fontWeight={600} fill="#1f2937" stroke="#fff" strokeWidth={2.4} strokeLinejoin="round" style={{ paintOrder: 'stroke' }} pointerEvents="none">
    {pts.map((p, i) => <text key={i} x={x} y={p.y + 3}>{fmtV(p.v)}</text>)}
  </g>
)

export const StratiView = React.memo(React.forwardRef<SVGSVGElement, ViewProps>(function StratiView({ project, list, opt, cfg, fitW, fitH }, ref) {
  const log = !!opt.param.log, n = list.length
  const COLW = 110, hw = 16, L = 70, T = 70, B = 40, R = 170
  const filt: PtFilter = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const model = React.useMemo(() => {
    const h = list.map((s) => (cfg.ngf && ok(s.zt) ? s.zt : 0))
    const dm = list.map((s) => Math.max(2, depthMax(s)))
    let tx = list.map((_, i) => i * COLW)
    if (cfg.real && n > 1) { let acc = 0; const o = [0]; for (let i = 1; i < n; i++) { const a = posOf(project, list[i - 1]), b = posOf(project, list[i]); acc += Math.hypot(a.x - b.x, a.y - b.y); o.push(acc) } const tot = o[n - 1] || 1; tx = o.map((v) => (v / tot) * (n - 1) * COLW) }
    const raw: Pt[][] = list.map((s) => pointsOf(project, s, opt, 0, filt))
    const liss = cfg.liss ?? 0
    const all = raw.flat().map((p) => p.v)
    const lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1
    const nl = Math.max(3, cfg.nlev)
    const tN = (v: number) => tOf(v, lo, hi, log)
    const fT = (v: number) => rampCss(cfg.fmode === 'bands' ? (Math.min(Math.floor(tN(v) * nl), nl - 1) + 0.5) / nl : Math.round(tN(v) * 40) / 40)
    const cache = new Map<string, Fn>()
    const fnOf = (k: number, d0: number, d1: number) => { const key = `${k}|${d0.toFixed(3)}|${d1.toFixed(3)}`; let f = cache.get(key); if (!f) { f = profFn(raw[k], log, cfg.fdist, [d0, d1], liss); cache.set(key, f) } return f }
    const strs = (k: number, id: string) => list[k].strata.filter((x) => x.layerId === id && x.base > x.top).sort((u, v) => u.top - v.top)
    interface Poly { k: number; id: string; name: string; pts: [number, number][]; tl: number; tr: number; thL: number; thR: number; mean: number | null; con: { k2: number; d0: number; th: number; f: Fn }[] }
    const polys: Poly[] = [], wedges: { k: number; pl: Pl }[] = []
    for (let k = 0; k < n - 1; k++) {
      corr(list[k], h[k], list[k + 1], h[k + 1], cfg.wm).forEach((pl) => {
        if (pl.wedge) { wedges.push({ k, pl }); return }
        const [tl, tr, br, bl] = pl.pts.map((q) => q[1]), thL = tl - bl, thR = tr - br
        if (!(thL > 0) || !(thR > 0)) return
        const P: Poly = { k, id: pl.id, name: project.layers.find((x) => x.id === pl.id)?.name ?? '', pts: pl.pts, tl, tr, thL, thR, mean: null, con: [] }
        const i0 = pl.ia ?? 0
        const cs: [number, number, number][] = [[k, h[k] - tl, thL], [k + 1, h[k + 1] - tr, thR]]
        if (cfg.fint === 'idw') [k - 1, k + 2].forEach((k2) => { if (k2 < 0 || k2 >= n) return; const st = strs(k2, pl.id)[i0]; if (st) cs.push([k2, st.top, st.base - st.top]) })
        P.con = cs.map(([k2, d0, th]) => ({ k2, d0, th, f: fnOf(k2, d0, d0 + th) }))
        if (cfg.fmode === 'layer') {
          const vals: number[] = []
          P.con.slice(0, 2).forEach((c) => raw[c.k2].forEach((p) => { if (p.z >= c.d0 - 1e-9 && p.z <= c.d0 + c.th + 1e-9) vals.push(p.v) }))
          P.mean = vals.length ? (log ? Math.pow(10, vals.reduce((s, x) => s + Math.log10(x), 0) / vals.length) : vals.reduce((s, x) => s + x, 0) / vals.length) : null
        }
        polys.push(P)
      })
    }
    const E = (P: Poly, u: number, ph: number) => P.tl + (P.tr - P.tl) * u - ph * (P.thL + (P.thR - P.thL) * u)
    const valAt = (P: Poly, k: number, u: number, ph: number): number | null => {
      if (cfg.fmode === 'layer') return P.mean
      const x = tx[k] + u * (tx[k + 1] - tx[k]), base: [Poly['con'][number], number][] = []
      for (let i = 0; i < P.con.length; i++) { const c = P.con[i], v = c.f(c.d0 + ph * c.th); if (v === null || !ok(v) || (log && v <= 0)) { if (i < 2) return null; continue } base.push([c, v]) }
      if (cfg.fint === 'idw' && base.length > 2) { let sw = 0, sv = 0; base.forEach(([c, v]) => { const w = 1 / Math.max(Math.abs(x - tx[c.k2]), 0.5) ** 2; sw += w; sv += w * (log ? Math.log(v) : v) }); const r = sv / sw; return log ? Math.exp(r) : r }
      const a = base[0][1], b = base[1][1]
      return log ? Math.exp(Math.log(a) * (1 - u) + Math.log(b) * u) : a * (1 - u) + b * u
    }
    return { h, dm, tx, raw, lo, hi, fT, polys, wedges, E, valAt, nl }
  }, [list, project, opt, filt, cfg.ngf, cfg.real, cfg.nlev, cfg.fmode, cfg.fdist, cfg.fint, cfg.wm, cfg.liss]) // eslint-disable-line react-hooks/exhaustive-deps

  const { h, dm, tx, raw, lo, hi, fT, polys, wedges, E, valAt } = model
  const vtop = Math.max(...h), vbot = Math.min(...list.map((_, k) => h[k] - dm[k]))
  const pxm = fitH ? Math.min(60, Math.max(4, (fitH - T - B) / ((vtop - vbot) || 1))) : cfg.pxm // hauteur ajustée à la fenêtre
  const ah = (vtop - vbot) * pxm
  const kx = fitW && tx[n - 1] > 0 ? Math.max(1, (fitW - L - hw * 2 - R - 40) / tx[n - 1]) : 1 // étire horizontalement pour occuper la largeur
  const W = L + (tx[n - 1] || 0) * kx + hw * 2 + R + 40, H = T + ah + B
  const Y = (e: number) => T + (vtop - e) * pxm
  const xs = tx.map((t) => L + hw + t * kx)
  const tick = pxm >= 14 ? 2 : 5
  /** Dégradé : image calculée pixel par pixel (couleurs continues, sans cellules ni paliers), lissée à l'affichage */
  const raster = React.useMemo(() => {
    if (cfg.fmode !== 'smooth' || !polys.length) return null
    const S = 1.5, w = Math.ceil(W * S), hgt = Math.ceil(H * S), lo0 = lo, hi0 = hi
    const url = canvasUrl((ctx) => {
      const im = ctx.createImageData(w, hgt), d = im.data
      for (const P of polys) {
        const xa = xs[P.k] + hw, xb = xs[P.k + 1] - hw; if (!(xb > xa)) continue
        const eTop = Math.max(P.tl, P.tr), eBot = Math.min(P.tl - P.thL, P.tr - P.thR)
        const i0 = Math.max(0, Math.floor(xa * S)), i1 = Math.min(w - 1, Math.ceil(xb * S)), j0 = Math.max(0, Math.floor(Y(eTop) * S) - 1), j1 = Math.min(hgt - 1, Math.ceil(Y(eBot) * S) + 1)
        for (let i = i0; i <= i1; i++) {
          const u = Math.min(1, Math.max(0, ((i + 0.5) / S - xa) / (xb - xa))), top = P.tl + (P.tr - P.tl) * u, th = P.thL + (P.thR - P.thL) * u
          if (!(th > 0)) continue
          for (let j = j0; j <= j1; j++) {
            const e = vtop - ((j + 0.5) / S - T) / pxm, ph = (top - e) / th
            if (ph < -0.01 || ph > 1.01) continue
            const v = valAt(P, P.k, u, Math.min(1, Math.max(0, ph))); if (v === null || !ok(v)) continue
            const [r, g, b] = ramp(tOf(v, lo0, hi0, log)), q = (j * w + i) * 4
            d[q] = r; d[q + 1] = g; d[q + 2] = b; d[q + 3] = 255
          }
        }
      }
      ctx.putImageData(im, 0, 0)
    }, w, hgt)
    return <image href={url} x={0} y={0} width={W} height={H} preserveAspectRatio="none" />
  }, [polys, xs.join(','), cfg.fmode, pxm, vtop, W, H, lo, hi, log, cfg.pal, cfg.palRev]) // eslint-disable-line react-hooks/exhaustive-deps
  const els = React.useMemo(() => {
    if (cfg.fmode === 'smooth') return []
    const cells: React.ReactNode[] = []
    polys.forEach((P, pi) => {
      const xa = xs[P.k] + hw, xb = xs[P.k + 1] - hw
      if (cfg.fmode === 'layer') { if (P.mean !== null) { const c = fT(P.mean); cells.push(<polygon key={pi} points={P.pts.map(([u, e]) => `${(xa + u * (xb - xa)).toFixed(1)},${Y(e).toFixed(1)}`).join(' ')} fill={c} stroke={c} strokeWidth={0.5}><title>{`${P.name} · ${fmtV(P.mean)} ${opt.unit}`}</title></polygon>) } return }
      const nx = Math.max(2, Math.min(28, Math.ceil(Math.abs(xb - xa) / 6))), ny = Math.max(2, Math.min(28, Math.ceil((Math.max(P.thL, P.thR) * pxm) / 5)))
      for (let i = 0; i < nx; i++) {
        const u0 = i / nx, u1 = (i + 1) / nx, um = (u0 + u1) / 2, xL = xa + u0 * (xb - xa), xR = xa + u1 * (xb - xa)
        let run: { c: string; p0: number; p1: number } | null = null
        const flush = () => { if (run) { cells.push(<polygon key={`${pi}-${i}-${run.p0}`} points={`${xL.toFixed(1)},${Y(E(P, u0, run.p0)).toFixed(1)} ${xR.toFixed(1)},${Y(E(P, u1, run.p0)).toFixed(1)} ${xR.toFixed(1)},${Y(E(P, u1, run.p1)).toFixed(1)} ${xL.toFixed(1)},${Y(E(P, u0, run.p1)).toFixed(1)}`} fill={run.c} stroke={run.c} strokeWidth={0.5} />); run = null } }
        for (let j = 0; j < ny; j++) {
          const p0 = j / ny, p1 = (j + 1) / ny, v = valAt(P, P.k, um, (p0 + p1) / 2), c = v !== null && ok(v) ? fT(v) : null
          if (!run || c !== run.c) { flush(); if (c) run = { c, p0, p1 } } else run.p1 = p1
        }
        flush()
      }
    })
    return cells
  }, [polys, xs.join(','), cfg.fmode, pxm, vtop, fT, cfg.pal, cfg.palRev]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Mesures continues (CPT, MWD…) : un seul tracé par couleur au lieu de milliers de cercles (même rendu, DOM léger) */
  const dense = React.useMemo(() => raw.map((r, k) => {
    if (!cfg.pts || r.length <= 40) return null
    const by = new Map<string, string>()
    for (const p of r) { const c = fT(p.v); by.set(c, (by.get(c) ?? '') + `M${xs[k].toFixed(1)} ${Y(h[k] - p.z).toFixed(1)}h0`) }
    return [...by].map(([c, d]) => <path key={c} d={d} stroke={c} strokeWidth={3.2} strokeLinecap="round" fill="none" />)
  }), [raw, cfg.pts, fT, xs.join(','), pxm, vtop, h.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const col = (id: string) => project.layers.find((l) => l.id === id)
  const pts = (k: number, pl: Pl) => pl.pts.map(([u, e]) => `${(xs[k] + hw + u * (xs[k + 1] - xs[k] - 2 * hw)).toFixed(1)},${Y(e).toFixed(1)}`).join(' ')
  // une entrée de légende par nom affiché (en mode Formation, une seule par formation)
  const vus = new Set<string>()
  const used = [...new Set(list.flatMap((s) => s.strata.map((t) => t.layerId)))].map((id) => col(id)).filter(Boolean).filter((l) => { const k = l!.name.trim().toLowerCase(); if (vus.has(k)) return false; vus.add(k); return true })
  const wl = list.map((s, k) => (ok(s.nappe) ? [xs[k], Y(h[k] - s.nappe)] as [number, number] : null))
  const wv = wl.filter(Boolean) as [number, number][]
  const hasVals = raw.some((r) => r.length)
  const fg = useFigs(project.layers.map((l) => l.id))
  const fgOp = hasVals ? 0.4 : 0.7

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Coupe stratigraphique de ${opt.label}`} className="max-w-none bg-card">
      <defs><pattern id="iso-hch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#6b7788" strokeOpacity={0.5} strokeWidth={1} /></pattern></defs>
      {fg.defs}
      {Array.from({ length: Math.floor((vtop - vbot) / tick) + 2 }, (_, i) => Math.ceil(vbot / tick) * tick + i * tick).filter((v) => v <= vtop + 1e-9).map((v) => <g key={v}><line x1={L - 4} x2={W - R + 20} y1={Y(v)} y2={Y(v)} stroke="hsl(var(--border))" /><text x={L - 8} y={Y(v) + 3.5} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{cfg.ngf ? v : fmtV(vtop - v)}</text></g>)}
      <text x={L - 8} y={T - 14} textAnchor="end" fontSize={10} fill="hsl(var(--muted-foreground))">{cfg.ngf ? 'm NGF' : 'm/TN'}</text>
      {/* panneaux de lithologie corrélés */}
      {wedges.map(({ k, pl }, i) => { const c = col(pl.id)?.color ?? '#ccc'; return cfg.wm === 'hatch'
        ? <g key={'w' + i}><polygon points={pts(k, pl)} fill={c} fillOpacity={0.16} stroke="#6b7788" strokeOpacity={0.55} strokeWidth={0.7} strokeDasharray="4 3"><title>{`${col(pl.id)?.name ?? ''} : non corrélée entre ces deux sondages`}</title></polygon><polygon points={pts(k, pl)} fill="url(#iso-hch)" />{fg.has(pl.id) && <polygon points={pts(k, pl)} fill={fg.fill(pl.id)} opacity={fgOp * 0.6} pointerEvents="none" />}</g>
        : <g key={'w' + i}><polygon points={pts(k, pl)} fill={c} fillOpacity={0.5} stroke="#4a5a6d" strokeOpacity={0.45} strokeWidth={0.6}><title>{col(pl.id)?.name ?? ''}</title></polygon>{fg.has(pl.id) && <polygon points={pts(k, pl)} fill={fg.fill(pl.id)} opacity={fgOp} pointerEvents="none" />}</g> })}
      {polys.map((P, i) => <g key={'p' + i}><polygon points={pts(P.k, { id: P.id, pts: P.pts })} fill={col(P.id)?.color ?? '#ccc'} fillOpacity={hasVals ? 0.35 : 0.62} stroke="#4a5a6d" strokeOpacity={0.45} strokeWidth={0.6}><title>{P.name}</title></polygon>{fg.has(P.id) && <polygon points={pts(P.k, { id: P.id, pts: P.pts })} fill={fg.fill(P.id)} opacity={fgOp} pointerEvents="none" />}</g>)}
      <g opacity={cfg.fop} pointerEvents="none">{raster}{els}</g>
      <polyline points={list.map((_, k) => `${xs[k].toFixed(1)},${Y(h[k]).toFixed(1)}`).join(' ')} fill="none" stroke="#8a6a3b" strokeWidth={2.2} />
      {wv.length > 1 && <polyline points={wv.map((q) => q.join(',')).join(' ')} fill="none" stroke="#1d7fd1" strokeWidth={1.8} strokeDasharray="7 3" />}
      {list.map((s, k) => (
        <g key={s.id}>
          <text x={xs[k]} y={T - 24} textAnchor="middle" fontSize={11} fontWeight={700} fill="hsl(var(--foreground))">{s.name}</text>{s.grp && <text x={xs[k]} y={T - 38} textAnchor="middle" fontSize={9} fontWeight={600} fill={groupColor(project, s.grp)}>{s.grp}</text>}
          {s.strata.filter((t) => t.base > t.top).map((t) => <rect key={t.id} x={xs[k] - hw} y={Y(h[k] - t.top)} width={hw * 2} height={Math.max(1, (t.base - t.top) * pxm)} fill={col(t.layerId)?.color ?? '#ccc'} stroke="#2f3d4f" strokeWidth={1}><title>{`${col(t.layerId)?.name ?? ''} — ${fmtV(t.top)} à ${fmtV(t.base)} m`}</title></rect>)}
          {s.strata.filter((t) => t.base > t.top && fg.has(t.layerId)).map((t) => <rect key={'f' + t.id} x={xs[k] - hw} y={Y(h[k] - t.top)} width={hw * 2} height={Math.max(1, (t.base - t.top) * pxm)} fill={fg.fill(t.layerId)} pointerEvents="none" />)}
          {cfg.pts && (raw[k].length > 40
            ? dense[k]
            : raw[k].map((p, i) => <circle key={i} cx={xs[k]} cy={Y(h[k] - p.z)} r={3} fill={fT(p.v)} stroke="#fff" strokeWidth={1.2}><title>{`${s.name} · z=${fmtV(p.z)} m · ${fmtV(p.v)} ${opt.unit}`}</title></circle>))}
          {cfg.pts && cfg.ptVal && <ValLabels pts={espaces(raw[k], (z) => Y(h[k] - z), 10)} x={xs[k] + hw + 3} />}
          {wl[k] && <polygon points={`${xs[k] - hw - 6},${wl[k]![1] - 9} ${xs[k] - hw + 4},${wl[k]![1] - 9} ${xs[k] - hw - 1},${wl[k]![1]}`} fill="#1d7fd1" />}
        </g>
      ))}
      {hasVals && <SvgLegend opt={opt} lo={lo} hi={hi} log={log} bands={cfg.fmode === 'bands'} n={model.nl} x={W - R + 40} y={T + 10} />}
      {used.map((l, j) => <g key={l!.id} transform={`translate(${W - R + 40},${T + 190 + j * 16})`}><rect width={11} height={11} fill={l!.color} stroke="#2f3d4f" strokeWidth={0.6} />{fg.has(l!.id) && <rect width={11} height={11} fill={fg.fill(l!.id)} />}<text x={16} y={9} fontSize={10} fill="hsl(var(--foreground))">{l!.name}</text></g>)}
      <g transform={`translate(${W - R + 40},${T + 196 + used.length * 16})`}><line x2={14} y1={4} y2={4} stroke="#1d7fd1" strokeWidth={2} strokeDasharray="5 2" /><text x={20} y={8} fontSize={10} fill="hsl(var(--foreground))">nappe</text></g>
      <text x={L} y={H - 10} fontSize={10} fill="hsl(var(--muted-foreground))">Profil {list[0].name} → {list[n - 1].name} · {cfg.real ? 'distances réelles' : 'espacement régulier'}{cfg.layer ? ` · couche : ${col(cfg.layer)?.name ?? ''}` : ''}</text>
    </svg>
  )
}))
