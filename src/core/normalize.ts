import { DATA_KEYS, TEST } from './catalog'
import { ok, uid } from './geocore'
import { normalizeDep } from './raw/api'
import type { Layer, Project, Row, Sondage } from './types'
import { EAU_TYPES, type EssaiEau } from './eau'

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v))

export function cleanRow(k: string, r: Record<string, unknown>, cols: string[]): Row {
  const o: Record<string, number | null> = {}
  for (const key of ['z', ...cols]) o[key] = num(r?.[key])
  void k
  return o as Row
}

export const blankProject = (): Project => ({
  name: 'Nouveau projet', profiles: [{ id: 'P0', name: 'Profil général' }], layers: [], sondages: [], activeId: null,
  ngf: false, crs: 'local', geo: {}, par: {}, gprof: {}, gniv: {},
})

/** Valide et nettoie un projet importé (format de l'application d'origine ou format courant). Retourne null si invalide. */
export function normalizeProject(s: any): Project | null {
  const colsOf = (k: string) => TEST[k].cols.map((c) => c.k)
  if (!s || !Array.isArray(s.sondages)) return null
  const pf = (Array.isArray(s.profiles) ? s.profiles : [])
    .filter((q: any) => q && typeof q === 'object')
    .map((q: any) => ({ id: String(q.id || uid('P')), name: String(q.name || 'Profil').slice(0, 60) }))
  if (!pf.length) pf.push({ id: 'P0', name: 'Profil général' })

  const layers: Layer[] = (Array.isArray(s.layers) ? s.layers : []).map((l: any) => ({
    id: l.id || uid('L'),
    name: String(l.name || 'Couche'),
    ...(typeof l.litho === 'string' && l.litho.trim() ? { litho: l.litho.trim() } : {}),
    ...(typeof l.form === 'string' && l.form.trim() ? { form: l.form.trim().slice(0, 120) } : {}),
    color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#cccccc',
    prof: pf.some((q: any) => q.id === l.prof) ? l.prof : pf[0].id,
    ...(num(l.gam) !== null && +l.gam >= 5 && +l.gam <= 30 ? { gam: +l.gam } : {}),
    ...(num(l.k0) !== null && +l.k0 > 0 && +l.k0 <= 3 ? { k0: +l.k0 } : {}),
    ...(num(l.c) !== null && +l.c >= 0 ? { c: +l.c } : {}),
    ...(num(l.phi) !== null && +l.phi >= 0 && +l.phi < 60 ? { phi: +l.phi } : {}),
    ...(num(l.cu) !== null && +l.cu >= 0 ? { cu: +l.cu } : {}),
    ...(num(l.top) !== null && +l.top >= 0 ? { top: +l.top } : {}),
    ...(num(l.base) !== null && +l.base > 0 ? { base: +l.base } : {}),
    ...(typeof l.desc === 'string' && l.desc ? { desc: l.desc } : {}),
    ...(typeof l.com === 'string' && l.com ? { com: l.com } : {}),
    ...(num(l.alpha) !== null && +l.alpha > 0 && +l.alpha <= 2 ? { alpha: +l.alpha } : {}),
  }))
  if (!layers.length && s.sondages.length) layers.push({ id: uid('L'), name: 'Couche 1', color: '#d8c36a', prof: pf[0].id })

  const sondages: Sondage[] = s.sondages.map((sd: any) => {
    const strata = (Array.isArray(sd.strata) ? sd.strata : []).map((t: any) => ({
      id: t.id || uid('T'),
      layerId: layers.some((l) => l.id === t.layerId) ? t.layerId : layers[0].id,
      top: ok(+t.top) ? +t.top : 0,
      base: ok(+t.base) ? +t.base : 0,
    }))
    const data: Record<string, Row[]> = {}
    const src = sd.data && typeof sd.data === 'object' && !Array.isArray(sd.data) ? sd.data : sd
    for (const k of DATA_KEYS) {
      const rows = (Array.isArray(src[k]) ? src[k] : []).map((r: any) => cleanRow(k, r, colsOf(k))).filter((r: Row) => ok(r.z))
      rows.sort((a: Row, b: Row) => a.z - b.z)
      if (rows.length) data[k] = rows
    }
    const o: Sondage = { id: sd.id || uid('S'), name: String(sd.name || 'SP'), strata, data }
    for (const k of ['x', 'y', 'zt', 'nappe', 'px', 'py', 'lat', 'lon'] as const) if (sd[k] !== null && sd[k] !== undefined && sd[k] !== '' && ok(+sd[k])) o[k] = +sd[k]
    if (sd.grp != null && String(sd.grp).trim()) o.grp = String(sd.grp).trim()
    if (sd.nappeDate) o.nappeDate = String(sd.nappeDate)
    if (sd.equip && typeof sd.equip === 'object') {
      const zz = (a: any) => ok(+a?.z0) && ok(+a?.z1) && +a.z1 > +a.z0
      const tubes = (Array.isArray(sd.equip.tubes) ? sd.equip.tubes : []).filter(zz).map((t: any) => ({ t: ['plein', 'crepine', 'tete'].includes(t.t) ? t.t : 'plein', z0: +t.z0, z1: +t.z1, ...(t.d ? { d: String(t.d) } : {}) }))
      const fills = (Array.isArray(sd.equip.fills) ? sd.equip.fills : []).filter(zz).map((f: any) => ({ m: ['ciment', 'bentonite', 'sable', 'deblais'].includes(f.m) ? f.m : f.m === 'gravier' ? 'sable' : 'ciment', z0: +f.z0, z1: +f.z1 }))
      const eau = (Array.isArray(sd.equip.eau) ? sd.equip.eau : []).filter((v: any) => ok(+v?.z)).map((v: any) => ({ z: +v.z, ...(v.date ? { date: String(v.date).slice(0, 10) } : {}) }))
      if (tubes.length || fills.length || eau.length) o.equip = { tubes, fills, eau, capot: ['bouche', 'affleurant'].includes(sd.equip.capot) ? sd.equip.capot : 'aucun', fond: sd.equip.fond !== false }
    }
    if (sd.meta && typeof sd.meta === 'object') { const m: Record<string, string> = {}; Object.entries(sd.meta).forEach(([k, v]) => { if (typeof v === 'string' && v.trim()) m[k] = v }); if (Object.keys(m).length) o.meta = m }
    if (typeof sd.sym === 'string' && sd.sym) o.sym = sd.sym
    if (sd.outil && typeof sd.outil === 'object' && sd.outil.k) o.outil = { k: String(sd.outil.k), d: String(sd.outil.d ?? '') }
    return o
  })

  const par: Project['par'] = {}
  if (s.par && typeof s.par === 'object') {
    ;(['gw', 'k0', 'a', 'er', 'nkt', 'M', 'H', 'A', 'Mp', 'gam'] as const).forEach((k) => {
      const v = +s.par[k]
      if (s.par[k] !== null && s.par[k] !== '' && Number.isFinite(v) && v > 0) par[k] = v
    })
    if (s.par.p0auto) par.p0auto = true
  }
  const gniv: Record<string, number> = {}
  if (s.gniv && typeof s.gniv === 'object') Object.keys(s.gniv).forEach((g) => { if (s.gniv[g] !== null && s.gniv[g] !== '' && Number.isFinite(+s.gniv[g])) gniv[g] = +s.gniv[g] })
  const gprof: Record<string, string> = {}
  if (s.gprof && typeof s.gprof === 'object') Object.keys(s.gprof).forEach((g) => { if (pf.some((q: any) => q.id === s.gprof[g])) gprof[g] = s.gprof[g] })

  const geo: Record<string, number> = {}
  if (s.geo && typeof s.geo === 'object') ['lat', 'lon', 'az'].forEach((k) => { if (s.geo[k] !== null && s.geo[k] !== '' && Number.isFinite(+s.geo[k])) geo[k] = +s.geo[k] })

  const activeId = sondages.some((x) => x.id === s.activeId) ? s.activeId : sondages[0]?.id ?? null
  const proj: Project = {
    name: String(s.name || 'Projet'), profiles: pf, layers, sondages, activeId, ngf: !!s.ngf,
    crs: typeof s.crs === 'string' ? s.crs : 'local', geo, par, gprof, gniv,
  }
  const pi = s.planImg, pt = (q: any) => q && ['px', 'py', 'x', 'y'].every((k) => Number.isFinite(+q[k]))
  if (pi && typeof pi.src === 'string' && pi.src.startsWith('data:image/') && pt(pi.a) && pt(pi.b)) proj.planImg = { name: String(pi.name || 'Plan'), src: pi.src, w: +pi.w || 1, h: +pi.h || 1, a: { px: +pi.a.px, py: +pi.a.py, x: +pi.a.x, y: +pi.a.y }, b: { px: +pi.b.px, py: +pi.b.py, x: +pi.b.x, y: +pi.b.y }, ...(Array.isArray(pi.pts) && pi.pts.length >= 2 && pi.pts.every(pt) ? { pts: pi.pts.map((q: any) => ({ px: +q.px, py: +q.py, x: +q.x, y: +q.y })) } : {}) }
  const rp = s.refPlan
  if (rp && typeof rp === 'object' && (typeof rp.prevus === 'string' || typeof rp.annules === 'string')) proj.refPlan = { prevus: String(rp.prevus ?? ''), annules: String(rp.annules ?? '') }
  if (typeof s.dossier === 'string' && s.dossier.trim()) proj.dossier = s.dossier.trim()
  const tr = normTerrass(s.terrass); if (tr) proj.terrass = tr
  if (Array.isArray(s.emprises)) {
    const em = s.emprises.filter((e: any) => e && Array.isArray(e.pts) && e.pts.length >= 3 && e.pts.every((q: any) => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1])))
      .map((e: any) => ({ id: String(e.id || Math.random().toString(36).slice(2, 9)), grp: String(e.grp ?? ''), pts: e.pts.map((q: any) => [+q[0], +q[1]] as [number, number]) }))
    if (em.length) proj.emprises = em
  }
  if (typeof s.adresse === 'string' && s.adresse.trim()) {
    proj.adresse = s.adresse.trim()
    const g = s.adresseGeo
    if (g && Number.isFinite(+g.lon) && Number.isFinite(+g.lat)) proj.adresseGeo = { label: String(g.label ?? ''), context: String(g.context ?? ''), lon: +g.lon, lat: +g.lat, insee: String(g.insee ?? ''), commune: String(g.commune ?? '') }
  }
  const gc = s.geolCharm
  if (gc && Array.isArray(gc.forms) && Array.isArray(gc.polys) && Array.isArray(gc.centre)) proj.geolCharm = {
    nom: String(gc.nom ?? ''), date: String(gc.date ?? ''), centre: [+gc.centre[0], +gc.centre[1]], rayon: +gc.rayon || 3000,
    forms: gc.forms.map((f: any) => ({ code: +f.code || 0, notation: String(f.notation ?? ''), descr: String(f.descr ?? ''), rgb: /^#[0-9a-f]{6}$/i.test(f.rgb) ? f.rgb : '#cccccc' })),
    polys: gc.polys.filter((p: any) => p && Number.isInteger(p.f) && p.f >= 0 && p.f < gc.forms.length && Array.isArray(p.bb) && Array.isArray(p.rings))
      .map((p: any) => ({ f: p.f, bb: p.bb.map(Number) as [number, number, number, number], rings: p.rings.map((r: any) => (Array.isArray(r) ? r.map(Number) : [])) })),
  }
  if (Array.isArray(s.formations)) {
    const fo = s.formations.filter((f: any) => f && typeof f.name === 'string' && f.name.trim()).map((f: any) => ({ name: f.name.trim().slice(0, 120),
      ...(typeof f.desc === 'string' && f.desc ? { desc: f.desc } : {}), ...(typeof f.com === 'string' && f.com ? { com: f.com } : {}), ...(num(f.alpha) !== null && +f.alpha > 0 && +f.alpha <= 2 ? { alpha: +f.alpha } : {}), ...(/^#[0-9a-f]{6}$/i.test(f.color) ? { color: f.color } : {}) }))
    if (fo.length) proj.formations = fo
  }
  const eau = normEau(s.eau, new Set(sondages.map((x) => x.id))); if (eau.length) proj.eau = eau
  if (s.depouillement && typeof s.depouillement === 'object') proj.depouillement = normalizeDep(s.depouillement, new Set(sondages.map((x) => x.id)))
  return proj
}

/** Export au format de l'application d'origine (réimportable) : essais à plat sur le sondage */
export function toLegacyJson(p: Project) {
  return {
    app: 'GéoDépouillement', version: 2, name: p.name, profiles: p.profiles, layers: p.layers,
    sondages: p.sondages.map(({ data, ...sd }) => ({ ...sd, ...data })),
    activeId: p.activeId, ngf: p.ngf, crs: p.crs, geo: p.geo, par: p.par, gprof: p.gprof, gniv: p.gniv, fv: 2,
    ...(p.planImg ? { planImg: p.planImg } : {}),
    ...(p.refPlan ? { refPlan: p.refPlan } : {}),
    ...(p.dossier ? { dossier: p.dossier } : {}),
    ...(p.terrass && p.terrass.plats.length ? { terrass: p.terrass } : {}),
    ...(p.emprises && p.emprises.length ? { emprises: p.emprises } : {}),
    ...(p.geolCharm ? { geolCharm: p.geolCharm } : {}),
    ...(p.adresse ? { adresse: p.adresse, ...(p.adresseGeo ? { adresseGeo: p.adresseGeo } : {}) } : {}),
    ...(p.eau && p.eau.length ? { eau: p.eau } : {}),
    ...(p.depouillement ? { depouillement: p.depouillement } : {}),
  }
}

/** Essais d'eau lus d'un fichier : types connus, relevés numériques, rattachement à un sondage existant */
function normEau(t: unknown, ids: Set<string>): EssaiEau[] {
  if (!Array.isArray(t)) return []
  const nb = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null)
  const pairs = (a: unknown) => (Array.isArray(a) ? a.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => [nb(p[0]) ?? NaN, nb(p[1]) ?? NaN] as [number, number]).filter((p) => isFinite(p[0])) : [])
  const win = (w: unknown) => (Array.isArray(w) && nb(w[0]) !== null && nb(w[1]) !== null ? [w[0], w[1]] as [number, number] : null)
  const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
  return t.filter((e) => e && typeof e === 'object' && EAU_TYPES.some((q) => q.type === (e as EssaiEau).type)).map((x) => {
    const e = x as Record<string, any>
    const g: Record<string, number | null> = {}
    if (e.g && typeof e.g === 'object') Object.entries(e.g).forEach(([k, v]) => { g[k] = nb(v) })
    const opt: Record<string, string> = {}
    if (e.opt && typeof e.opt === 'object') Object.entries(e.opt).forEach(([k, v]) => { if (typeof v === 'string') opt[k] = v })
    const rep = e.rep && typeof e.rep === 'object' && typeof e.rep.sd === 'string' && typeof e.rep.key === 'string' && nb(e.rep.z) !== null && nb(e.rep.v) !== null ? { sd: e.rep.sd, key: e.rep.key, z: e.rep.z, v: e.rep.v } : null
    const o: EssaiEau = { id: typeof e.id === 'string' && e.id ? e.id : uid('E'), type: e.type, sdId: typeof e.sdId === 'string' && ids.has(e.sdId) ? e.sdId : null, g, opt, pts: pairs(e.pts), report: e.report !== false, rep }
    if (Array.isArray(e.pts2)) o.pts2 = pairs(e.pts2)
    if (Array.isArray(e.rel)) o.rel = e.rel.filter((r: any) => r && typeof r.date === 'string').map((r: any) => ({ date: r.date.slice(0, 10), v: nb(r.v) }))
    const w = win(e.win); if (w) o.win = w
    const w2 = win(e.win2); if (w2) o.win2 = w2
    for (const k of ['sdNom', 'nom', 'date', 'operateur', 'lith', 'remarque'] as const) { const v = txt(e[k]); if (v) o[k] = v }
    if (nb(e.kRef) !== null) o.kRef = e.kRef
    if (Array.isArray(e.imp)) { const imp = e.imp.filter((v: unknown) => typeof v === 'string' && v.trim()); if (imp.length) o.imp = imp }
    return o
  })
}

/** Terrassements lus d'un fichier : champs contrôlés, plateformes sans identifiant écartées */
function normTerrass(t: unknown): Project['terrass'] | undefined {
  if (!t || typeof t !== 'object') return undefined
  const o = t as { plats?: unknown; forc?: unknown; purge?: unknown }
  const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null)
  const plats = (Array.isArray(o.plats) ? o.plats : []).filter((q) => q && typeof q === 'object' && typeof (q as { id?: unknown }).id === 'string').map((q) => {
    const r = q as Record<string, unknown>, surf = num(r.surf)
    const ancH = num(r.ancH)
    return { id: String(r.id), nom: String(r.nom ?? ''), grp: String(r.grp ?? ''), zFini: num(r.zFini), ep: num(r.ep) ?? 0, ...(surf !== null ? { surf } : {}), ...(typeof r.ancLayer === 'string' && r.ancLayer ? { ancLayer: r.ancLayer } : {}), ...(ancH !== null ? { ancH } : {}), ...(num(r.etages) !== null && (num(r.etages) as number) >= 0 ? { etages: Math.round(num(r.etages) as number) } : {}), ...(num(r.hEt) !== null && (num(r.hEt) as number) > 0 ? { hEt: num(r.hEt) as number } : {}), ...(r.toit === 'pans' || r.toit === 'terrasse' ? { toit: r.toit as 'pans' | 'terrasse' } : {}), ...(num(r.ss) !== null && (num(r.ss) as number) > 0 ? { ss: Math.round(num(r.ss) as number) } : {}), ...(num(r.hSS) !== null && (num(r.hSS) as number) > 0 ? { hSS: num(r.hSS) as number } : {}), ...(r.bord === 'paroi' ? { bord: 'paroi' as const } : {}) }
  })
  if (!plats.length) return undefined
  const forc: Record<string, string> = {}
  if (o.forc && typeof o.forc === 'object') Object.entries(o.forc as Record<string, unknown>).forEach(([k, v]) => { if (typeof v === 'string') forc[k] = v })
  const purge = Array.isArray(o.purge) ? o.purge.filter((x): x is string => typeof x === 'string') : undefined
  const a = o as { anc?: { layerId?: unknown; h?: unknown }; assise?: unknown; hMax?: unknown }
  const anc = a.anc && typeof a.anc.layerId === 'string' && a.anc.layerId ? { layerId: a.anc.layerId, h: num(a.anc.h) ?? 0.3 } : undefined
  const assise: Record<string, number> = {}
  if (a.assise && typeof a.assise === 'object') Object.entries(a.assise as Record<string, unknown>).forEach(([k, v]) => { const z = num(v); if (z !== null) assise[k] = z })
  const hMax = num(a.hMax), hSem = num((o as { hSem?: unknown }).hSem)
  const b = o as { nappeProj?: unknown; talus?: unknown; blind?: unknown; reemploi?: unknown; foison?: unknown; plMin?: unknown }, nappeProj = num(b.nappeProj), talus = num(b.talus), talusV = num((o as { talusV?: unknown }).talusV), fTalus = num((o as { fTalus?: unknown }).fTalus), blind = num(b.blind), foison = num(b.foison), plMin = num(b.plMin)
  const reemploi = Array.isArray(b.reemploi) ? b.reemploi.filter((x): x is string => typeof x === 'string') : undefined
  return { plats, forc, ...(purge ? { purge } : {}), ...(anc ? { anc } : {}), ...(Object.keys(assise).length ? { assise } : {}), ...(hMax !== null ? { hMax } : {}), ...(hSem !== null && hSem > 0 ? { hSem } : {}), ...(nappeProj !== null ? { nappeProj } : {}), ...(talus !== null && talus > 0 ? { talus } : {}), ...(talusV !== null && talusV > 0 ? { talusV } : {}), ...(fTalus !== null && fTalus > 0 ? { fTalus } : {}), ...(blind !== null && blind > 0 ? { blind } : {}), ...(reemploi ? { reemploi } : {}), ...(foison !== null && foison > 0 ? { foison } : {}), ...(plMin !== null && plMin > 0 ? { plMin } : {}) }
}
