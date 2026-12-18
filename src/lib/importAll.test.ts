/** Import unique « sondages et essais » : chaque fichier va vers les coupes, les essais ou les deux selon son contenu */
import { describe, expect, it } from 'vitest'
import { routeFiles } from './importAll'

const utf16 = (s: string) => { const b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[2 + 2 * i] = c & 255; b[3 + 2 * i] = c >> 8 } return b }
const u8 = (s: string) => new TextEncoder().encode(s)
const gte = (sd: string, parts: string[]) => utf16(['ComplexExport_GTE', '', '[ENTETE]', 'Chantier=LOUVRES', 'Contrat=TEA260278', `Sondage=${sd}`, 'Date_debut=21/07/2026', 'Heure_debut=08:00:00', 'Heure_fin=09:00:00', 'X=1663215,46', 'Y=8205471,92', 'Cote_NGF=103', 'Profondeur_fin=3', '', ...parts, ''].join('\r\n'))
const LIT = ['[LITHOLOGIE]', 'Prof1=0', 'Prof2=1', 'Texte="Remblai"', 'Prof1=1', 'Prof2=3', 'Texte="Marne"', '']
const MWD = ['[MESURES]', '', "Profondeur\tVitesse d'avancement\tPression de poussée\tPression d'injection\tVitesse de rotation\tCouple de rotation\tPression de retenue\t", '( m )\t( m/h )\t( bar )\t( bar )\t( tr/min )\t( bar )\t( bar )\t', '0,5000\t200\t30\t0\t0\t40\t5\t', '1,0000\t210\t31\t0\t0\t41\t5\t', '']
const PD = ['[MESURES]', '', 'Profondeur\tNombre de coups\t \t', '( m )\t \t \t', '0,1000\t30,0000\tNaN\t', '0,2000\t10,0000\tNaN\t', '']
const CAR = ['[MESURES]', '', 'Profondeur\tCarottage\t', '( m )\t(%)\t', '0,0000\t83,0000\t', '1,5000\t83,0000\t', '']
const XML = '<?xml version="1.0"?><Root><Element name="Lithologie"><Item><Text>Remblai</Text><DepthInit>0</DepthInit><DepthEnd>1000</DepthEnd></Item></Element></Root>'

describe('import unique : aiguillage des fichiers', () => {
  it('coupes, essais, les deux, ou format non reconnu', async () => {
    const r = await routeFiles([
      { name: 'ASP5.txt', bytes: gte('SP5', [...LIT, ...MWD]) }, // sondage pressiométrique : lithologie + paramètres de forage
      { name: 'ASP2TD.txt', bytes: gte('SP2TD', MWD) }, // étalonnage
      { name: 'PD1 - NCO.txt', bytes: gte('PD1', PD) }, // pénétromètre dynamique
      { name: 'TA1 - NCO.txt', bytes: gte('TA1', LIT) }, // tarière : lithologie seule
      { name: 'SC1.txt', bytes: gte('SC1', [...LIT, ...CAR]) }, // carotté : lithologie + taux de carottage (repris par les coupes)
      { name: 'ASP1.epf.xml', bytes: u8(XML) },
      { name: 'coupes.csv', bytes: u8('Sondage;De;À;Lithologie\nSP1;0;1,5;Remblai\nSP1;1,5;4;Argile\n') },
      { name: 'coupes.xlsx', bytes: new Uint8Array([0x50, 0x4b, 3, 4]) }, // classeur : toujours une coupe (même si c'est un zip)
      { name: 'notes.txt', bytes: u8('rien à voir\n') },
    ])
    expect(r.coupes.map((f) => f.name)).toEqual(['ASP5.txt', 'TA1 - NCO.txt', 'SC1.txt', 'ASP1.epf.xml', 'coupes.csv', 'coupes.xlsx'])
    expect(r.essais.map((f) => f.name)).toEqual(['ASP5.txt', 'ASP2TD.txt', 'PD1 - NCO.txt'])
    expect(r.ignores).toEqual(['notes.txt'])
  })
})
