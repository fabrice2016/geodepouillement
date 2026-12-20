import { pfNet, plNet } from '@/core/raw/net'
import { computeEssai, depOf, engine, useEngineFor, type Essai } from '@/core/raw/api'
import { layerAt, mean, ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { paramsOf, pv } from '@/core/catalog'
import { fusionLignes } from './fusion'

const G = engine.GEO
export const GD_FAM: Record<string, string> = G.GD_FAM
export const GD_GRID: Record<string, any> = G.GD_GRID
export const gdFam: (name: string, dflt?: string) => string | null = G.gdFam
export const gdCls: (g: any, v: number) => string | null = G.gdCls

export const gdRf = (rf: number | null) => (!ok(rf) ? null : rf < 1 ? 'sables propres' : rf < 2 ? 'sables limoneux' : rf < 4 ? 'limons' : rf < 8 ? 'argiles' : 'sols organiques / tourbes')
export const gdEmPl = (r: number | null) => (!ok(r) ? null : r < 8 ? 'inférieur à la plage normalement consolidée (8 à 15)' : r <= 15 ? 'normalement consolidé (8 à 15)' : 'surconsolidé ou altéré (> 15)')

/** EM / pLM (fiche NF P 94-261) : nature et état du terrain d'après le rapport module / pression limite (brute) */
export const gdEmPlBrut = (r: number | null) => (!ok(r) ? null : r < 5 ? 'sols remaniés, décomprimés ou fontis (< 5 à 7)' : r < 8 ? 'sables et graves lâches, forte compressibilité (5 à 8)' : r <= 12 ? 'argiles normalement consolidées (8 à 16)' : r <= 16 ? 'argiles normalement consolidées (8 à 16) ou sables et graves compacts (> 12)' : 'argiles surconsolidées ou craies saines (> 16)')
/** Seuils de la fiche pour une zone décomprimée (cloche de fontis remblayée, poche de dissolution) : pLM < 0,3 MPa et EM/pLM < 5 */
export const PL_DECOMP = 0.3, EMPL_DECOMP = 5

export const GD_VARS: Record<string, { l: string; u: string }> = { pl: { l: 'p*LM', u: 'MPa' }, qc: { l: 'qc (CPT)', u: 'MPa' }, qd: { l: 'qd (DP)', u: 'MPa' }, N: { l: 'NSPT', u: 'coups' }, EM: { l: 'EM', u: 'MPa' } }
export const GD_CAT: Record<string, string> = { coh: 'Argiles / limons (sols cohérents)', limon: 'Limons', gran: 'Sables / graves (sols granulaires)', craie: 'Craie', marne: 'Marnes', rem: 'Remblais' }
type K = Record<string, [number, number]>
const GD_REL: { A: string; B: string; k: K; note?: Record<string, string>; multi?: Record<string, [string, number, number][]> }[] = [
  { A: 'qc', B: 'pl', k: { coh: [2.5, 3.5], limon: [3, 4], gran: [5, 8], craie: [3, 5] }, note: { gran: "jusqu'à 10 dans les sables denses" } },
  { A: 'qd', B: 'pl', k: { coh: [2.5, 4], gran: [5, 8], rem: [3, 6] } },
  { A: 'N', B: 'pl', k: { coh: [15, 20], gran: [15, 25], marne: [12, 12] } },
  { A: 'EM', B: 'N', k: { coh: [0.8, 1.2], gran: [0.7, 1.0] } },
  { A: 'qd', B: 'N', k: { coh: [0.3, 0.4], gran: [0.4, 0.5] } },
  { A: 'qc', B: 'N', k: { coh: [0.15, 0.25] }, multi: { gran: [['sables fins', 0.35, 0.45], ['sables grossiers', 0.5, 0.6]] } },
]
export interface Corr { to: string; lo: number; hi: number; nt: string; rel: string }
const f2 = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
export function gdCorr(src: string, val: number, cat: string): Corr[] {
  const out: Corr[] = []
  const keys = cat === 'limon' ? ['limon', 'coh'] : [cat]
  GD_REL.forEach((r) => {
    let m: [[number, number], string] | null = null
    for (const c of keys) if (r.k[c]) { m = [r.k[c], c]; break }
    const lines: [number, number, string][] = m ? [[m[0][0], m[0][1], r.note?.[m[1]] || '']] : r.multi?.[cat] ? r.multi[cat].map((x) => [x[1], x[2], x[0]] as [number, number, string]) : []
    lines.forEach(([lo, hi, nt]) => {
      const rel = `${GD_VARS[r.A].l} / ${GD_VARS[r.B].l} ≈ ${f2(lo)}${hi !== lo ? ' à ' + f2(hi) : ''}`
      if (src === r.B) out.push({ to: r.A, lo: val * lo, hi: val * hi, nt, rel })
      else if (src === r.A && lo > 0) out.push({ to: r.B, lo: val / hi, hi: val / lo, nt, rel })
    })
  })
  return out
}

export interface EssaiRow { sd: string; essai: string; z: number; fam: string | null; v: number; u: string; l: string; cls: string | null; extra: string }
const retained = (p: Project, sd: Sondage) => depOf(p).essais.filter((e) => e.sd === sd.id && e.statut === 'retenu').sort((a, b) => a.z - b.z)

/** Classement des essais retenus selon les grilles du guide */
export function gdProjet(p: Project, dflt: string): EssaiRow[] {
  useEngineFor(p)
  const rows: EssaiRow[] = []
  const add = (sd: Sondage, essai: string, z: number, fam: string | null, v: number, grid: string, extra = '') => {
    const g = (fam && GD_GRID[grid][fam]) || GD_GRID[grid].all
    rows.push({ sd: sd.name, essai, z, fam, v, u: GD_GRID[grid].u, l: GD_GRID[grid].l, cls: g ? gdCls(g, v) : null, extra })
  }
  p.sondages.forEach((sd) => {
    const es = retained(p, sd)
    es.forEach((e) => {
      const R = computeEssai(p, e)
      const fam = gdFam(layerAt(p, sd, e.z)?.name ?? '', dflt)
      if (e.key === 'pressio' && ok(R.out.Pl) && ok(R.out.p0)) {
        const pl = R.out.Pl, pn = plNet(R.out) ?? R.out.Pl - R.out.p0, pf = pfNet(R.out), ex: string[] = []
        if (ok(R.out.EM) && pl > 0) ex.push(`EM/pLM = ${f2(R.out.EM / pl)} : ${gdEmPlBrut(R.out.EM / pl)}${pl < PL_DECOMP && R.out.EM / pl < EMPL_DECOMP ? ' ⚠ zone décomprimée possible' : ''}`)
        if (ok(R.out.EM) && pn > 0) ex.push(`EM/p*LM = ${f2(R.out.EM / pn)} : ${gdEmPl(R.out.EM / pn)}`)
        if (pf !== null && pf > 0) ex.push(`p*LM/p*fM = ${f2(pn / pf)}${pn / pf >= 1.7 && pn / pf <= 2.0 ? '' : ' (usuel 1,7 à 2,0)'}`)
        add(sd, 'Pressiomètre (pLM)', e.z, fam, pl, 'pmt', ex.join(' · '))
      }
      if (e.key === 'spt' && ok(R.out.N)) {
        const n60 = ok(e.par.er) ? engine.n60Of(e, R.out.N) : R.out.N
        add(sd, 'SPT', e.z, fam === 'sable' || fam === 'argile' ? fam : null, n60, 'spt', ok(e.par.er) ? 'N60' : 'N brut (ER non renseigné)')
      }
    })
    ;(['cpt', 'pdg'] as const).forEach((k) =>
      sd.strata.forEach((st) => {
        const nm = p.layers.find((l) => l.id === st.layerId)?.name ?? ''
        const fam = gdFam(nm, dflt)
        const vals: number[] = [], fs: number[] = []
        es.filter((e) => e.key === k).forEach((e) => (computeEssai(p, e).rows ?? []).forEach((r) => {
          if ((r.z as number) >= st.top && (r.z as number) < st.base) {
            const v = k === 'cpt' ? r.qc : r.qd
            if (ok(v)) vals.push(v)
            if (k === 'cpt' && ok(r.fs) && ok(r.qc) && r.qc > 0) fs.push((r.fs / r.qc) * 100)
          }
        }))
        if (!vals.length) return
        if (k === 'cpt') add(sd, 'CPT (moyenne couche)', st.top, fam === 'sable' || fam === 'argile' ? fam : null, mean(vals), 'cpt', (nm || 'couche') + (fs.length ? ` · Rf ≈ ${f2(mean(fs))} % : ${gdRf(mean(fs))}` : ''))
        else add(sd, 'DP (moyenne couche)', st.top, 'all', mean(vals), 'dp', `${nm || 'couche'} · ${f2(st.top)} → ${f2(st.base)} m`)
      }),
    )
  })
  return rows
}

export interface LayerRow { sd: string; top: number; base: number; nm: string; fam: string | null; essai: string; txt: string; n: number; v: string }
/** Interprétation par couche : fourchette de classes du guide */
export function gdCouches(p: Project, dflt: string): LayerRow[] {
  useEngineFor(p)
  const out: LayerRow[] = []
  const pct = (a: number[], q: number) => { const v = a.slice().sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))] }
  p.sondages.forEach((sd) =>
    [...sd.strata].sort((a, b) => a.top - b.top).forEach((st) => {
      const nm = p.layers.find((l) => l.id === st.layerId)?.name ?? ''
      const fam = gdFam(nm, dflt)
      const es: Essai[] = retained(p, sd).filter((e) => e.z >= st.top && e.z < st.base)
      const add = (essai: string, vals: number[], grid: string) => {
        const gr = grid === 'dp' ? GD_GRID.dp.all : fam ? GD_GRID[grid][fam] : null
        if (!vals.length || !gr) return
        const prof = vals.length > 8
        const lo = prof ? pct(vals, 0.1) : Math.min(...vals), hi = prof ? pct(vals, 0.9) : Math.max(...vals)
        const a = gdCls(gr, lo), b = gdCls(gr, hi)
        const fmt = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: x < 10 ? 2 : 1 })
        out.push({ sd: sd.name, top: st.top, base: st.base, nm, fam, essai, txt: (grid === 'dp' ? '' : (fam ? GD_FAM[fam] : '') + ' : ') + (a === b ? a : a + ' à ' + b), n: vals.length, v: fmt(lo) + (hi !== lo ? ' à ' + fmt(hi) : '') + ' ' + GD_GRID[grid].u })
      }
      add('Pressiomètre (pLM)', es.filter((e) => e.key === 'pressio').map((e) => computeEssai(p, e).out.Pl).filter(ok) as number[], 'pmt')
      add('SPT (N60)', es.filter((e) => e.key === 'spt').map((e) => engine.n60Of(e, computeEssai(p, e).out.N)).filter(ok) as number[], 'spt')
      ;(['cpt', 'pdg'] as const).forEach((k) => {
        const v: number[] = []
        es.filter((e) => e.key === k).forEach((e) => (computeEssai(p, e).rows ?? []).forEach((r) => { const x = k === 'cpt' ? r.qc : r.qd; if ((r.z as number) >= st.top && (r.z as number) < st.base && ok(x)) v.push(x) }))
        add(k === 'cpt' ? 'CPT (qc)' : 'DP (qd)', v, k === 'cpt' ? 'cpt' : 'dp')
      })
    }),
  )
  return out
}

/* ---------- Contrôle croisé in situ / laboratoire (fiche QA/QC, partie 3) ---------- */
const GD_QCPL: Record<string, [number, number, string]> = { argile: [2.5, 3.5, 'argiles'], limon: [3, 4, 'limons'], sable: [5, 8, "sables (jusqu'à 10 si denses)"], craie: [3, 5, 'craie'] }
const qcPlFam = (name: string) => (/limon|silt|loess/.test(name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? 'limon' : gdFam(name))
export interface CrossLine { label: string; n?: number; val: string; cv?: number | null; text: string; warn: boolean }
export interface CrossGroup { name: string; lines: CrossLine[] }
export function controleCroise(p: Project): CrossGroup[] {
  useEngineFor(p)
  const f = (v: number, d = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: d })
  const cv = (a: number[]) => { const m = mean(a); const s = Math.sqrt(a.reduce((t, v) => t + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); return { m, n: a.length, cv: m ? (s / Math.abs(m)) * 100 : null } }
  const groups: Record<string, { Pl: number[]; EM: number[]; qc: number[]; rows: { sd: string; q?: number; qc?: number; pl?: number; n60?: number | null; cuR?: number }[] }> = {}
  p.sondages.forEach((sd) => sd.strata.forEach((st) => {
    const name = p.layers.find((l) => l.id === st.layerId)?.name ?? '(couche ?)'
    const g = (groups[name] ||= { Pl: [], EM: [], qc: [], rows: [] })
    const es = retained(p, sd).filter((e) => e.z >= st.top && e.z <= st.base)
    const pl: number[] = [], em: number[] = [], n60: number[] = [], cu: number[] = [], qcs: number[] = []
    es.forEach((e) => {
      const R = computeEssai(p, e)
      if (e.key === 'pressio') { { const n = plNet(R.out, R.p0); if (n !== null && n > 0) pl.push(n) } if (ok(R.out.EM)) em.push(R.out.EM) }
      if (e.key === 'spt' && ok(R.out.N)) { const v = engine.n60Of(e, R.out.N); if (ok(v)) n60.push(v) }
      if (e.key === 'triax' && ok(R.out.cu)) cu.push(R.out.cu)
      if (e.key === 'cpt') (R.rows ?? []).forEach((r) => { if ((r.z as number) >= st.top && (r.z as number) <= st.base && ok(r.qc)) qcs.push(r.qc) })
    })
    g.Pl.push(...pl); g.EM.push(...em); g.qc.push(...qcs)
    if (pl.length && qcs.length) g.rows.push({ sd: sd.name, q: mean(qcs) / mean(pl), qc: mean(qcs), pl: mean(pl), n60: n60.length ? mean(n60) : null })
    if (pl.length && cu.length) g.rows.push({ sd: sd.name, cuR: mean(cu) / ((mean(pl) * 1000) / 5.5) })
  }))
  return Object.entries(groups).map(([name, g]) => {
    const lines: CrossLine[] = []
    ;([['Pl*', g.Pl, 'MPa'], ['EM', g.EM, 'MPa'], ['qc', g.qc, 'MPa']] as const).forEach(([l, a, u]) => {
      if (a.length < 2) return
      const c = cv(a)
      lines.push({ label: l, n: c.n, val: `${f(c.m)} ${u}`, cv: c.cv, text: (c.cv ?? 0) > 40 ? 'CV > 40 % : subdiviser la couche' : (c.cv ?? 0) > 30 ? 'CV > 30 % : dispersion élevée' : 'OK', warn: (c.cv ?? 0) > 30 })
    })
    g.rows.forEach((r) => {
      if (r.q !== undefined) {
        const fq = GD_QCPL[qcPlFam(name) ?? '']
        const rng = fq ? `${fq[2]} : ${f(fq[0], 1)} à ${f(fq[1], 1)}` : ''
        const high = fq ? r.q > (qcPlFam(name) === 'sable' ? 10 : fq[1]) : false
        const low = fq ? r.q < fq[0] : false
        lines.push({ label: `${r.sd} : qc / p*LM`, val: f(r.q, 1), text: fq ? (low ? `sous la plage du guide (${rng})` : high ? `au-dessus de la plage du guide (${rng})` : `dans la plage du guide (${rng})`) : 'attendu 2,5 à 3,5 (argiles) ; 3 à 4 (limons) ; 3 à 5 (craie) ; 5 à 8 (sables)', warn: low || high })
        if ((r.pl as number) < 0.5 && ((r.qc as number) >= 4 || (r.n60 != null && r.n60 >= 10))) lines.push({ label: `${r.sd} : sable lâche`, val: '', text: `Pl* < 0,5 MPa mais qc = ${f(r.qc as number, 1)} MPa${r.n60 != null ? `, N60 = ${f(r.n60, 0)}` : ''} (attendu qc < 4, N60 < 10)`, warn: true })
      } else lines.push({ label: `${r.sd} : cu labo / (Pl*/5,5)`, val: f(r.cuR as number), text: (r.cuR as number) < 0.7 ? 'cu labo nettement < cu in situ : échantillon remanié ?' : 'ordre de grandeur cohérent (≈ 1)', warn: (r.cuR as number) < 0.7 })
    })
    return { name, lines }
  }).filter((g) => g.lines.length)
}


/* ---------- lecture « guide ISO 22476 » d'une série de valeurs (synthèses, profils, modèle géotechnique) ---------- */
/** Paramètre du catalogue → grille du guide : pLM (pressiomètre), qc (CPT), N60 (SPT), qd (pénétromètre dynamique) */
const GD_PARAM: Record<string, { grid: string; essai: string }> = {
  'pressio.Pl': { grid: 'pmt', essai: 'pLM' }, 'cpt.qc': { grid: 'cpt', essai: 'qc' }, 'spt.N60': { grid: 'spt', essai: 'N60' }, 'pdg.qdu': { grid: 'dp', essai: 'qd' },
}
const pctl = (a: number[], q: number) => { const v = a.slice().sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))] }
export interface GuideRead { txt: string; essai: string; n: number; rng: string }
/** Fourchette de classes du guide pour des valeurs d'un paramètre (10e–90e centile au-delà de 8 valeurs, sinon min–max) ; la grille est choisie d'après le nom de la couche */
export function gdLire(test: string, pid: string, vals: number[], layerName: string, dflt = 'argile'): GuideRead | null {
  const d = GD_PARAM[`${test}.${pid}`]
  const v = vals.filter(ok)
  if (!d || !v.length) return null
  const fam = gdFam(layerName, dflt)
  const gr = d.grid === 'dp' ? GD_GRID.dp.all : fam ? GD_GRID[d.grid][fam] ?? null : null
  if (!gr) return null
  const prof = v.length > 8
  const lo = prof ? pctl(v, 0.1) : Math.min(...v), hi = prof ? pctl(v, 0.9) : Math.max(...v)
  const a = gdCls(gr, lo), b = gdCls(gr, hi)
  const fmt = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: x < 10 ? 2 : 1 })
  return { essai: d.essai, n: v.length, rng: fmt(lo) + (hi !== lo ? ' à ' + fmt(hi) : '') + ' ' + GD_GRID[d.grid].u, txt: (d.grid === 'dp' ? '' : (fam ? GD_FAM[fam] : '') + ' : ') + (a === b ? a : a + ' à ' + b) }
}

/**
 * Interprétation du guide par couche (nom en minuscules) ou par formation (`by: 'formation'`, formation à défaut le nom)
 * sur une liste de sondages : valeurs regroupées entre sondages ; le rapport EM / pLM est calculé sondage par sondage
 * et donné en plage (min à max) avec la classe de chaque sondage.
 */
export function gdSynthese(p: Project, list: Sondage[], dflt = 'argile', opt?: { by?: 'couche' | 'formation' }): Map<string, string[]> {
  useEngineFor(p)
  const vals = new Map<string, Record<string, number[]>>(), parSd = new Map<string, Map<string, Record<string, number[]>>>()
  const lname = new Map<string, string>()
  for (const sd of list) {
    const st = [...sd.strata].sort((a, b) => a.top - b.top)
    st.forEach((t, i) => {
      const L = p.layers.find((l) => l.id === t.layerId), nm = (opt?.by === 'formation' ? L?.form?.trim() || L?.name : L?.name) ?? ''
      const key = nm.trim().toLowerCase(); lname.set(key, nm)
      const rec = vals.get(key) ?? {}
      const sm = parSd.get(key) ?? new Map<string, Record<string, number[]>>(); parSd.set(key, sm)
      const rs = sm.get(sd.id) ?? {}; sm.set(sd.id, rs)
      for (const id of Object.keys(GD_PARAM).concat('pressio.EM', 'pressio.Pls')) {
        const [test, pid] = id.split('.')
        const P = paramsOf(test).find((q) => q.id === pid)
        if (!P) continue
        for (const r of sd.data[test] ?? []) {
          if (r.z < t.top - 1e-9 || (r.z >= t.base && i < st.length - 1) || r.z > t.base + 1e-9) continue
          const v = pv(test, P, r, { proj: p, sd })
          if (ok(v) && v > 0) { (rec[id] ??= []).push(v as number); (rs[id] ??= []).push(v as number) }
        }
      }
      vals.set(key, rec)
    })
  }
  const out = new Map<string, string[]>()
  vals.forEach((rec, key) => {
    const nm = lname.get(key) ?? '', lines: string[] = []
    for (const id of Object.keys(GD_PARAM)) {
      const [test, pid] = id.split('.')
      const g = gdLire(test, pid, rec[id] ?? [], nm, dflt)
      if (g) lines.push(`Guide ISO 22476, ${g.essai} = ${g.rng} (n = ${g.n}) : ${g.txt}`)
    }
    // EM / pLM : un rapport par sondage (moyenne harmonique de EM / moyenne de pLM), puis plage et classes sur les sondages
    const rap = (em?: number[], pl?: number[]) => (em?.length && pl?.length ? em.length / em.reduce((s, x) => s + 1 / x, 0) / (pl.reduce((s, x) => s + x, 0) / pl.length) : null)
    const fr = (r: number) => r.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
    const brut: string[] = [], net: string[] = []
    parSd.get(key)?.forEach((rs) => {
      const rb = rap(rs['pressio.EM'], rs['pressio.Pl']), rn = rap(rs['pressio.EM'], rs['pressio.Pls'])
      if (rb != null) brut.push(`Guide ISO 22476, EM / pLM ≈ ${fr(rb)} : ${gdEmPlBrut(rb)}`)
      if (rn != null) net.push(`Guide ISO 22476, EM / p*LM ≈ ${fr(rn)} : ${gdEmPl(rn)}`)
    })
    lines.push(...fusionLignes(brut, 'sondages'), ...fusionLignes(net, 'sondages'))
    if (lines.length) out.set(key, lines)
  })
  return out
}
