import { elevationDe } from '@/core/elevation'
import type { Plateforme } from '@/core/types'

/** phasage des travaux : chaque élément apparaît à partir de sa phase (affichage cumulatif) ; partagé par la coupe, la vue de dessus et la 3D */
export const PHASES = [
  { n: 'Terrain naturel', d: 'État initial : terrain naturel, sondages et nappe. Le niveau fini projeté est rappelé en grisé.' },
  { n: 'Déblais', d: 'Terrassement en déblai jusqu’au fond de forme, talus de déblai ; rabattement de nappe si les travaux passent dessous.' },
  { n: 'Purges et substitution', d: 'Purge des sols médiocres sous le fond de forme, remplacés par un matériau de substitution.' },
  { n: 'Remblais', d: 'Remblais compactés jusqu’au fond de forme, talus de remblai.' },
  { n: 'Fouilles des fondations', d: 'Ouverture des fouilles jusqu’à la cote d’assise (blindage là où il est signalé).' },
  { n: 'Fondations', d: 'Semelles et gros béton coulés dans les fouilles encore ouvertes, amorces des poteaux.' },
  { n: 'Dallage', d: 'Fouilles refermées, couche de forme et dallage (ou plancher porté) au niveau fini.' },
]
/** première phase d'élévation */
export const PH_ELEV = PHASES.length + 1

export interface Phase { n: string; d: string; /** niveau monté pendant la phase, compté depuis le RDC (R-1 = −1) */ niv?: number; toit?: boolean }
/** nom d'un niveau compté depuis le RDC */
export const nomNiv = (i: number) => (i === 0 ? 'RDC' : i < 0 ? `R${i}` : `R+${i}`)

/**
 * Phases des travaux : terrassements et dallage, puis une phase par niveau du bâtiment (sous-sols, RDC, étages,
 * alignés sur le RDC des plateformes), puis la toiture. Sans élévation saisie, une seule phase « Élévation ».
 */
export function phasesDe(plats: Plateforme[]): Phase[] {
  const els = plats.map(elevationDe).filter((e) => e !== null)
  if (!els.length) return [...PHASES, { n: 'Élévation', d: 'Bâtiment monté sur le dallage : étages et toiture saisis dans les plateformes projetées (aucun étage saisi).' }]
  const bas = -Math.max(...els.map((e) => e.nSS)), haut = Math.max(...els.map((e) => e.nEt)), pans = els.some((e) => e.toit === 'pans'), terr = els.some((e) => e.toit !== 'pans')
  const niv: Phase[] = []
  for (let i = bas; i <= haut; i++) {
    const nom = nomNiv(i)
    const d = i < 0 ? `Sous-sol ${nom} : voile de soutènement, poteaux et plancher haut.`
      : i === 0 ? `Rez-de-chaussée : poteaux et plancher haut${bas < 0 ? ' ; remblai contre les voiles des sous-sols' : ''}.`
      : `Étage ${nom} : poteaux et plancher haut.`
    niv.push({ n: `Élévation · ${nom}`, d: i === haut ? d.replace('plancher haut', 'dernier plancher (dalle de couverture)') : d, niv: i })
  }
  return [...PHASES, ...niv, { n: 'Toiture', d: pans && terr ? 'Acrotères des toitures-terrasses, charpente et couverture des toitures à deux pans.' : pans ? 'Charpente et couverture à deux pans.' : 'Acrotère de la toiture-terrasse.', toit: true }]
}
/** ce qui est monté du bâtiment à une phase : niveaux jusqu'à nivMax (compté depuis le RDC), toiture ou non ; phase 0 = vue complète */
export function etatElev(phase: number, phases: Phase[]): { nivMax: number; toit: boolean } {
  if (phase === 0) return { nivMax: Infinity, toit: true }
  const p = phases[Math.min(phase, phases.length) - 1]
  if (!p || phase < PH_ELEV) return { nivMax: -Infinity, toit: false }
  if (p.toit) return { nivMax: Infinity, toit: true }
  return { nivMax: p.niv ?? Infinity, toit: p.niv === undefined }
}

