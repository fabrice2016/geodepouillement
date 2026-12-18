import { describe, expect, it } from 'vitest'
import { cleanName, csvRows, nameKey, parseNivellement } from './niveau'

const SER = 'Sondage ;X;Y;;cote NGF\nIMPL,EM4;1562110,224;9133631,569;;22,938\nIMPL,SP1;1562067,345;9133656,253;;24,095\n'
describe('nivellement des sondages', () => {
  it('lit le CSV du topographe (virgule décimale, préfixe IMPL,)', () => {
    const r = parseNivellement(csvRows(SER))
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ name: 'EM4', x: 1562110.224, y: 9133631.569, z: 22.938 })
    expect(r[1].name).toBe('SP1')
  })
  it('sans en-tête : 1er texte puis X, Y, cote', () => {
    const r = parseNivellement([['SP2', 10, 20, 5.5]])
    expect(r[0]).toMatchObject({ name: 'SP2', x: 10, y: 20, z: 5.5 })
  })
  it('rapproche SP01, sp 1 et SP1', () => {
    expect(nameKey('SP01')).toBe(nameKey('sp 1')); expect(nameKey('SP1')).toBe(nameKey('SP01'))
    expect(cleanName('IMPL,RT3')).toBe('RT3')
  })
})

import { parseCoupes } from './coupes'
describe('coupes (strates)', () => {
  it('lit sondage / de / à / lithologie', () => {
    const r = parseCoupes([['Sondage', 'De (m)', 'À (m)', 'Lithologie'], ['SP1', 0, 0.3, 'Terre végétale'], ['SP1', '0,3', '2,5', 'Limon argileux'], ['SP1', 3, 2, 'ignorée']])
    expect(r).toHaveLength(2); expect(r[1]).toMatchObject({ sondage: 'SP1', top: 0.3, base: 2.5, litho: 'Limon argileux' })
  })
  it('sans en-tête : sondage, lithologie, 2 nombres', () => {
    expect(parseCoupes([['EM1', 'Remblai', 0, 1.2]])[0]).toMatchObject({ sondage: 'EM1', top: 0, base: 1.2, litho: 'Remblai' })
  })
})

import { parseCoupePdfPages } from './coupes'
describe('coupes PDF Jean Lutz', () => {
  const T = (s: string, x: number, y: number) => ({ s, x, y })
  it('rattache la lithologie aux strates et lit X, Y, Z', () => {
    const page = [T('Forage :', 271, 696), T('SP2', 331, 696), T('X :', 311, 639), T('1562093,417', 330, 639), T('Y :', 312, 627), T('9133650,31', 330, 627), T('Z :', 312, 615), T('23.3 NGF', 330, 615),
      T('Cote (m)', 30, 567), T('Profondeur', 48, 564), T('Outil', 358, 573),
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((d) => T(String(d), 50, 549 - d * 28.5)),
      T('23,00', 18, 552), T('0,30', 40, 552), T('18,30', 18, 417), T('5,00', 40, 417), T('15,15', 18, 330), T('8,15', 40, 330),
      T('Sable brun', 169, 552), T('Craie', 186, 342), T('Limon', 178, 480), T('Logiciel', 587, 33)]
    const r = parseCoupePdfPages([page])
    expect(r.map((x) => [x.top, x.base, x.litho])).toEqual([[0, 0.3, 'Sable brun'], [0.3, 5, 'Limon'], [5, 8.15, 'Craie']])
    expect(r[0]).toMatchObject({ sondage: 'SP2', x: 1562093.417, zt: 23.3 })
  })
})

describe('coupes PDF : forage sur plusieurs pages', () => {
  const T = (s: string, x: number, y: number) => ({ s, x, y })
  const head = [T('Forage :', 262, 696), T('SP5', 323, 696), T('X :', 303, 639), T('9157557.9', 322, 639), T('Y :', 303, 627), T('1593914.7', 322, 627), T('Z :', 304, 615), T('135.08', 322, 615), T('Cote (m)', 30, 567), T('Profondeur', 48, 564), T('Outil', 228, 576)]
  const p1 = [...head, ...[[1, 528], [4, 441], [7, 357], [10, 273], [11, 243], [13, 186], [15, 129], [18, 51]].map(([d, y]) => T(String(d), 46, y)),
    T('134,08', 18, 531), T('1,00', 40, 531), T('131,08', 18, 447), T('4,00', 40, 447), T('130,08', 18, 417), T('5,00', 40, 417),
    T('Limons sableux marrons', 97, 540), T('Limons sablo-argileux', 102, 489), T('marron-clair', 120, 480), T('Sable jaunâtre', 115, 429), T('Sable fin grisâtre et', 107, 234), T('passages foncés', 111, 225), T('MODELE PRESENTATION :', 276, 12)]
  const p2 = [...head, ...[[20, 498], [22, 441], [24, 387], [29, 243], [31, 186], [33, 129]].map(([d, y]) => T(String(d), 46, y)),
    T('116,08', 18, 531), T('19,00', 40, 531), T('110,03', 18, 360), T('25,05', 40, 360),
    T('Sable fin grisâtre et', 107, 546), T('passages foncés', 111, 537), T('Argile grisâtre-clair', 108, 441), T('MODELE PRESENTATION :', 276, 12)]
  it('fusionne les pages d\'un même forage, sans répéter les libellés', () => {
    const r = parseCoupePdfPages([p1, p2])
    expect(r.map((x) => [x.top, x.base, x.litho])).toEqual([[0, 1, 'Limons sableux marrons'], [1, 4, 'Limons sablo-argileux marron-clair'], [4, 5, 'Sable jaunâtre'], [5, 19, 'Sable fin grisâtre et passages foncés'], [19, 25.05, 'Argile grisâtre-clair']])
    expect(r[0]).toMatchObject({ sondage: 'SP5', x: 9157557.9, zt: 135.08 })
  })
})

describe('coupes PDF : autres gabarits Jean Lutz', () => {
  const T = (s: string, x: number, y: number) => ({ s, x, y })
  const head = [T('Forage :', 262, 745), T('SP6', 323, 745), T('X :', 303, 690), T('9157552.6', 322, 690), T('Y :', 303, 678), T('1593864.8', 322, 678), T('Z :', 304, 666), T('133.9', 322, 666), T('Cote (m)', 30, 618), T('Profondeur', 48, 614), T('Outil', 228, 625)]
  const ticks = [0, 1, 2, 3, 4].map((d) => T(String(d), 50, 600 - d * 28.5))
  it('base dont la cote est entière : seule la profondeur est en 2 décimales', () => {
    const r = parseCoupePdfPages([[...head, ...ticks, T('133', 18, 582), T('1,00', 40, 582), T('1,00', 40, 582), T('3,50', 40, 511), T('Sable', 100, 591), T('Limon', 98, 540), T('1,4m', 195, 572), T('03/03/2026', 206, 518)]])
    expect(r.map((x) => [x.top, x.base, x.litho])).toEqual([[0, 1, 'Sable'], [1, 3.5, 'Limon']])
  })
  it('base écrite « 0,20 m » sans cote', () => {
    const r = parseCoupePdfPages([[...head, ...ticks, T('0,20 m', 96, 591), T('1,30 m', 96, 543), T('Terre végétale', 104, 600), T('Sable limoneux', 102, 581), T('-1.10m/TN le 11/09/2025', 183, 543)]])
    expect(r.map((x) => [x.top, x.base, x.litho])).toEqual([[0, 0.2, 'Terre végétale'], [0.2, 1.3, 'Sable limoneux']])
  })
})

import { decodeText, parseCoupeGte } from './coupes'
describe('coupes : export texte Jean Lutz (ComplexExport_GTE)', () => {
  const TXT = 'ComplexExport_GTE\r\n\r\n[ENTETE]\r\nContrat=TEA250285\r\nSondage=SP2\r\nX=1562093,417\r\nY=9133650,31\r\nCote_NGF=23.3 NGF\r\nProfondeur_fin=8,15\r\n\r\n[LITHOLOGIE]\r\nTitre=Description lithologique\r\nProf1=0\r\nProf2=0.3\r\nTexte="Sable graveleux brun"\r\nProf1=0.3\r\nProf2=8.15\r\nTexte="Craie beige "\r\n\r\n[COLONNE]\r\nTitre=Outil\r\nProf1=0\r\nProf2=8\r\nTexte=Tarière ∅ 63 mm\r\n'
  it('lit sondage, X, Y, Z et les strates', () => {
    const r = parseCoupeGte(TXT)
    expect(r.map((x) => [x.top, x.base, x.litho])).toEqual([[0, 0.3, 'Sable graveleux brun'], [0.3, 8.15, 'Craie beige']])
    expect(r[0]).toMatchObject({ sondage: 'SP2', x: 1562093.417, y: 9133650.31, zt: 23.3 })
  })
  it('décode l\'UTF-16 avec BOM', () => {
    const u = new Uint16Array(TXT.length + 1); u[0] = 0xfeff; for (let i = 0; i < TXT.length; i++) u[i + 1] = TXT.charCodeAt(i)
    expect(parseCoupeGte(decodeText(u.buffer))).toHaveLength(2)
  })
})

import { parseCoupeXml } from './coupes'
describe('coupes : export XML Jean Lutz (.epf.xml)', () => {
  const XML = '<?xml version="1.0" encoding="utf-16"?><root><Element name="Lithologie"><ItemNumber>2</ItemNumber><Item index="1"><Text>Sable &amp; limon</Text><DepthInit>0</DepthInit><DepthEnd>300</DepthEnd></Item><Item index="2"><Text>Craie beige </Text><DepthInit>300</DepthInit><DepthEnd>8150</DepthEnd></Item></Element><Element name="Outil"><Item index="1"><text>Tarière</text><DepthInit>0</DepthInit><DepthEnd>8150</DepthEnd></Item></Element></root>'
  it('lit les strates (mm → m) et déduit le sondage du nom du fichier', () => {
    const r = parseCoupeXml(XML, 'X:/dossier/ASP2.epf.xml')
    expect(r.map((x) => [x.sondage, x.top, x.base, x.litho])).toEqual([['SP2', 0, 0.3, 'Sable & limon'], ['SP2', 0.3, 8.15, 'Craie beige']])
    expect(parseCoupeXml(XML, 'ART1.epf.xml')[0].sondage).toBe('RT1')
  })
})

import { outilOf } from './coupes'
describe('coupes XML Jean Lutz : outil de forage et figurés', () => {
  const fig = (n: string, r: number, g: number, b: number) => `<Font><name>Arial</name><color><red>0</red><green>0</green><blue>0</blue></color></Font><Figures><name lg="0">${n}</name><width>16</width><color><red>${r}</red><green>${g}</green><blue>${b}</blue></color></Figures>`
  const XML = `<root><Element name="Lithologie"><Item index="1"><Text>Remblais sableux brun</Text><DepthInit>0</DepthInit><DepthEnd>400</DepthEnd>${fig('Remblais', 0, 0, 0)}</Item>`
    + `<Item index="2"><Text>sable fin graveleux</Text><DepthInit>400</DepthInit><DepthEnd>6500</DepthEnd>${fig('Sables graveleux', 210, 135, 50)}</Item></Element>`
    + '<Element name="Outil"><Item index="1"><text>Tarière ∅ 63 mm</text><DepthInit>0</DepthInit><DepthEnd>8100</DepthEnd></Item></Element></root>'
  it('lit le figuré (nom, couleur du motif) de chaque strate et l’outil du sondage', () => {
    const r = parseCoupeXml(XML, 'ASP1.epf.xml')
    expect(r.map((x) => [x.fig, x.rgb])).toEqual([['Remblais', '#000000'], ['Sables graveleux', '#d28732']])
    expect(r[0].outil).toEqual({ k: 'tariere', d: '63', txt: 'Tarière ∅ 63 mm' })
  })
  it('reconnaît l’outil et le diamètre dans un libellé libre', () => {
    expect(outilOf('Carottier ø 101')).toEqual({ k: 'carottier', d: '101' })
    expect(outilOf('Tricône 115 mm')).toEqual({ k: 'tricone', d: '115' })
    expect(outilOf('Taillant 76,5 mm')).toEqual({ k: '', d: '76,5' })
  })
})

describe('coupes XML Jean Lutz : niveau d’eau', () => {
  const lith = '<Element name="Lithologie"><Item index="1"><Text>Limon</Text><DepthInit>0</DepthInit><DepthEnd>8000</DepthEnd></Item></Element>'
  const eau = (...it: [number, string, string][]) => `<root>${lith}<Element name="NiveauEau"><idnature>4</idnature><idsubnature>0</idsubnature>${it.map(([z, d, t], i) => `<Item index="${i + 1}"><Depth>${z}</Depth><Date>${d} 00:00:00</Date>${t ? `<Text>${t}</Text>` : '<Text />'}<WriteDepth>True</WriteDepth><MarqueColor><red>0</red><green>0</green><blue>255</blue></MarqueColor></Item>`).join('')}</Element></root>`
  it('retient le niveau stabilisé plutôt que l’arrivée d’eau', () => {
    const r = parseCoupeXml(eau([1650, '13/04/2023', 'Remontée d&apos;eau stabilisée'], [2050, '13/04/2023', 'Arrivée d&apos;eau']), 'AEP1.epf.xml')[0]
    expect([r.nappe, r.nappeDate, r.sec, r.eaux?.length]).toEqual([1.65, '2023-04-13', undefined, 2])
    expect(r.autres).toEqual([{ z: 2.05, date: '2023-04-13' }])
  })
  it('prend la date écrite dans le texte, sinon celle du dessin', () => {
    expect(parseCoupeXml(eau([5600, '20/02/2026', '-5.60m/TN le 09/02/2026']), 'SP4.epf.xml')[0]).toMatchObject({ nappe: 5.6, nappeDate: '2026-02-09' })
    expect(parseCoupeXml(eau([5800, '01/06/2026', '']), 'SP2.epf.xml')[0]).toMatchObject({ nappe: 5.8, nappeDate: '2026-06-01' })
  })
  it('« Néant » ou « Sec » : pas de nappe, absence signalée', () => {
    for (const t of ['Néant, en fin de sondage', 'NEANT', 'Sec le 20/02/2015']) {
      const r = parseCoupeXml(eau([3000, '19/02/2015', t]), 'PD1.epf.xml')[0]
      expect([r.nappe, r.sec, r.autres]).toEqual([undefined, true, []])
    }
    expect(parseCoupeXml(`<root>${lith}<Element name="NiveauEau"><Font><name>Arial</name></Font></Element></root>`, 'SP1.epf.xml')[0]).not.toHaveProperty('eaux')
  })
})
