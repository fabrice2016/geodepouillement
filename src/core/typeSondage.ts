import { hasEquip } from './equip'
import type { Sondage } from './types'

/**
 * Type de sondage écrit en toutes lettres (titre de l'en-tête des coupes imprimables).
 * Ordre de lecture : saisie de l'utilisateur (en-tête « Type de sondage ») → symbole choisi sur le plan → préfixe sûr du nom
 * (SP, SC, TA, RT, EM, PM, RF, RFm…) → essais réalisés → outil de forage → préfixe deviné (RT, TR, PD…) → « Sondage ».
 */
export const TITRE_TYPE: Record<string, string> = {
  SP: 'Sondage pressiométrique', PM: 'Sondage pressiométrique', SC: 'Sondage carotté', SD: 'Sondage destructif',
  TA: 'Sondage à la tarière', PEL: 'Fouille à la pelle mécanique', FM: 'Fouille manuelle', PDE: 'Sondage au pénétromètre dynamique',
  PDL: 'Sondage au pénétromètre dynamique léger', CPT: 'Sondage au pénétromètre statique', PZ: 'Piézomètre', PL: 'Essai de plaque',
  RF: 'Fouille de reconnaissance de fondations existantes', RFM: 'Fouille manuelle de reconnaissance de fondations existantes',
}
/** Préfixes de nom sûrs (conventions du bureau d'études) : RT et TA = tarière ; EM et PM = fouille à la pelle mécanique ;
 *  RF = fouille de reconnaissance de fondations existantes, RFm = la même à la main */
const SUR: Record<string, string> = { SP: 'SP', SC: 'SC', SD: 'SD', TA: 'TA', RT: 'TA', EM: 'PEL', PM: 'PEL', RF: 'RF', RFM: 'RFM', FM: 'FM', CPT: 'CPT', PL: 'PL' }
/** Préfixes devinés, qui passent après les essais et l'outil */
const ALIAS: Record<string, string> = { FP: 'PEL', TR: 'PEL', TAR: 'TA', PD: 'PDE', PDG: 'PDE', PDB: 'PDE', PAN: 'PDL', PZO: 'PZ' }

/** Type d'après l'outil de forage (choisi dans l'en-tête, ou saisi en texte) */
function parOutil(sd: Sondage): string | null {
  const k = sd.outil?.k
  const byK: Record<string, string> = { pelle: 'PEL', manuel: 'FM', tariere: 'TA', carottier: 'SC', tricone: 'SD', mft: 'SD', lames: 'SD', battage: 'SD' }
  if (k && byK[k]) return byK[k]
  const t = String(sd.meta?.outil ?? '').toLowerCase()
  if (!t) return null
  if (/pelle|pelleteuse|rétro|retro|tranch/.test(t) && !/manuel/.test(t)) return 'PEL'
  if (/manuel|pioche|bêche|beche/.test(t)) return 'FM'
  if (/tari/.test(t)) return 'TA'
  if (/carott/.test(t)) return 'SC'
  if (/tric|molette|mft|marteau|fond de trou|pdc|lame|trépan|trepan/.test(t)) return 'SD'
  return null
}

/** Type d'après les essais réalisés dans le sondage */
function parEssais(sd: Sondage): string | null {
  const a = (k: string) => (sd.data?.[k]?.length ?? 0) > 0
  return a('pressio') ? 'SP' : a('cpt') ? 'CPT' : a('pdg') ? 'PDE' : a('panda') ? 'PDL' : a('plaque') ? 'PL' : null
}

/** Code du type de sondage (clé de TITRE_TYPE), ou null si rien ne permet de le dire */
export function codeTypeSondage(sd: Sondage): string | null {
  if (sd.sym && TITRE_TYPE[sd.sym]) return sd.sym
  const pre = (/^\s*([A-Za-zÀ-ÿ]+)/.exec(sd.name)?.[1] ?? '').toUpperCase()
  // préfixe exact (SP, SC, TA…) : sûr ; les essais réalisés ensuite (un sondage pressiométrique est foré au tricône),
  // puis l'outil choisi, et seulement à la fin les préfixes devinés (RT, TR…), qui varient d'un bureau d'études à l'autre
  if (SUR[pre]) return SUR[pre]
  const alias = ALIAS[pre]
  return parEssais(sd) ?? parOutil(sd) ?? (alias && alias !== 'PZ' ? alias : null) ?? (pre === 'PZ' || alias === 'PZ' ? 'PZ' : null)
}

/** Type de sondage déduit (sans la saisie de l'utilisateur), un sondage équipé étant précisé « équipé en piézomètre » */
export function typeSondageAuto(sd: Sondage): string {
  const c = codeTypeSondage(sd)
  const t = c ? TITRE_TYPE[c] : 'Sondage'
  return hasEquip(sd.equip) && c !== 'PZ' ? `${t} équipé en piézomètre` : t
}

/** Titre de l'en-tête : saisie de l'utilisateur (meta.type) sinon type déduit */
export const typeSondage = (sd: Sondage) => (sd.meta?.type ?? '').trim() || typeSondageAuto(sd)
