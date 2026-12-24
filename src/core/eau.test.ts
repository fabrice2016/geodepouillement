import { describe, expect, it } from 'vitest'
import { blankEssai, chargeVariable, facteurF, GAMELLES, lefranc, lugeon, mariotte, resultat, syncEauMesures, type EssaiEau } from './eau'
import { readEauBook, readEauBooks, readEauBooksEx, type Book } from './eauImport'
import { normalizeProject, toLegacyJson, blankProject } from './normalize'

const E = (o: Partial<EssaiEau> & { type: EssaiEau['type'] }): EssaiEau => ({ ...blankEssai(o.type, 'e1', null), ...o })

describe('Porchet à niveau variable', () => {
  // EP3 (Forges-les-Eaux) : D = 10 cm, lectures de la fiche, intervalle 20–55 min
  const pts: [number, number][] = [[0, 1], [1, 2], [2, 4], [3, 5], [4, 5], [5, 5], [6, 5], [7, 6], [8, 6], [9, 6], [10, 6], [15, 8], [20, 9], [25, 10], [30, 11], [40, 14], [50, 17], [60, 19]]
  it('reproduit la fiche Excel en lecture directe (au signe près)', () => {
    const r = chargeVariable(E({ type: 'porchet', g: { D: 10, P: 1 }, opt: { forme: 'circ', lecture: 'h' }, pts, win: [20, 55] }))
    expect(r.C).toBeCloseTo(0.025, 10)
    expect(r.kMoy!).toBeCloseTo(-7.2529469723927465e-6, 14)
    expect(r.monte).toBe(true)
  })
  it('lit les profondeurs du niveau d’eau sous le TN (h = P − lecture)', () => {
    const r = chargeVariable(E({ type: 'porchet', g: { D: 10, P: 1 }, opt: { forme: 'circ', lecture: 'prof' }, pts, win: [20, 55] }))
    // intervalle 20 → 25 min : h 91 → 90 cm
    const k25 = (0.025 / 300) * Math.log((0.91 + 0.025) / (0.9 + 0.025))
    expect(r.inter.find((q) => q.t === 25)!.k!).toBeCloseTo(k25, 15)
    expect(r.kMoy!).toBeGreaterThan(1e-6)
    expect(r.warn).toEqual([])
  })
  it('fouille rectangulaire : C = l·L / 2(l + L)', () => {
    const r = chargeVariable(E({ type: 'porchet', g: { l: 40, L: 124, P: 1 }, opt: { forme: 'rect', lecture: 'h' }, pts: [[0, 30], [10, 20]] }))
    expect(r.C).toBeCloseTo((0.4 * 1.24) / (2 * 1.64), 12)
  })
})

describe('k retenu par défaut', () => {
  it('moyenne des k depuis T₀ pour Porchet et Matsuo, essai neuf ou méthode non saisie', () => {
    for (const type of ['porchet', 'matsuo'] as const) {
      expect(blankEssai(type, 'e', null).opt.calc).toBe('t0')
      const e = E({ type, g: { D: 10, l: 0.4, L: 1.2, P: 1 }, opt: { lecture: 'h', tu: 'min', hu: 'cm' }, pts: [[0, 50], [10, 40], [20, 34], [30, 30]] })
      const r = chargeVariable(e)
      expect(r.k!).toBeGreaterThan(0)
      expect(r.k).toBe(r.kMoyT0)
      expect(r.k).not.toBe(r.kMoy)
    }
  })
})

describe('Matsuo', () => {
  it('retrouve k par régression sur une décroissance exponentielle', () => {
    const C = (1.24 * 0.4) / (2 * 1.64), k = 2e-5
    // remplissage, puis h(t) + C = (h0 + C)·exp(−k t / C)
    const pts: [number, number][] = [[0, 0], [10, 0.2]]
    for (let t = 20; t <= 3000; t += 10) pts.push([t, (0.37 + C) * Math.exp((-k * (t - 20)) / C) - C])
    const e = E({ type: 'matsuo', g: { L: 1.24, l: 0.4, P: 0.96 }, opt: {}, pts })
    const r = chargeVariable(e)
    expect(r.win[0]).toBe(20) // départ au maximum
    expect(r.reg!.k).toBeCloseTo(k, 9)
    expect(resultat(e).k).toBeCloseTo(k, 9)
  })
})

describe('Charge constante (tube gradué)', () => {
  it('k = di² / (4DH + D²) × Δh/Δt', () => {
    const r = mariotte(E({ type: 'mariotte', g: { di: 40, D: 100, H: 15 }, pts: [[0, 100], [10, 94], [20, 88]] }))
    const fac = 0.04 ** 2 / (4 * 0.1 * 0.15 + 0.01)
    expect(r.k!).toBeCloseTo(fac * (0.06 / 600), 14)
  })
})

describe('Lefranc à débit constant', () => {
  it('facteur de forme selon L/D', () => {
    expect(facteurF(0.1, 0.1)!).toBeCloseTo(Math.PI * 0.1 * Math.sqrt(5), 12)
    expect(facteurF(2, 0.1)!).toBeCloseTo((2 * Math.PI * 2) / Math.log(40), 12)
    expect(facteurF(0.5, 0.1)!).toBeCloseTo((2 * Math.PI * 0.5) / Math.log(5 + Math.sqrt(26)), 12)
  })
  it('débit par gamelle, régime permanent et descente', () => {
    const e = E({ type: 'lefranc', g: { Ht: 0.5, Hc: 3, D: 100, L: 0.5, gam: 2, bou: 3 },
      pts: [[0, 3.2], [1, 3.0], [2, 2.9], [3, 2.895], [4, 2.893], [5, 2.892]],
      pts2: [[0, 2.892], [1, 2.95], [2, 3.0], [3, 3.04]] })
    const r = lefranc(e)
    expect(r.Q).toBe(GAMELLES[23])
    expect(r.hPerm).toBeCloseTo(0.308, 9)
    expect(r.kPerm!).toBeCloseTo(GAMELLES[23] / (r.F! * 0.308), 14)
    expect(r.ret).toBe('desc')
    expect(r.kDesc!).toBeGreaterThan(0)
  })
})

describe('Lugeon', () => {
  it('UL et régime laminaire', () => {
    // passe 10–15 m, manomètre 1 m, pas de nappe ; Q proportionnel à P effective
    const He = 1 + 12.5, b = 0.0980665
    const pts: [number, number][] = [2, 4, 6, 4, 2].map((p) => [p, 5 * (p + He * b) * 0.5])
    const r = lugeon(E({ type: 'lugeon', g: { z1: 10, z2: 15, hm: 1, pdc: 0 }, pts }))
    expect(r.regime).toBe('laminaire')
    expect(r.UL!).toBeCloseTo(5, 9)
  })
  it('dilatation : UL du palier haut nettement supérieur', () => {
    const pts: [number, number][] = [[2, 10], [4, 18], [8, 60], [4, 19], [2, 10]]
    const r = lugeon(E({ type: 'lugeon', g: { z1: 5, z2: 10, hm: 0 }, pts }))
    expect(r.regime).toMatch(/dilatation/)
  })
})

describe('Report dans les Mesures et sauvegarde', () => {
  it('ajoute puis remplace la valeur reportée, et survit à l’export / réimport', () => {
    const p = blankProject()
    p.sondages.push({ id: 'S1', name: 'EP3', strata: [], data: { nasberg: [{ z: 2, k: 1e-4 }] } })
    const e = E({ type: 'porchet', sdId: 'S1', g: { D: 10, P: 1 }, opt: { forme: 'circ', lecture: 'h' }, pts: [[0, 50], [10, 40], [20, 32]] })
    p.eau = [e]
    syncEauMesures(p)
    expect(p.sondages[0].data.nasberg).toHaveLength(2)
    const k1 = p.sondages[0].data.nasberg.find((r) => r.z === 1)!.k
    expect(k1).toBeGreaterThan(0)
    e.g.D = 20
    syncEauMesures(p)
    expect(p.sondages[0].data.nasberg).toHaveLength(2)
    expect(p.sondages[0].data.nasberg.find((r) => r.z === 1)!.k).not.toBe(k1)
    const q = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))!
    expect(q.eau).toHaveLength(1)
    expect(q.eau![0].pts).toEqual(e.pts)
    syncEauMesures(q)
    expect(q.sondages[0].data.nasberg).toHaveLength(2)
    q.eau![0].report = false
    syncEauMesures(q)
    expect(q.sondages[0].data.nasberg).toEqual([{ z: 2, k: 1e-4 }])
  })
})

describe('Lecture des fiches Excel', () => {
  const sheet = (cells: Record<string, unknown>, ref: string) => ({ '!ref': ref, ...Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, { v }])) })
  it('PV Porchet en forage', () => {
    const b: Book = { SheetNames: ['Essai 1'], Sheets: { 'Essai 1': sheet({
      C2: 'ESSAI PORCHET A NIVEAU VARIABLE EN FORAGE', A5: 'Sondage   ', C5: 'EP3', A7: "Profondeur de l'essai (m)", C7: 1, E9: "Date d'essai", G9: 46090,
      A11: 'Diamètre (cm)', A12: 10, G11: 'Temps de saturation', G12: 10, A14: 'T (min)', B14: "Hauteur d'eau (cm)", D14: 'K (m/s)',
      A15: 0, B15: 1, A16: 1, B16: 2, A17: 2, B17: 4, G14: 'Lithologie', G15: '0,0 - 1,0 m', H15: 'Limons',
      H39: 'Choix intervalle valeurs de K', H41: 1, I41: 2, H43: 'K (m/s)', H44: 7.25e-6,
    }, 'A1:N53') } }
    const e = readEauBook(b)!
    expect(e.type).toBe('porchet')
    expect(e.sdNom).toBe('EP3')
    expect(e.g).toMatchObject({ D: 10, P: 1, sat: 10 })
    expect(e.date).toBe('2026-03-09')
    expect(e.pts).toEqual([[0, 1], [1, 2], [2, 4]])
    expect(e.opt.lecture).toBe('prof')
    expect(e.win).toEqual([1, 2])
    expect(e.kRef).toBe(7.25e-6)
    expect(e.lith).toBe('0,0 - 1,0 m : Limons')
  })
  it('Matsuo avec enregistreur', () => {
    const b: Book = { SheetNames: ['EM05 - Fiche essai', 'EM05 - Données'], Sheets: {
      'EM05 - Fiche essai': sheet({ A8: 'Date :', E8: 46342, A10: 'Sondage     ', E10: 'EM05', B13: 'L = Longueur de la fouille (en m)', J13: 1.24, B14: 'l = Largeur de la fouille (en m)', J14: 0.4, B15: 'P = Profondeur de la fouille / TA (en m)', J15: 0.96, F20: 'Coupe de sol (lithologie)', F21: 'Terre végétale', F22: 'Sable graveleux' }, 'A1:R43'),
      'EM05 - Données': sheet({ A1: 'Date Heure', B1: 'Temps (s)', D1: "Hauteur d'eau par rapport au fond de fouille (m)", B2: 0, D2: 0.001, B3: 10, D3: 0.2, B4: 20, D4: 0.19, B5: 30, D5: 0.18 }, 'A1:H5'),
    } }
    const e = readEauBook(b)!
    expect(e.type).toBe('matsuo')
    expect(e.g).toMatchObject({ L: 1.24, l: 0.4, P: 0.96 })
    expect(e.sdNom).toBe('EM05')
    expect(e.date).toBe('2026-11-16')
    expect(e.lith).toBe('Sable graveleux')
    expect(e.pts).toHaveLength(4)
  })
  it('débit constant NF EN ISO 22282-2', () => {
    const b: Book = { SheetNames: ['Rentrée des données'], Sheets: { 'Rentrée des données': sheet({
      A6: 'Dossier n°', K6: 'Sondage', O6: 'SC1', K7: "Passe d'essai", O7: 'P1', A10: 'Hauteur du tube Ht (m)', G10: 0.5, J10: 'Diamètre de la cavité D (mm)', P10: 100,
      A11: 'Profondeur de la cavité /TN Hc (m)', G11: 3, J11: 'Longueur de la cavité L (m)', P11: 0.5, A12: 'Gamelle IDF utilisée (1 à 7)', G12: 2, A13: 'Bouchon utilisé (1 à 7)', G13: 3,
      A15: 'Injection', E15: 'Descente', A16: 't (min)', C16: 'He (m)', E16: 't (min)', G16: 'He (m)', A17: 0, C17: 3.2, E17: 0, G17: 2.9, A18: 1, C18: 3.0, E18: 0.5, G18: 2.95, A19: 2, E19: 1,
    }, 'A1:AJ52') } }
    const e = readEauBook(b)!
    expect(e.type).toBe('lefranc')
    expect(e.g).toMatchObject({ Ht: 0.5, Hc: 3, D: 100, L: 0.5, gam: 2, bou: 3 })
    expect(e.sdNom).toBe('SC1'); expect(e.nom).toBe('P1')
    expect(e.pts).toEqual([[0, 3.2], [1, 3.0]])
    expect(e.pts2).toEqual([[0, 2.9], [0.5, 2.95]])
  })
})

describe('Matsuo : k compté depuis T₀ (classeur LCH)', () => {
  // décroissance exacte : ln(h + C) = ln(h0 + C) − k/C·t  →  k retrouvé quel que soit [T₁ ; T₂]
  const l = 0.35, L = 1.2, C = (l * L) / (2 * (l + L)), k = 7e-5, h0 = 0.21
  const pts: [number, number][] = [[0, 0.02], [5, 0.15]]
  for (let t = 10; t <= 40; t++) pts.push([t, (h0 + C) * Math.exp((-k / C) * (t - 10) * 60) - C])
  it('moyenne des k depuis T₀ sur [T₁ ; T₂], S/P en m', () => {
    const e = E({ type: 'matsuo', g: { L, l, P: 0.9, T0: 10 }, opt: { calc: 't0', tu: 'min', hu: 'm' }, pts, win: [25, 30] })
    const r = chargeVariable(e)
    expect(r.h0).toBeCloseTo(h0, 9)
    expect(r.kMoyT0! / k).toBeCloseTo(1, 6)
    expect(resultat(e).k! / k).toBeCloseTo(1, 6)
    expect(resultat(e).methode).toMatch(/T₀/)
  })
  it('T₀ par défaut au maximum de h', () => {
    const r = chargeVariable(E({ type: 'matsuo', g: { L, l, P: 0.9 }, opt: { calc: 't0', tu: 'min', hu: 'm' }, pts, win: [25, 30] }))
    expect(r.T0).toBe(10)
  })
  it('lit un classeur multi-essais (tableau des essais + base des relevés)', () => {
    const ws: Record<string, unknown> = { '!ref': 'A1:N20' }
    const put = (a: string, v: unknown) => { ws[a] = { v } }
    ;['n', 'Essai n°', 'Date essai', 'Opérateur', 'Larg. (m)', 'Long. (m)', 'Prof. (m)', 'Remarque', 'durée (min)', 'T0 (min)', 'T1 (min)', 'T2 (min)', 'début (min)', 'fin (min)'].forEach((h, i) => put(String.fromCharCode(65 + i) + '2', h))
    ;[[1, 'Em01', 45925, 'SKH', 0.35, 1.2, 0.9, 'rapide', 81, 1, 2, 3, 9, 90], [2, 'Em02', 45925, 'SKH', 0.4, 1.12, 0.94, '', 86, 0, 1, 2]].forEach((row, j) => row.forEach((v, i) => put(String.fromCharCode(65 + i) + (3 + j), v)))
    put('A8', 'Essai n°'); put('B8', 'Temps (min)'); put('C8', 'H eau (cm)')
    ;[[1, 0, 0.1], [1, 1, 0.2], [1, 2, 0.15], [1, 3, 0.1], [2, 0, 0.3], [2, 1, 0.2], [2, 2, 0.1]].forEach((row, j) => row.forEach((v, i) => put(String.fromCharCode(65 + i) + (9 + j), v)))
    const es = readEauBooks({ SheetNames: ['Données'], Sheets: { 'Données': ws } } as unknown as Book)
    expect(es.map((e) => e.sdNom)).toEqual(['Em01', 'Em02'])
    expect(es[0].g).toMatchObject({ l: 0.35, L: 1.2, P: 0.9, T0: 1, sat: 81 })
    expect(es[0].win).toEqual([2, 3]); expect(es[0].opt).toMatchObject({ calc: 't0', tu: 'min', hu: 'm' })
    expect(es[0].pts).toEqual([[0, 0.1], [1, 0.2], [2, 0.15], [3, 0.1]])
    expect(es[0].date).toBe('2025-09-25'); expect(es[0].g).toMatchObject({ satDeb: 9, satFin: 90 }); expect(es[0].remarque).toBe('rapide')
    expect(es[1].pts.length).toBe(3)
    expect(es[0].imp?.some((m) => /lue en mètres/.test(m))).toBe(true)
    // une ligne sans relevé est signalée, pas écartée en silence
    ws['B5'] = { v: 'Em03' }; ws['A5'] = { v: 3 }; ws['E5'] = { v: 0.4 }
    const x = readEauBooksEx({ SheetNames: ['Données'], Sheets: { 'Données': ws } } as unknown as Book)
    expect(x.essais.length).toBe(2)
    expect(x.ignores).toEqual(['essai Em03 ignoré : aucun relevé dans la base de l’enregistreur'])
  })
  it('signale les choix automatiques et disparaît quand la valeur est saisie', () => {
    const base = { type: 'matsuo' as const, g: { L, l, P: 0.9 }, opt: { tu: 'min', hu: 'm' }, pts }
    const a = resultat(E(base)).auto
    expect(a.some((m) => /Méthode de k non choisie/.test(m))).toBe(true)
    expect(a.some((m) => /Intervalle non saisi/.test(m))).toBe(true)
    expect(a.some((m) => /T₀ non saisi/.test(m))).toBe(true)
    expect(a.some((m) => /Saturation non renseignée/.test(m))).toBe(true)
    expect(resultat(E({ ...base, g: { ...base.g, T0: 10, satDeb: 0, satFin: 5 }, opt: { ...base.opt, calc: 't0' }, win: [25, 30] })).auto).toEqual([])
  })
})
