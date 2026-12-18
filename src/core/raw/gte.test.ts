/**
 * Export texte Jean Lutz « ComplexExport_GTE » (ASP5.txt, TEA250285 Saint-Étienne-du-Rouvray), encodé en UTF-16 comme l'original :
 * les 5 parties du fichier doivent être lues (en-tête, lithologie, outil et tiges, paramètres de forage, bilan pressiométrique).
 */
import { describe, expect, it } from 'vitest'
import { blankProject } from '../normalize'
import type { Project } from '../types'
import { engine } from './api'
import { applyDevPlan, ctxOf, defaultDevForm, prepareDeviceImport } from './devImport'
import { readDeviceBytes, type ForageFile } from './devices'
import { decodeAuto, parseGte } from './gte'
import { parseCoupeGte } from '@/lib/coupes'

const MWD_H = "Profondeur\tVitesse d'avancement\tPression de poussée\tPression d'injection\tVitesse de rotation\tCouple de rotation\tPression de retenue\tAvance lente\tTemps\tProfondeur brute\tPoids sur le terrain\t"
const ASP5 = [
  'ComplexExport_GTE', '',
  'File_name=X:\\9_Dessin_Depouillement\\LUTZ\\datagte\\TEA25\\TEA250285 - SAINT ETIENNE DU ROUVRAY\\ASP5.epf',
  'Export_date=vendredi 18 décembre 2026', 'Autor=DOMJEI\\f.seka', 'Modified_by=DOMJEI\\f.seka', '',
  '[ENTETE]', 'Chantier=RUE NATHALIE LE MEL 76800 SAINT ETIENNE DU ROUVRAY', '', 'Contrat=TEA250285', 'Sondage=SP5', 'Date_debut=19/11/2025', 'Heure_debut=13:13:00', 'Heure_fin=10:04:00',
  'X=1562101,015', 'Y=9133631,002', 'Cote_NGF=23,2 NGF', 'Profondeur_debut=0', 'Profondeur_fin=8,25', 'Angle=', 'Machine=EMCI1237',
  'Information0=HABITAT 76', 'Information1=Construction de 10 logements individuelles', 'Information2=', 'Information3=', 'Information4=', 'Information5=', '',
  '[LITHOLOGIE]', 'Titre=Description lithologique', 'Prof1=0', 'Prof2=0.4', 'Texte="Sable fin brun"', 'Prof1=0.4', 'Prof2=4.5', 'Texte="Sable fin à silex"', 'Prof1=4.5', 'Prof2=8.25', 'Texte="Craie beige marron"', '',
  '[COLONNE]', 'Titre=Outil', 'Prof1=0', 'Prof2=8.25', 'Texte=Tarière ∅ 63 mm', '',
  'Ajout tiges : \t', '0 m\t', '1,6 m - Longueur = 1,6 m\t', '3,13 m - Longueur = 1,53 m\t', '3,4 m - Longueur = 0,27 m\t', '4,32 m - Longueur = 0,92 m\t', '5,53 m - Longueur = 1,21 m\t', '6,23 m - Longueur = 0,7 m\t', '8,24 m - Longueur = 2,01 m\t', '',
  '[MESURES]', '', MWD_H, '( m )\t( m/h )\t( bar )\t( bar )\t( tr/min )\t( bar )\t( bar )\t( cm/h )\t( s )\t( cm )\t( bar )\t',
  '0,0100\t437,0000\t2,2096\t0,0000\t0,0000\t2,1791\t2,7468\t43722,0000\t2,7258\t1,0000\t2095,0000\t',
  '0,0200\t518,0000\t45,3649\t0,0000\t0,0000\t10,1082\t5,2494\t51811,0000\t0,0645\t2,0000\t2095,0000\t',
  '0,0300\t540,0000\t43,2468\t0,0000\t0,0000\t10,8468\t6,2444\t54009,0000\t0,0967\t3,0000\t2095,0000\t',
  '8,2400\t24,0000\t18,3303\t0,0000\t0,0000\t172,0473\t22,7374\t2357,0000\t2,8372\t824,0000\t2115,0000\t',
  '8,2500\t24,0000\t18,3303\t0,0000\t0,0000\t172,0473\t22,7374\t2357,0000\t2,8372\t825,0000\t2115,0000\t', '',
  'Profondeur\tEm\tPf\tPl\tPf*\tPl*\tsigma_hs\tP0\t', 'm\tMPa\tMPa\tMPa\tMPa\tMPa\tMPa\tMPa\t',
  '1,0000\t22,3120\t1,0410\t1,3450\t1,0320\t1,3360\t0,0090\t0,0090\t', '2,0000\t8,2450\t1,0470\t1,4440\t1,0290\t1,4260\t0,0180\t0,0180\t',
  '3,0000\t34,2850\t2,2690\t2,9580\t2,2420\t2,9310\t0,0270\t0,0270\t', '4,0000\t6,0160\t0,2210\t0,4340\t0,1850\t0,3980\t0,0360\t0,0360\t',
  '5,0000\t42,4670\t1,3140\t1,6690\t1,2690\t1,6240\t0,0450\t0,0450\t', '6,0000\t10,7410\t0,9810\t1,3520\t0,9270\t1,2980\t0,0540\t0,0540\t',
  '7,0000\t71,9030\t2,6380\t3,1410\t2,5750\t3,0780\t0,0630\t0,0630\t', '',
].join('\r\n')
/** UTF-16 LE avec BOM, comme les exports du logiciel */
const utf16 = (s: string) => { const u = new Uint8Array(2 + s.length * 2); u[0] = 0xff; u[1] = 0xfe; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); u[2 + 2 * i] = c & 255; u[3 + 2 * i] = c >> 8 } return u }

describe('export Jean Lutz ComplexExport_GTE (ASP5.txt)', () => {
  const g = parseGte(decodeAuto(utf16(ASP5)))
  it('1. en-tête : sondage, chantier, contrat, dates (fin le lendemain), X / Y / cote, profondeur, machine, informations', () => {
    expect(g).toMatchObject({ sondage: 'SP5', chantier: 'RUE NATHALIE LE MEL 76800 SAINT ETIENNE DU ROUVRAY', contrat: 'TEA250285', machine: 'EMCI1237',
      debut: '2025-11-19T13:13:00', fin: '2025-11-20T10:04:00', x: 1562101.015, y: 9133631.002, zt: 23.2, zfin: 8.25, infos: ['HABITAT 76', 'Construction de 10 logements individuelles'] })
  })
  it('2. lithologie : 3 couches', () => {
    expect(g.strata).toEqual([{ top: 0, base: 0.4, litho: 'Sable fin brun' }, { top: 0.4, base: 4.5, litho: 'Sable fin à silex' }, { top: 4.5, base: 8.25, litho: 'Craie beige marron' }])
  })
  it('3. outil et ajouts de tiges', () => {
    expect(g.outil).toBe('Tarière ∅ 63 mm')
    expect(g.tiges).toEqual([1.6, 3.13, 3.4, 4.32, 5.53, 6.23, 8.24])
  })
  it('4. paramètres de forage : colonnes lues par leur nom (poussée, injection, couple, retenue)', () => {
    expect(g.rows).toHaveLength(5)
    expect(g.rows[1]).toEqual({ z: 0.02, VIA: 518, PO: 45.3649, PI: 0, CR: 10.1082, PR: 5.2494 })
    expect(g.rows[4]).toEqual({ z: 8.25, VIA: 24, PO: 18.3303, PI: 0, CR: 172.0473, PR: 22.7374 })
  })
  it('5. bilan pressiométrique : 7 essais, Pl* et Pf* conservés', () => {
    expect(g.bilan).toHaveLength(7)
    expect(g.bilan[3]).toEqual({ z: 4, EM: 6.016, Pf: 0.221, Pl: 0.434, Pfs: 0.185, Pls: 0.398 })
    expect(g.bilan.map((b) => b.z)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('import des coupes : strates, X / Y / Z, outil et en-tête des coupes imprimables', () => {
    const r = parseCoupeGte(decodeAuto(utf16(ASP5)))
    expect(r).toHaveLength(3)
    expect(r[0]).toMatchObject({ sondage: 'SP5', x: 1562101.015, y: 9133631.002, zt: 23.2, outil: { k: 'tariere', d: '63' },
      meta: { machine: 'EMCI1237', debut: '2025-11-19T13:13:00', fin: '2025-11-20T10:04:00', chantier: 'RUE NATHALIE LE MEL 76800 SAINT ETIENNE DU ROUVRAY', contrat: 'TEA250285' } })
  })

  it('import d’Essais bruts : fichier UTF-16 reconnu, essai de forage avec tiges, outil et en-tête du sondage, bilan transmis', async () => {
    const it = await readDeviceBytes(utf16(ASP5), 'ASP5.txt') as ForageFile
    expect(it).toMatchObject({ kind: 'forage', sd: 'SP5', proj: 'TEA250285', date: '19/11/2025 13:13', main: true, outil: 'Tarière ∅ 63 mm' })
    expect([it.rows.length, it.tiges?.length, it.bilan?.length]).toEqual([5, 7, 7])
    const p: Project = { ...blankProject(), sondages: [{ id: 'S5', name: 'SP5', strata: [], data: {} }] }
    const prep = prepareDeviceImport([it], [], ctxOf(p))
    if ('error' in prep) throw new Error(prep.error)
    const F = defaultDevForm(prep.model)
    expect(F.ro_f0).toBe('ess') // 8,25 m : un enregistrement principal, pas un étalonnage
    const res = applyDevPlan(p, prep.model, F)
    const e = res.essais.find((x) => x.key === 'forage')!
    expect([e.brut.length, e.tiges]).toEqual([5, [1.6, 3.13, 3.4, 4.32, 5.53, 6.23, 8.24]])
    const sd = res.sondages.find((s) => s.name === 'SP5')!
    expect(sd.outil).toEqual({ k: 'tariere', d: '63' })
    expect(sd.meta).toMatchObject({ machine: 'EMCI1237', debut: '2025-11-19T13:13:00', fin: '2025-11-20T10:04:00', contrat: 'TEA250285' })
    expect(res.bilans).toEqual([{ sondage: 'SP5', rows: it.bilan, fname: 'ASP5.txt' }])
  })

  it('ajouts de tiges : le pic à la reprise d’avance n’est pas un vide franc', () => {
    const rows = Array.from({ length: 300 }, (_, i) => { const z = +(0.01 * (i + 1)).toFixed(2), pic = Math.abs(z - 1.6) <= 0.035; return { z, VIA: pic ? 500 : 60, PO: pic ? 0.1 : 30, CR: pic ? 0.1 : 40, PI: 0, PR: 5 } })
    const ess = (tiges?: number[]) => ({ key: 'forage', par: { cVIAd: 500, cPOd: 0, cCRd: 0 }, brut: rows, ...(tiges ? { tiges } : {}) })
    expect(engine.mwdAnnot(ess(), rows.map((r) => ({ ...r }))).vides).toHaveLength(1)
    const M = engine.mwdAnnot(ess([1.6]), rows.map((r) => ({ ...r })))
    expect([M.vides.length, M.tiges]).toEqual([0, [1.6]])
    // mesures du sondage : drapeau « tige » transmis, qui neutralise l'alerte VIA↑ / CR↓
    const R = engine.rowsGD({ ...ess([1.6]), id: 'f', sd: 'S', statut: 'retenu', z: 0, p0: {}, bornes: {}, calib: {}, com: '' }, 'forage') as Record<string, number>[]
    expect(R.filter((r) => r.tige === 1).map((r) => r.z)).toEqual([1.55, 1.56, 1.57, 1.58, 1.59, 1.6, 1.61, 1.62, 1.63, 1.64, 1.65])
  })

  /** étalonnages à vide de SP2 (ASP2TD.txt, ASP2TF.txt) : en-tête court, position non relevée, ajouts de tiges dans l'en-tête */
  const cal = (nom: string, h: [string, string], rows: string[]) => utf16([
    'ComplexExport_GTE', '', `File_name=X:\\9_Dessin_Depouillement\\LUTZ\\datagte\\TEA25\\TEA250285 - SAINT ETIENNE DU ROUVRAY\\A${nom}.epf`, 'Export_date=vendredi 18 décembre 2026', 'Autor=DOMJEI\\f.seka', 'Modified_by=DOMJEI\\f.seka', '',
    '[ENTETE]', 'Chantier=SAINT ETIENNE DU ROUVRAY', 'Contrat=TEA250285', `Sondage=${nom}`, 'Date_debut=19/11/2025', `Heure_debut=${h[0]}`, `Heure_fin=${h[1]}`,
    'X=E 0° 0,0000', 'Y=N 0° 0,0000', 'Cote_NGF=0', 'Profondeur_debut=0', 'Profondeur_fin=2,46', 'Angle=', 'Machine=EMCI1237',
    'Information0=', 'Information1=', 'Information2=', 'Information3=', 'Information4=', 'Information5=', '', 'Ajout tiges : \t', '0 m\t', '2,45 m - Longueur = 2,45 m\t', '',
    '[MESURES]', '', MWD_H, '( m )\t( m/h )\t( bar )\t( bar )\t( tr/min )\t( bar )\t( bar )\t( cm/h )\t( s )\t( cm )\t( bar )\t', ...rows, ''].join('\r\n'))
  const TD = cal('SP2TD', ['10:38:00', '10:39:00'], [
    '0,0100\t259,0000\t7,1539\t0,0000\t0,0000\t34,3655\t191,2444\t25944,0000\t1,0327\t1,0000\t1942,0000\t',
    '0,1000\t819,0000\t54,8566\t0,0000\t0,0000\t33,4499\t14,2406\t65535,0000\t0,0528\t10,0000\t2256,0000\t',
    '0,1100\t819,0000\t54,8444\t0,0000\t0,0000\t33,4926\t14,3017\t65535,0000\t0,0313\t11,0000\t2256,0000\t',
    '0,1200\t831,0000\t54,8444\t0,0000\t0,0000\t33,4926\t14,3017\t65535,0000\t0,0420\t12,0000\t2256,0000\t',
    '2,4600\t377,0000\t55,8333\t0,0000\t0,0000\t33,8772\t11,4938\t37749,0000\t0,0234\t246,0000\t2055,0000\t'])
  const TF = cal('SP2TF', ['13:04:00', '13:05:00'], [
    '0,0100\t15,0000\t5,4997\t0,0000\t0,0000\t29,9523\t196,2131\t1469,0000\t1,4919\t1,0000\t1887,0000\t',
    '0,1000\t798,0000\t50,4007\t0,0000\t0,0000\t29,9218\t12,3301\t65535,0000\t0,0440\t10,0000\t2235,0000\t',
    '0,1100\t795,0000\t50,4068\t0,0000\t0,0000\t29,9279\t12,3179\t65535,0000\t0,0313\t11,0000\t2235,0000\t',
    '0,1200\t791,0000\t50,4007\t0,0000\t0,0000\t29,9096\t12,3118\t65535,0000\t0,0479\t12,0000\t2235,0000\t',
    '2,4600\t415,0000\t51,8413\t0,0000\t0,0000\t30,4101\t8,7470\t41530,0000\t0,0791\t246,0000\t2058,0000\t'])
  const SP2 = utf16(ASP5.replace('Sondage=SP5', 'Sondage=SP2'))

  it('SP2TD / SP2TF : étalonnages de début et de fin de SP2, position nulle ignorée', async () => {
    const d = await readDeviceBytes(TD, 'ASP2TD.txt') as ForageFile, f = await readDeviceBytes(TF, 'ASP2TF.txt') as ForageFile
    expect([d.sd, d.cal, d.main, f.sd, f.cal, f.main]).toEqual(['SP2', 'd', false, 'SP2', 'f', false])
    expect([d.lat, d.lon, d.alt]).toEqual([null, null, null])
    expect(parseGte(decodeAuto(TD))).toMatchObject({ x: null, y: null, zt: null, lat: null, lon: null })
  })

  it('import groupé SP2 + SP2TD + SP2TF : un essai de forage, étalonnages joints (médianes hors 10 premiers cm)', async () => {
    const items = [await readDeviceBytes(TF, 'ASP2TF.txt'), await readDeviceBytes(SP2, 'ASP2.txt'), await readDeviceBytes(TD, 'ASP2TD.txt')] as ForageFile[]
    const p: Project = { ...blankProject(), sondages: [{ id: 'S2', name: 'SP2', strata: [], data: {} }] }
    const prep = prepareDeviceImport(items, [], ctxOf(p))
    if ('error' in prep) throw new Error(prep.error)
    const F = defaultDevForm(prep.model)
    expect([F.ro_f0, F.ro_f1, F.ro_f2, F.sd_f0, F.sd_f1, F.sd_f2]).toEqual(['f', 'ess', 'd', 'SP2', 'SP2', 'SP2'])
    const res = applyDevPlan(p, prep.model, F)
    expect(res.sondages.map((s) => s.name)).toEqual(['SP2']) // pas de sondage SP2TD ni SP2TF créé
    const es = res.essais.filter((x) => x.key === 'forage')
    expect(es).toHaveLength(1)
    const e = es[0]
    expect([e.brut.length, Object.keys(e.etal).sort(), e.etal.d.rows.length, e.etal.f.rows.length]).toEqual([5, ['d', 'f'], 5, 5])
    expect([e.par.cVIAd, e.par.cPOd, e.par.cCRd, e.par.cVIAf, e.par.cPOf, e.par.cCRf]).toEqual([819, 54.84, 33.49, 791, 50.4, 29.92])
    expect(res.sondages[0].meta?.chantier).toBe('RUE NATHALIE LE MEL 76800 SAINT ETIENNE DU ROUVRAY') // l'en-tête vient du relevé, pas de l'étalonnage
  })
})
