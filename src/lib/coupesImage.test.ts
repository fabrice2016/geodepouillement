import { describe, expect, it } from 'vitest'
import { parseCoupeOcr, type OcrWord } from './coupesImage'
import t1 from './__fixtures__/ocrTableau1.json'
import t2 from './__fixtures__/ocrTableau2.json'
import t3 from './__fixtures__/ocrTableau3.json'

// mots lus par Tesseract (images de tableaux de rapports, agrandies 2 à 4 fois)
const run = (w: unknown) => parseCoupeOcr(w as OcrWord[])
const bases = (rows: { sondage: string; base: number }[], sd: string) => rows.filter((r) => r.sondage === sd).map((r) => r.base)

describe('tableaux de couches collés en image (OCR)', () => {
  it('gabarit « Profondeur base / Cote base », deux tableaux sur l\'image', () => {
    const r = run(t1)
    expect(new Set(r.rows.map((x) => x.sondage))).toEqual(new Set(['SP1', 'SP2', 'SP3', 'SP4', 'SP5', 'RT1', 'RT2', 'RT3', 'RT4', 'RT5']))
    expect(bases(r.rows, 'SP1')).toEqual([0.4, 6.5, 8.1]); expect(bases(r.rows, 'SP5')).toEqual([0.4, 4.5, 8.3])
    expect(bases(r.rows, 'RT2')).toEqual([1.5, 6]) // 3ᵉ couche « NR » : non reconnue
    expect(r.rows.find((x) => x.sondage === 'SP1')).toMatchObject({ top: 0, litho: 'Terrain de couverture', zt: 24.1 })
    expect(r.rows.filter((x) => x.sondage === 'RT4' && x.doute).length).toBeGreaterThan(0) // chiffres abîmés par l'OCR : signalés
  })
  it('gabarit « profondeur (cote) » dans la cellule', () => {
    const r = run(t2)
    expect(bases(r.rows, 'SP3')).toEqual([1.5, 7, 20.5, 25.1]); expect(bases(r.rows, 'SP6')).toEqual([1, 8, 22, 25.2])
    expect(bases(r.rows, 'SC1')).toEqual([3, 6]); expect(r.rows.find((x) => x.sondage === 'SP4')?.zt).toBe(134.45)
  })
  it('profondeur « > 3,0 » : base non atteinte, signalée', () => {
    const r = run(t3)
    expect(bases(r.rows, 'TA1')).toEqual([1.7, 3]); expect(bases(r.rows, 'SP1').slice(0, 2)).toEqual([1.3, 11.5])
    expect(r.notes.some((n) => /TA1.*non atteinte/.test(n))).toBe(true)
  })
})
