/**
 * Lecteurs et plans d'import portés de l'ancien moteur (relevés d'appareils, enregistreur de forage MWD, .lim/.bor, CSV, archives, PV de laboratoire).
 * Les résultats attendus (dossier __fixtures__/import/golden) ont été produits par l'ancien moteur HTML sur ces mêmes fichiers : le port doit les reproduire à l'identique.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { blankProject } from '../normalize'
import type { Project } from '../types'
import { applyDevPlan, buildDevPlan, ctxOf, defaultDevForm, prepareDeviceImport, summarizePlan } from './devImport'
import { expandArchives, lonLatToCrs, parseForageCsv, parseForageTxt, parsePressioTxt, parseReleves, readDeviceBytes, readNc, rowFromVals, unzipLim, type DeviceItem, type RawFile } from './devices'
import { gtrOf } from '@/features/raw/gtr'
import { normalizeProject } from '../normalize'
import { depOf, labVizOf } from './api'
import { applyLabPlan, buildLabPlan, defaultLabForm, labCandidates, parseLabPV, prepareLabImport, pvZ, summarizeLabPlan } from './labPv'

const FX = join(__dirname, '__fixtures__/import')
const golden = (n: string) => JSON.parse(readFileSync(join(FX, 'golden', n), 'utf8'))
const J = (x: unknown) => JSON.parse(JSON.stringify(x))
const files = (sub: string): RawFile[] => {
  const p = join(FX, sub)
  let names: string[]
  try { names = readdirSync(p).map((n) => join(sub, n)) } catch { names = [sub] }
  return names.map((n) => ({ name: n.split(/[\\/]/).pop()!, bytes: new Uint8Array(readFileSync(join(FX, n))) }))
}
const proj = (crs = 'local'): Project => ({ ...blankProject(), crs })

async function readAll(fl: RawFile[]) {
  const x = await expandArchives(fl), res: any[] = []
  for (const g of x.files) { try { res.push({ n: g.name, r: await readDeviceBytes(g.bytes, g.name) }) } catch (e: any) { res.push({ n: g.name, err: String(e.message) }) } }
  return res
}
async function doImport(p: Project, fl: RawFile[]) {
  const x = await expandArchives(fl), items: DeviceItem[] = [], bad: string[] = []
  for (const f of x.files) { const it = await readDeviceBytes(f.bytes, f.name); if (it) items.push(it); else bad.push(f.name) }
  const prep = prepareDeviceImport(items, bad, ctxOf(p))
  if ('error' in prep) throw new Error(prep.error)
  const res = applyDevPlan(p, prep.model, defaultDevForm(prep.model))
  return { project: { ...p, sondages: res.sondages, depouillement: { ...(p.depouillement as any), essais: res.essais, sondes: res.sondes } } as Project, res, model: prep.model }
}
const snap = (p: Project) => ({ sondages: p.sondages, essais: (p.depouillement as any).essais, sondes: (p.depouillement as any).sondes })
/** Forme comparable : identifiants et dates de modification retirés, références par nom */
function norm(s: any) {
  const sdn = new Map<string, string>(s.sondages.map((x: any) => [x.id, x.name])), son = new Map<string, string>(s.sondes.map((x: any, i: number) => [x.id, 'S' + i]))
  const strip = (o: any) => { const c = J(o); delete c.id; delete c.maj; return c }
  return {
    sondages: s.sondages.map((x: any) => ({ name: x.name, lat: x.lat, lon: x.lon, x: x.x, y: x.y, zt: x.zt, meta: x.meta })),
    sondes: s.sondes.map(strip),
    essais: s.essais.map((e: any) => ({ ...strip(e), sd: sdn.get(e.sd), sonde: e.sonde ? son.get(e.sonde) : e.sonde })),
  }
}

describe('lecteurs de fichiers d\'appareils', () => {
  it('CSV de l\'enregistreur MWD : en-tête, GPS en DMS, colonnes, étalonnages', async () => {
    const [m] = files('mwd').filter((f) => f.name.endsWith('10_28_15 - SD11.csv'))
    const it = parseForageCsv(new TextDecoder().decode(m.bytes), m.name)
    expect(it).toMatchObject({ kind: 'forage', sd: 'SD11', main: true, csv: true, cal: '', date: '20/05/2026 10:28', ts: 202605201028, proj: 'TEA260049' })
    expect(it.info).toMatchObject({ machine: 'EMCI1237', debut: '2026-05-20T10:28:15', fin: '2026-05-20T11:52:43', longueur: 30.99 })
    expect(it.lat).toBeCloseTo(49 + 29 / 60 + 0.4417 / 3600, 6)
    expect(it.lon).toBeCloseTo(1 + 0 / 60 + 29.3971 / 3600, 6)
    expect(it.rows[0]).toMatchObject({ z: 0.01, VIA: 281, PI: 0.48, PO: 5.13, PR: 4.44, CR: 2.88 })
    const tc = files('mwd').find((f) => f.name.endsWith('SD11TC.csv'))!, tf = files('mwd').find((f) => f.name.endsWith('SD11TF.csv'))!
    expect(parseForageCsv(new TextDecoder().decode(tc.bytes), tc.name)).toMatchObject({ sd: 'SD11', cal: 'd', main: false })
    expect(parseForageCsv(new TextDecoder().decode(tf.bytes), tf.name)).toMatchObject({ sd: 'SD11', cal: 'f', main: false })
  })
  it('latitude / longitude : hémisphères S, W, O et signe –', () => {
    const csv = (lat: string, lon: string) => `;;;Temps;Profondeur (m);Vitesse déplacement (m/h);Pression injection (bar);Pression outil (bar);Pression retenue (bar);Couple (bar)\nLatitude;${lat};;t;0,1;1;1;1;1;1\nLongitude;${lon};;t;0,2;1;1;1;1;1\nSondage;A;;t;0,3;1;1;1;1;1\n`
    const a = parseForageCsv(csv(`10°30'00,0"S`, `20°15'00,0"W`), 'x.csv'), b = parseForageCsv(csv(`-10°30'00,0''`, `20°15'00,0"O`), 'x.csv')
    expect([a.lat, a.lon]).toEqual([-10.5, -20.25]); expect([b.lat, b.lon]).toEqual([-10.5, -20.25])
  })
  it('enregistreur .txt (ancien format)', () => {
    const t = parseForageTxt('Projet X\nSD1\nDate : 12/03/2026 09 h 05\n0,10\t150\t\t3,2\t4,1\t5,5\n0,20\t160\t\t3,3\t4,2\t5,6\n', 'a.txt')
    expect(t).toMatchObject({ kind: 'forage', proj: 'Projet X', sd: 'SD1', ts: 202603120905 })
    expect(t.rows).toEqual([{ z: 0.1, VIA: 150, PO: 3.2, CR: 5.5, PI: 4.1 }, { z: 0.2, VIA: 160, PO: 3.3, CR: 5.6, PI: 4.2 }])
  })
  it('pressiomètre .txt : essais et étalonnages', () => {
    const p = parsePressioTxt(readFileSync(join(FX, 'pressio1.txt'), 'utf8'), 'pressio1.txt')
    expect(p.sd).toBe('SPT1'); expect(p.tests.map((t) => t.z)).toEqual([3, 6]); expect(p.cals.map((c) => c.type)).toEqual(['T', 'A'])
    expect(p.tests[0]).toMatchObject({ date: '02/06/2026', serial: 'S777', hc: 0.7, tubeCode: 'TF 60' }); expect(p.tests[0].rows).toHaveLength(8)
  })
  it('.bor / .lim (zip + NetCDF) : sections et paliers', async () => {
    const it = (await Promise.all(files('bor').map((f) => readDeviceBytes(f.bytes, f.name)))) as any[]
    expect(it.map((x) => x.sect)).toEqual(['volume_loss', 'volume_loss', 'pressure_loss', 'ground', 'ground', 'ground', 'ground'])
    expect(it[0]).toMatchObject({ kind: 'lim', serial: '55013', ref: 'TEA260295', date: '2026-09-10' }); expect(it[0].rows).toHaveLength(3); expect(it[1].rows).toHaveLength(14)
    expect(it[3]).toMatchObject({ ref: 'SP2', zt: 1 })
    const z = await unzipLim(files('bor')[0].bytes); expect(Object.keys(z).sort()).toEqual(['data.nc', 'description.xml'])
    const nc = readNc(z['data.nc']); expect(nc.PR60).toHaveLength(3)
    expect(() => readNc(new Uint8Array([1, 2, 3, 4, 5]))).toThrow('NetCDF')
  })
  it('CSV de relevés pressiométriques : 3 à 8 colonnes', () => {
    expect(rowFromVals([0.7, 23, 25])).toEqual({ p: 0.7, v15: null, v30: 23, v60: 25 })
    expect(rowFromVals([0.7, 20, 23, 25])).toEqual({ p: 0.7, v15: 20, v30: 23, v60: 25 })
    expect(rowFromVals([1, 2, 3, 4, 5, 6, 7, 8])).toMatchObject({ pr1: 1, p: 4, v1: 5, v60: 8 })
    expect(rowFromVals([1, 2])).toBeNull()
    const r = parseReleves(readFileSync(join(FX, 'releves_exemple.csv'), 'utf8'))
    expect(r.groups.map((g) => g.name)).toEqual(['SPX', 'SPX', 'SP13']); expect(r.n).toBeGreaterThan(8)
  })
  it('archives .zip : dépliées, .lsv ignorés, doublons écartés', async () => {
    const x = await expandArchives(files('archive.zip'))
    expect(x).toMatchObject({ nz: 1, lsv: 1, dup: 1 })
    expect(x.files.map((f) => f.name).sort()).toEqual(['2026-05-20T09_59_30 - SD11TC.csv', '2026-05-20T10_28_15 - SD11.csv', '2026-05-20T10_55_00 - SD11.csv', '2026-05-20T11_54_26 - SD11TF.csv'])
  })
  it('conversion GPS → Lambert-93, CC et WGS84', () => {
    const [x, y] = lonLatToCrs('lambert93', 2.3522, 48.8566)!
    expect(x).toBeCloseTo(652469, -1); expect(y).toBeCloseTo(6862035, -1)
    expect(lonLatToCrs('wgs84', 1, 2)).toEqual([1, 2]); expect(lonLatToCrs('local', 1, 2)).toBeNull(); expect(lonLatToCrs('cc49', 2.35, 48.85)).toHaveLength(2)
  })
  for (const [sub, g] of [['mwd', 'g_read_mwd.json'], ['bor', 'g_read_bor.json'], ['pressio1.txt', 'g_read_txt.json'], ['releves_exemple.csv', 'g_read_csv.json'], ['archive.zip', 'g_read_zip.json']] as const)
    it(`lecture identique à l'ancien moteur : ${sub}`, async () => { expect(J(await readAll(files(sub)))).toEqual(golden(g)) })
})

describe('import d\'appareils : plan et application', () => {
  it('forage MWD : reprise fusionnée, étalonnages, GPS et en-tête repris ; réimport identique', async () => {
    const a = await doImport(proj('lambert93'), files('mwd'))
    expect(norm(snap(a.project))).toEqual(norm(golden('g_imp_mwd.json')))
    expect(a.model.joined).toHaveLength(1); expect(a.model.vides).toEqual(['2026-06-01T11_04_08 - SP1TC.csv'])
    expect(a.res.rep).toMatchObject({ new: 1, etal: 2, forage: 1, meta: 1, pos: 1, alt: 0 })
    const e = (a.project.depouillement as any).essais[0]; expect(e.brut).toHaveLength(240); expect(Object.keys(e.etal)).toEqual(['d', 'f'])
    const b = await doImport(a.project, files('mwd'))
    expect(norm(snap(b.project))).toEqual(norm(golden('g_imp_mwd2.json')))
    expect(b.res.rep).toMatchObject({ new: 0, rep: 1 })
  })
  it('même résultat depuis l\'archive .zip', async () => {
    const a = await doImport(proj('lambert93'), files('archive.zip'))
    expect(norm(snap(a.project))).toEqual(norm(golden('g_imp_zip.json')))
  })
  it('repère local : position GPS conservée mais non convertie', async () => {
    const a = await doImport(proj('local'), files('mwd'))
    expect(a.res.rep).toMatchObject({ pos: 0 }); expect(a.res.rep.loc).toBeGreaterThan(0); expect(a.project.sondages[0]).toMatchObject({ lat: expect.any(Number), lon: expect.any(Number) }); expect(a.project.sondages[0].x).toBeUndefined()
  })
  it('PRESSIOLIM .bor : sondes créées, calibrage et perte de pression, essais en place', async () => {
    const a = await doImport(proj(), files('bor'))
    expect(norm(snap(a.project))).toEqual(norm(golden('g_imp_bor.json')))
    expect(a.res.rep.new).toBe(4)
  })
  it('pressiomètre .txt + CSV ; réimport avec bornes manuelles conservées ou remises en automatique', async () => {
    const a = await doImport(proj(), [...files('pressio1.txt'), ...files('releves_exemple.csv')])
    expect(norm(snap(a.project))).toEqual(norm(golden('g_imp_txt.json')))
    const pj: any = J(a.project), es = pj.depouillement.essais.filter((e: any) => e.key === 'pressio')
    es[0].bornes = { auto: false, i1: 2, i2: 6, pf: null }; es[1].bornes = { auto: false, i1: 1, i2: 5, pf: null }; es[1].brut[0].p += 0.01; es[0].statut = 'retenu'; es[0].com = 'ma note'
    const plan = buildDevPlan(a.model, defaultDevForm(a.model), ctxOf(pj))
    expect(summarizePlan(plan, ctxOf(pj))).toMatchObject({ nNew: 0, keep: 1 })
    const b = await doImport(pj, [...files('pressio1.txt'), ...files('releves_exemple.csv')])
    expect(norm(snap(b.project))).toEqual(norm(golden('g_imp_txt2.json')))
    expect(b.res.rep).toMatchObject({ keep: 1, reset: 1 })
  })
  it('sondage inconnu avec création décochée : ignoré', async () => {
    const x = await expandArchives(files('releves_exemple.csv')), it = await readDeviceBytes(x.files[0].bytes, x.files[0].name)
    const prep = prepareDeviceImport([it!], [], ctxOf(proj())) as any
    const plan = buildDevPlan(prep.model, { ...defaultDevForm(prep.model), cr: false }, ctxOf(proj()))
    expect(plan.every((en: any) => en.status === 'ign')).toBe(true); expect(summarizePlan(plan, ctxOf(proj())).canImport).toBe(false)
  })
  it('forage .txt « SPx TC AT / TC ST » : étalonnages rattachés au sondage, début / fin par sondage', async () => {
    const txt = (sd: string, hm: string, n: number) => ['TEA250285-001', sd, `Date : 26/11/2026 ${hm}`, 'Volume injecté : 0.0 l', 'GPS :\tNC\taucun récepteur connecté', '', '', '', "Profondeur\tVitesse d'avancement\tVibration\tPression de poussée\tPression d'injection\tCouple de rotation\tPression de retenue\tVitesse de rotation\tDébit d'injection\tChangement de tige\tReprise\tCommentaire\tPhoto", 'm\t( m/h )\t( g )\t( bar )\t( bar )\t( bar )\t( bar )\t( tr/mn )\t( l/h )\t( horodatage )\t( horodatage )\t( texte )\t( fichier )']
      .concat(Array.from({ length: n }, (_, i) => `${((i + 1) / 100).toFixed(2)}\t300\t0\t69\t1\t64\t12\t0\t0\t\t\t\t`)).join('\r\n')
    const fl: RawFile[] = [['SP6 TC AT', '13 h 59'], ['SP6 TC ST', '14 h 01'], ['SP7 TC AT', '10 h 57'], ['SP7 TC ST', '10 h 59']].map(([sd, hm]) => ({ name: `FORAGE _ ${sd}.txt`, bytes: new TextEncoder().encode(txt(sd, hm, 190)) }))
    const items = (await Promise.all(fl.map((f) => readDeviceBytes(f.bytes, f.name)))) as any[]
    expect(items.map((i) => [i.sd, i.cal])).toEqual([['SP6', 'd'], ['SP6', 'f'], ['SP7', 'd'], ['SP7', 'f']])
    const prep = prepareDeviceImport(items, [], ctxOf(proj())) as any
    expect(prep.model.G.map((g: any) => [g.name, g.role])).toEqual([['SP6', 'd'], ['SP6', 'f'], ['SP7', 'd'], ['SP7', 'f']])
    // sans suffixe reconnu : le plus récent des enregistrements courts de CHAQUE sondage est la fin
    const brut = items.map((i, k) => ({ ...i, fname: `f${k}.txt`, cal: undefined }))
    const p2 = prepareDeviceImport(brut, [], ctxOf(proj())) as any
    expect(p2.model.G.map((g: any) => g.role)).toEqual(['d', 'f', 'd', 'f'])
  })
  it('formats non reconnus et enregistrement vide : message d\'erreur', () => {
    expect(prepareDeviceImport([], ['x.bin'], ctxOf(proj()))).toEqual({ error: 'Format non reconnu : x.bin.' })
  })
})

describe('PV de laboratoire (PDF)', () => {
  const pages = (n: string) => JSON.parse(readFileSync(join(FX, 'pv', n + '.json'), 'utf8')).pages
  for (const n of ['atterberg-retrait', 'synthetique']) {
    it(`lecture et essais proposés identiques à l'ancien moteur : ${n}`, () => {
      const pv = parseLabPV(pages(n), n + '.pdf')
      expect(J({ pv, cands: pv.samples.map((s) => ({ z: pvZ(s.h), c: labCandidates(s, proj()) })) })).toEqual(golden(`g_pv_${n}.json`))
    })
  }
  it('limites d\'Atterberg + retrait + teneur en eau : essais créés, réimport = remplacement', () => {
    const p0 = proj(), pv = parseLabPV(pages('atterberg-retrait'), 'pv.pdf'), M = prepareLabImport([pv], [], p0)
    expect(M.G[0].cand.map((c) => c.key)).toEqual(['atterberg', 'w']); expect(M.G[0].z).toBe(1.55)
    const a = applyLabPlan(p0, M, defaultLabForm(M))
    expect(a).toMatchObject({ new: 2, rep: 0, sd: ['RF2'] }); expect(a.essais.map((e) => e.key)).toEqual(['atterberg', 'w']); expect(a.essais[0].com).toContain('Import PV pv.pdf · dossier D0001')
    const pa = { ...p0, sondages: a.sondages, depouillement: { essais: a.essais, sondes: a.sondes } } as Project
    const b = applyLabPlan(pa, M, defaultLabForm(M)); expect(b).toMatchObject({ new: 0, rep: 2 })
    expect(b.essais).toHaveLength(2)
  })
  it('granulométrie, VBS, boîte : plan, profondeur absente, exclusion reprise du PV', () => {
    const p0 = proj(), pv = parseLabPV(pages('synthetique'), 's.pdf'), M = prepareLabImport([pv], [], p0)
    expect(pv.unk).toEqual(['page 6 : Page de garde'])
    expect(M.G.map((g) => g.cand.map((c) => c.key))).toEqual([['granulo', 'w'], ['boite'], ['boite']])
    const F = defaultLabForm(M)
    let plan = buildLabPlan(M, F, p0)
    expect(summarizeLabPlan(plan)).toMatchObject({ nNew: 4, nIgn: 0 }); expect(plan[3].cks.some((k: any) => k.mm)).toBe(true)
    plan = buildLabPlan(M, { ...F, exc_2: true }, p0)
    expect(plan[3].brut.filter((r: any) => r.excl)).toHaveLength(1); expect(plan[3].cks.some((k: any) => k.mm)).toBe(false)
    plan = buildLabPlan(M, { ...F, z_0: '' }, p0)
    expect(plan.filter((en: any) => en.status === 'ign' && en.cks[0]?.l === 'err')).toHaveLength(2)
    plan = buildLabPlan(M, { ...F, cr: false }, p0)
    expect(summarizeLabPlan(plan).n).toBe(0)
  })
  it('valeurs imprimées dans le PV : conservées, prioritaires sur le calcul, transmises à la classification GTR', () => {
    const p0 = proj(), pv = parseLabPV(pages('synthetique'), 's.pdf'), M = prepareLabImport([pv], [], p0)
    const a = applyLabPlan(p0, M, defaultLabForm(M))
    const gra = a.essais.find((e) => e.key === 'granulo')!, bo = a.essais.filter((e) => e.key === 'boite')
    expect(gra.par).toMatchObject({ dmax: 80, clsPv: 'A2 h' }); expect(gra.pvLu).toMatchObject({ ip: 18, wn: 12.4 })
    expect(bo[0].ovr).toEqual({ phi: 31 }) // φ' du PV (31°) retenu, même si le calcul en est proche : le calcul ne sert que pour ce que le PV ne donne pas
    expect(bo[1].ovr).toEqual({ c: 5, phi: 28.81 }) // c' et φ' du PV retenus (le calcul sur 3 éprouvettes donne c' = 16,7 kPa)
    const pa = { ...p0, sondages: a.sondages, depouillement: { essais: a.essais, sondes: a.sondes } } as Project
    const G = gtrOf(pa, gra)!
    expect(G).toMatchObject({ dmax: 80, ip: 18 })
    const b = applyLabPlan(pa, M, defaultLabForm(M)); expect(b).toMatchObject({ new: 0, rep: 4 })
    expect(b.essais.filter((e) => e.key === 'boite')[1].ovr).toEqual({ c: 5, phi: 28.81 })
  })
  it('le schéma de granulométrie affiche les valeurs du PV (Dmax, Cu, classe) à la place du calcul', () => {
    const P = normalizeProject(JSON.parse(readFileSync('public/demo-project.json', 'utf8')))!
    const e = depOf(P).essais.find((x) => x.key === 'granulo')!
    const txt = (v: any) => String(v.g)
    expect(txt(labVizOf(P, e))).not.toContain('(PV)')
    e.par.dmax = 50; e.par.clsPv = 'G2'; e.pvLu = { cu: 42.5, cc: 1.7 }
    const t = txt(labVizOf(P, e)!)
    expect(t).toContain('Dmax 50 mm (PV)'); expect(t).toContain('Cu 42.5 (PV)'.replace('.', ',')); expect(t).toContain('1,70'); expect(t).toContain('>G2<')
  })
})
