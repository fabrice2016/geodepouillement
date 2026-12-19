import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
// @ts-ignore
import { createEngine } from './engine.js'
describe('coupes imprimables du moteur', () => {
  it('construit les pages SVG avec les réglages par défaut', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const A = eng.coupeApi
    const sd = demo.sondages.find((s: any) => s.name === 'SP02')
    const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null }
    const r = A.coupeBuild(C, false)
    expect(r.pages).toBeGreaterThan(0)
    expect(r.html.length).toBeGreaterThan(5000)
    expect(A.coupeUnion(C).length).toBeGreaterThan(2)
  })
  it('pistes de forage : vides francs, terrains décomprimés et ajouts de tiges, avec leur légende', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const sd = demo.sondages.find((s: any) => s.name === 'SP02')
    const dep = demo.depouillement
    dep.essais = dep.essais.filter((e: any) => !(e.sd === sd.id && e.key === 'forage'))
    const eng0 = createEngine({ proj: demo, dep })
    const e = eng0.newEssai('forage', sd.id, 0)
    // vide franc entre 2,00 et 2,20 m ; pic parasite à l'ajout de tige de 1,60 m (écarté)
    e.brut = Array.from({ length: 400 }, (_, i) => { const z = +(0.01 * (i + 1)).toFixed(2), v = z >= 2 && z <= 2.2, t = Math.abs(z - 1.6) <= 0.035; return { z, VIA: v || t ? 500 : 60, PO: v || t ? 0.1 : 30, CR: v || t ? 0.1 : 40, PI: 0, PR: 5 } })
    e.par = { ...e.par, cVIAd: 500, cPOd: 0, cCRd: 0 }; e.statut = 'retenu'; e.tiges = [1.6, 3.2]
    dep.essais.push(e)
    const A = createEngine({ proj: demo, dep }).coupeApi
    const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null }
    const html = A.coupeBuild(C, false).html as string
    expect(html).toContain('Vide franc 2,00 → 2,20 m')
    expect(html).not.toContain('Vide franc 1,5')
    expect(html).toContain('Ajout de tige à 1,60 m')
    expect(html).toContain('vide franc (MWD)'); expect(html).toContain('ajout de tige')
    const off = A.coupeBuild({ ...C, tk: { via: { zones: false }, po: { zones: false }, pi: { zones: false }, cr: { zones: false } } }, false).html as string
    expect(off).not.toContain('Ajout de tige à 1,60 m')
  })
  it('sondage carotté : colonnes Échantillons et Taux de carottage lues dans le relevé du sondage', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const sd = demo.sondages.find((s: any) => s.name === 'SP02')
    sd.meta = { ...(sd.meta || {}), echant: 'EI n°1 (0 – 1,5 m) · EI n°2 (1,5 – 3 m) · mal écrit', carot: '0 – 1,5 m : 83 % · 1,5 - 3 m : 104 %' }
    const A = createEngine({ proj: demo, dep: demo.depouillement }).coupeApi
    const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: {} as Record<string, boolean>, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null }
    const html = A.coupeBuild(C, false).html as string
    expect(html).toContain('Échan-'); expect(html).toContain('Carot-')
    expect(html).toContain('EI n°1 : 0,00 → 1,50 m'); expect(html).toContain('EI n°2 : 1,50 → 3,00 m')
    expect(html).toContain('Taux de carottage 83 % : 0,00 → 1,50 m'); expect(html).toContain('Taux de carottage 104 % : 1,50 → 3,00 m')
    const off = A.coupeBuild({ ...C, off: { ec: true, tc: true } }, false).html as string
    expect(off).not.toContain('EI n°1 :'); expect(off).not.toContain('Taux de carottage 83')
    // sans relevé : pas de colonne
    delete sd.meta.echant; delete sd.meta.carot
    expect(createEngine({ proj: demo, dep: demo.depouillement }).coupeApi.coupeBuild(C, false).html).not.toContain('Échan-')
  })
  it('essais écartés : libellé au choix à leur profondeur, sans leurs valeurs', () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const sd = demo.sondages.find((s: any) => s.name === 'SP02')
    const dep = demo.depouillement
    const e = dep.essais.find((q: any) => q.sd === sd.id && q.key === 'pressio')
    e.statut = 'ecarte'
    const A = createEngine({ proj: demo, dep }).coupeApi
    const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null }
    expect(A.coupeBuild(C, false).html).not.toContain('Essai non exploitable')
    const html = A.coupeBuild({ ...C, ecart: 'Essai non exploitable' }, false).html as string
    expect(html).toContain('Essai non exploitable')
    expect(html).toContain(`data-e="${e.id}"`)
    expect(A.coupeBuild({ ...C, ecart: '__autre', ecartTxt: 'Fuite de sonde' }, false).html).toContain('Fuite de sonde')
  })
  it("droite et courbes d'étalonnage se masquent séparément", () => {
    const demo = JSON.parse(readFileSync('public/demo-project.json', 'utf8'))
    const eng = createEngine({ proj: demo, dep: demo.depouillement })
    const A = eng.coupeApi
    const sd = demo.sondages.find((s: any) => A.coupeTracks(s, false, {}).some((t: any) => t.cal))
    expect(sd).toBeTruthy()
    const t = A.coupeTracks(sd, false, {}).find((q: any) => q.cal)
    const C = { sd: sd.id, scale: 100, orient: 'l', all: false, off: { sh: true, rat: true, obs: true }, offE: {}, order: [], g: {}, tk: {}, lit: {}, pick: { [sd.id]: true }, zmin: null, zmax: null }
    const droite = 'stroke-width=".7" stroke-dasharray="2.4 1.4"'
    const avec = A.coupeBuild({ ...C, tk: { [t.id]: { cal: true, etalC: true } } }, false).html as string
    expect(avec).toContain(droite)
    const sans = A.coupeBuild({ ...C, tk: { [t.id]: { cal: false, etalC: true } } }, false).html as string
    expect(sans).not.toContain(droite)
    const sansTrait = A.coupeBuild({ ...C, tk: { [t.id]: { cal: true, calLine: false } } }, false).html as string
    expect(sansTrait).not.toContain(droite)
    expect(sansTrait.length).toBeGreaterThan(sans.length)   // valeurs et points de début et de fin conservés
  })
})

