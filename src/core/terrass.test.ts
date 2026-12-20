import { describe, expect, it } from 'vitest'
import { blankProject, normalizeProject, toLegacyJson } from './normalize'
import { bilanPlateforme, ligneTerrass, plateformeDe, volumes } from './terrass'
import type { Project, Sondage } from './types'

const sd = (id: string, grp: string, zt: number | undefined, nappe?: number): Sondage => ({
  id, name: id, grp, zt, nappe, data: {},
  strata: [{ id: id + 'a', layerId: 'tv', top: 0, base: 0.4 }, { id: id + 'b', layerId: 'al', top: 0.4, base: 3 }, { id: id + 'c', layerId: 'cr', top: 3, base: 8 }],
})

function projet(): Project {
  const p = blankProject()
  p.layers = [
    { id: 'tv', name: 'Terrain de couverture', color: '#888', prof: '' },
    { id: 'al', name: 'Alluvions anciennes', color: '#a87', prof: '' },
    { id: 'cr', name: 'Craie du Coniacien', color: '#9ab', prof: '' },
  ]
  p.sondages = [sd('S1', 'A', 24.1, 5), sd('S2', 'A', 23.0), sd('S3', 'B', 22.0), sd('S4', 'A', undefined)]
  p.terrass = { plats: [{ id: 'p1', nom: 'RDC', grp: 'A', zFini: 23.6, ep: 0.5, surf: 100 }, { id: 'p2', nom: 'Sous-sol', grp: 'A', zFini: 21, ep: 0.3 }], forc: { S2: 'p2' } }
  return p
}

describe('terrassements', () => {
  it('déblai jusqu’au fond de forme, couche et nappe', () => {
    const p = projet(), l = ligneTerrass(p, p.sondages[0])
    expect(l.zFF).toBeCloseTo(23.1)
    expect(l.profFini).toBeCloseTo(0.5)
    expect(l.deblai).toBeCloseTo(1.0)
    expect(l.remblai).toBe(0)
    expect(l.couche).toBe('Alluvions anciennes')
    expect(l.purge).toBe(0) // la couverture est déjà enlevée par le déblai
    expect(l.zNappe).toBeCloseTo(19.1)
    expect(l.margeNappe).toBeCloseTo(4.0)
  })
  it('exception par sondage et purge de la couverture sous le fond de forme', () => {
    const p = projet()
    expect(plateformeDe(p, p.sondages[1])?.nom).toBe('Sous-sol')
    p.terrass!.plats[0].zFini = 24.6 // FF à 24,1 = TN de S1 : on reste sur la couverture
    const l = ligneTerrass(p, p.sondages[0])
    expect(l.deblai).toBe(0)
    expect(l.couche).toBe('Terrain de couverture')
    expect(l.purge).toBeCloseTo(0.4)
  })
  it('remblai, sondage sans plateforme et TN inconnu', () => {
    const p = projet()
    p.terrass!.plats[0].zFini = 25
    const l = ligneTerrass(p, p.sondages[0])
    expect(l.remblai).toBeCloseTo(0.4)
    expect(l.deblai).toBe(0)
    expect(ligneTerrass(p, p.sondages[2]).manque).toBe('aucune plateforme')
    expect(ligneTerrass(p, p.sondages[3]).manque).toBe('cote du TN inconnue')
  })
  it('assise : toit de la couche d’ancrage + ancrage, ou depuis le fond de forme déjà dans la couche', () => {
    const p = projet()
    p.terrass!.anc = { layerId: 'cr', h: 0.3 }
    let l = ligneTerrass(p, p.sondages[0]) // FF à 1,00 m ; toit craie à 3,00 m
    expect(l.toitAnc).toBe(3)
    expect(l.profAssise).toBeCloseTo(3.3)
    expect(l.zAssise).toBeCloseTo(20.8)
    expect(l.hFond).toBeCloseTo(2.3)
    expect(l.margeNappeAssise).toBeCloseTo(1.7)
    p.terrass!.plats[0].ancLayer = 'al'; p.terrass!.plats[0].ancH = 0.5
    l = ligneTerrass(p, p.sondages[0]) // FF déjà dans les alluvions : ancrage compté depuis le FF
    expect(l.profAssise).toBeCloseTo(1.5)
    expect(l.ancNom).toBe('Alluvions anciennes')
  })
  it('assise forcée et couche non reconnue', () => {
    const p = projet()
    p.terrass!.anc = { layerId: 'zz', h: 0.3 }
    expect(ligneTerrass(p, p.sondages[0]).noteAssise).toBe('couche non reconnue')
    expect(ligneTerrass(p, p.sondages[0]).zAssise).toBeNull()
    p.terrass!.assise = { S1: 22.5 }
    const l = ligneTerrass(p, p.sondages[0])
    expect(l.assiseForcee).toBe(true)
    expect(l.profAssise).toBeCloseTo(1.6)
    expect(l.hFond).toBeCloseTo(0.6)
    expect(l.noteAssise).toBeUndefined()
  })
  it('sous-sols : terrassements depuis le dernier sous-sol, soutènement sans talus', () => {
    const p = projet()
    Object.assign(p.terrass!.plats[0], { ss: 2, hSS: 3 }) // RDC 23,60 → R-2 à 17,60, FF 17,10
    let l = ligneTerrass(p, p.sondages[0])
    expect(l.zFini).toBeCloseTo(17.6)
    expect(l.zFF).toBeCloseTo(17.1)
    expect(l.deblai).toBeCloseTo(7)
    expect(l.couche).toBe('Craie du Coniacien')
    expect(l.emprise).toBeGreaterThan(0)
    expect(l.blindage).toContain('fouille')
    p.terrass!.plats[0].bord = 'paroi'
    l = ligneTerrass(p, p.sondages[0])
    expect(l.paroi).toBe(true)
    expect(l.emprise).toBe(0)
    expect(l.stab).toBeUndefined()
    expect(l.blindage).not.toContain('fouille')
    const r = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))
    expect(r?.terrass?.plats[0]).toMatchObject({ ss: 2, hSS: 3, bord: 'paroi' })
  })
  it('volumes indicatifs et relecture du fichier', () => {
    const p = projet(), lignes = p.sondages.map((s) => ligneTerrass(p, s))
    const v = volumes(lignes, p.terrass!.plats[0])
    expect(v.n).toBe(1)
    expect(v.vD).toBeCloseTo(100)
    const q = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))
    expect(q?.terrass?.plats).toHaveLength(2)
    expect(q?.terrass?.forc.S2).toBe('p2')
    p.terrass!.anc = { layerId: 'cr', h: 0.4 }; p.terrass!.assise = { S1: 21 }; p.terrass!.plats[0].ancLayer = 'al'
    const r = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))
    expect(r?.terrass?.anc).toEqual({ layerId: 'cr', h: 0.4 })
    expect(r?.terrass?.assise?.S1).toBe(21)
    expect(r?.terrass?.plats[0].ancLayer).toBe('al')
  })
  it('fouille, talus, blindage et nappe de projet', () => {
    const p = projet()
    let l = ligneTerrass(p, p.sondages[1]) // sous-sol : FF à 20,70 sous un TN à 23,00
    expect(l.fouille).toBeCloseTo(2.3)
    expect(l.emprise).toBeCloseTo(3.45) // talus 3/2 par défaut
    expect(l.blindage).toEqual(['fouille'])
    expect(l.zNappe).toBeNull()
    expect(l.sousNappe).toBeNull()
    p.terrass!.nappeProj = 21; p.terrass!.talus = 1; p.terrass!.blind = 3
    l = ligneTerrass(p, p.sondages[1])
    expect(l.nappeSrc).toBe('projet')
    expect(l.emprise).toBeCloseTo(2.3)
    expect(l.blindage).toEqual([])
    expect(l.sousNappe).toBeCloseTo(0.3) // fond de fouille 0,30 m sous la nappe : rabattement
    expect(ligneTerrass(p, p.sondages[0]).zNappe).toBe(21) // la nappe de projet remplace la nappe mesurée
    const q = normalizeProject(JSON.parse(JSON.stringify(toLegacyJson(p))))
    expect([q?.terrass?.nappeProj, q?.terrass?.talus, q?.terrass?.blind]).toEqual([21, 1, 3])
  })
  it('volumes par nature de sol et bilan', () => {
    const p = projet() // S1 (TN 24,10) sur la plateforme RDC (FF 23,10, 100 m²) : 1,00 m de déblai = 0,40 couverture + 0,60 alluvions
    const L = p.sondages.map((s) => ligneTerrass(p, s))
    const b = bilanPlateforme(p, L, p.terrass!.plats[0])
    expect(b.n).toBe(1)
    const tv = b.couches.find((c) => c.layerId === 'tv')!, al = b.couches.find((c) => c.layerId === 'al')!
    expect(tv.h).toBeCloseTo(0.4); expect(tv.reemploi).toBe(false) // couverture : à purger, donc non réutilisable par défaut
    expect(al.vol).toBeCloseTo(60)
    expect(b.reutil).toBeCloseTo(60); expect(b.evac).toBeCloseTo(40); expect(b.besoin).toBeCloseTo(0)
    expect(b.transport).toBeCloseTo((40 + 60) * 1.25)
    p.terrass!.reemploi = ['tv', 'al']; p.terrass!.foison = 1.1
    const b2 = bilanPlateforme(p, L, p.terrass!.plats[0])
    expect(b2.reutil).toBeCloseTo(100); expect(b2.transport).toBeCloseTo(110)
  })
  it('ancrage dans une formation entière : ses couches consécutives forment une seule couche', () => {
    const p = projet()
    p.layers.push({ id: 'cr2', name: 'Craie blanche', form: 'Craie du Coniacien', color: '#abc', prof: '' })
    p.layers[2].form = 'Craie du Coniacien'
    p.sondages[0].strata = [...p.sondages[0].strata.slice(0, 2), { id: 'x1', layerId: 'cr2', top: 3, base: 3.2 }, { id: 'x2', layerId: 'cr', top: 3.2, base: 8 }]
    p.terrass!.anc = { layerId: 'form:craie du coniacien', h: 0.5 }
    const l = ligneTerrass(p, p.sondages[0])
    expect(l.ancNom).toBe('Craie du Coniacien')
    expect(l.toitAnc).toBeCloseTo(3)
    expect(l.profAssise).toBeCloseTo(3.5) // ancrage à travers les deux strates de la formation, sans alerte
    expect(l.noteAssise).toBeUndefined()
  })
})
