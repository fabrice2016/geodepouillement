/**
 * Exports Jean Lutz « ComplexExport_GTE » d'un autre chantier (TEA260278 Louvres) : tarière (TA1, lithologie et outil seuls),
 * pénétromètre dynamique (PD1, nombre de coups par 10 cm) et sondage carotté (SC1 : tubage, échantillons, taux de carottage).
 */
import { describe, expect, it } from 'vitest'
import { blankProject } from '../normalize'
import type { Project } from '../types'
import { applyDevPlan, ctxOf, defaultDevForm, prepareDeviceImport } from './devImport'
import { readDeviceBytes, type ForageFile } from './devices'
import { parseGte } from './gte'
import { parseCoupeGte } from '@/lib/coupes'

const utf16 = (s: string) => { const b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[2 + 2 * i] = c & 255; b[3 + 2 * i] = c >> 8 } return b }
const head = (sd: string, extra: string[]) => ['ComplexExport_GTE', '', `File_name=X:\\9_Dessin_Depouillement\\LUTZ\\datagte\\TEA26\\TEA260278 - LOUVRES\\${sd}.epf`, 'Export_date=vendredi 18 décembre 2026', '', '[ENTETE]', ...extra]
const TA1 = head('TA1 - NCO', ['Chantier=LOUVRES (95)', '3 avenue de la Gare', 'Contrat=TEA260278', 'Sondage=TA1', 'Date_debut=21/07/2026', 'Heure_debut=16:59:27', 'Heure_fin=16:59:27',
  'X=1663215,46', 'Y=8205471,92', 'Cote_NGF=103,06 NGF', 'Profondeur_debut=0', 'Profondeur_fin=3', 'Angle=', 'Machine=EMCI 4.50', 'Information0=E2PR', "Information1=Réaménagement d'un site logistique", 'Information2=', '',
  '[LITHOLOGIE]', 'Titre=Description lithologique', 'Prof1=0', 'Prof2=0.1', 'Texte="Enrobé"', 'Prof1=0.1', 'Prof2=0.75', 'Texte="Faciès sablo-graveleux"', 'Prof1=0.75', 'Prof2=1.9', 'Texte="faciès marneiux"',
  'Prof1=1.9', 'Prof2=3', 'Texte="Faciès sablo-graveleux"', '', '[COLONNE]', 'Titre=Outil', 'Prof1=0', 'Prof2=3', 'Texte=Tarière Ø 120 mm', '']).join('\r\n')
const PD1 = head('PD1 - NCO', ['Chantier=LOUVRES (95)', '3 avenue de la Gare', 'Contrat=TEA260278', 'Sondage=PD1', 'Date_debut=21/07/2026', 'Heure_debut=08:13:25', 'Heure_fin=10:13:25',
  'X=1663215,46', 'Y=8205471,92', 'Cote_NGF=103,06 NGF', 'Profondeur_debut=0', 'Profondeur_fin=3', 'Angle=', 'Machine=EMCI P 1.70', 'Information0=E2PR', '',
  '[MESURES]', '', 'Profondeur\tNombre de coups\t \t', '( m )\t \t \t', '0,1000\t30,0000\tNaN\t', '0,2000\t10,0000\tNaN\t', '0,3000\t14,0000\tNaN\t', '2,9000\t2,0000\tNaN\t', '3,0000\t2,0000\tNaN\t', '']).join('\r\n')
const SC1 = head('SC1', ['Chantier=3 Av, de la gare, 95380 - Louvres', 'Contrat=TEA260278', 'Sondage=SC1', 'Date_debut=21/07/2026', 'Heure_debut=12:11:45', 'Heure_fin=12:11:45',
  'X=1663209,21', 'Y=8205477,73', 'Cote_NGF=103,17 NGF', 'Profondeur_debut=0', 'Profondeur_fin=4,2', 'Angle=', 'Machine=', 'Information0=E2PR', '',
  '[LITHOLOGIE]', 'Titre=Description lithologique', 'Prof1=0', 'Prof2=0.07', 'Texte="Sable noir graveleux "', 'Prof1=0.07', 'Prof2=1.92', 'Texte="Marne graveleuse marron à gris"',
  'Prof1=1.92', 'Prof2=1.92', 'Texte="Marne graveleuse beige"', 'Prof1=1.92', 'Prof2=4.2', 'Texte="Sable marneux beige"', '',
  '[COLONNE]', 'Titre=Outil', 'Prof1=0', 'Prof2=6', 'Texte=Carottier simple Ø 114 mm', '', '[COLONNE]', 'Titre=Tubage', 'Prof1=0', 'Prof2=6', 'Texte=Tubage provisoire Ø 140 mm', '',
  '[COLONNE]', 'Titre=Echantillons', 'Prof1=0', 'Prof2=1.5', 'Texte=EI n°1', 'Prof1=1.5', 'Prof2=3', 'Texte=EI n°2', 'Prof1=3', 'Prof2=4.2', 'Texte=EI n°3', '',
  '[MESURES]', '', 'Profondeur\tCarottage\t', '( m )\t(%)\t', '0,0000\t83,0000\t', '1,5000\t83,0000\t', '1,5000\t89,0000\t', '3,0000\t89,0000\t', '3,0000\t104,0000\t', '4,2000\t104,0000\t', '']).join('\r\n')

describe('exports Jean Lutz : tarière, pénétromètre dynamique, sondage carotté (Louvres)', () => {
  it('en-tête : chantier sur deux lignes, cote « 103,06 NGF », outil', () => {
    const g = parseGte(TA1)
    expect([g.sondage, g.chantier, g.contrat, g.machine, g.x, g.y, g.zt, g.zfin, g.outil]).toEqual(['TA1', 'LOUVRES (95), 3 avenue de la Gare', 'TEA260278', 'EMCI 4.50', 1663215.46, 8205471.92, 103.06, 3, 'Tarière Ø 120 mm'])
    expect(g.strata.map((s) => s.litho)).toEqual(['Enrobé', 'Faciès sablo-graveleux', 'faciès marneiux', 'Faciès sablo-graveleux'])
    const c = parseCoupeGte(TA1)
    expect([c.length, c[0].outil?.k, c[0].outil?.d, c[0].zt, c[0].meta?.chantier]).toEqual([4, 'tariere', '120', 103.06, 'LOUVRES (95), 3 avenue de la Gare'])
  })

  it('PD1 : nombre de coups par 10 cm → essai de pénétromètre dynamique', async () => {
    const it0 = await readDeviceBytes(utf16(PD1), 'PD1 - NCO.txt') as ForageFile
    expect([it0.sd, it0.rows.length, it0.pdg]).toEqual(['PD1', 0, [{ z: 0.1, nd: 30 }, { z: 0.2, nd: 10 }, { z: 0.3, nd: 14 }, { z: 2.9, nd: 2 }, { z: 3, nd: 2 }]])
    const p: Project = blankProject()
    const prep = prepareDeviceImport([it0], [], ctxOf(p))
    if ('error' in prep) throw new Error(prep.error)
    const res = applyDevPlan(p, prep.model, defaultDevForm(prep.model))
    expect(res.sondages.map((s) => s.name)).toEqual(['PD1'])
    expect(res.essais.map((e) => e.key)).toEqual(['pdg'])
    expect([res.essais[0].brut.length, res.essais[0].brut[0], res.essais[0].par.app]).toEqual([5, { z: 0.1, nd: 30 }, 'DPSH-B'])
    expect(res.sondages[0].meta?.machine).toBe('EMCI P 1.70')
    // réimport identique : essai remplacé, pas doublé
    const prep2 = prepareDeviceImport([it0], [], { ...ctxOf(p), sondages: res.sondages, essais: res.essais })
    if ('error' in prep2) throw new Error(prep2.error)
    const p2: Project = { ...p, sondages: res.sondages, depouillement: { ...(p.depouillement as object), essais: res.essais } as never }
    expect(applyDevPlan(p2, prep2.model, defaultDevForm(prep2.model)).essais.filter((e) => e.key === 'pdg')).toHaveLength(1)
  })

  it('SC1 : carottier, tubage, échantillons, taux de carottage ; strate d’épaisseur nulle écartée', () => {
    const g = parseGte(SC1)
    expect([g.tubage, g.echant, g.carot]).toEqual(['Tubage provisoire Ø 140 mm',
      [{ top: 0, base: 1.5, txt: 'EI n°1' }, { top: 1.5, base: 3, txt: 'EI n°2' }, { top: 3, base: 4.2, txt: 'EI n°3' }],
      [{ top: 0, base: 1.5, pct: 83 }, { top: 1.5, base: 3, pct: 89 }, { top: 3, base: 4.2, pct: 104 }]])
    const c = parseCoupeGte(SC1)
    expect(c.map((r) => [r.top, r.base, r.litho])).toEqual([[0, 0.07, 'Sable noir graveleux'], [0.07, 1.92, 'Marne graveleuse marron à gris'], [1.92, 4.2, 'Sable marneux beige']])
    expect([c[0].outil?.k, c[0].outil?.d]).toEqual(['carottier', '114'])
    expect(c[0].meta).toMatchObject({ tubage: 'Tubage provisoire Ø 140 mm', echant: 'EI n°1 (0 – 1,5 m) · EI n°2 (1,5 – 3 m) · EI n°3 (3 – 4,2 m)', carot: '0 – 1,5 m : 83 % · 1,5 – 3 m : 89 % · 3 – 4,2 m : 104 %' })
    expect(c[0].meta?.machine).toBeUndefined()
  })
})
