import { SMART, SMART_SD, normHeader } from '@/core/catalog'

/** Colonnes de l'import de mesures : reconnaissance des en-têtes et des lignes à garder (tableaux collés, CSV, TXT) */
export type Map1 = string // 'ignore' | 'sondage' | 'z' | 'p:test.key'
export const Z_NAMES = new Set(['z', 'prof', 'profondeur', 'depth', 'cote', 'zm', 'profm', 'professai', 'profondeuressai'])
const SD_EXTRA = new Set(['essai']) // export « bilan » du pressiomètre : la colonne « Essai » porte le nom du sondage

/** Export de synthèse du pressiomètre (« bilan ») : colonnes Em et Pl* ; seuls les paramètres du pressiomètre sont alors reconnus (P2 n'est pas le passant à 2 µm) */
export const isPressioBilan = (hdr: string[]) => hdr.some((h) => /^em\b/i.test(h.trim())) && hdr.some((h) => /^pl\*/i.test(h.trim()))

export function guess(h: string, onlyPressio = false): Map1 {
  if (/\*/.test(h)) return 'ignore' // Pl*, Pf* : valeurs nettes recalculées par l'application à partir de Pl, Pf et p0
  const n = normHeader(h)
  if (SMART_SD.has(n) || SD_EXTRA.has(n)) return 'sondage'
  if (Z_NAMES.has(n)) return 'z'
  const c = (SMART[n] ?? []).find((k) => !onlyPressio || k.startsWith('pressio.'))
  return c ? 'p:' + c : 'ignore'
}

/** Garde les lignes de mesure : avec une colonne « Type essai », seules les lignes « Essai » (pas Calibrage ni Etalonnage) */
export function rowKeeper(hdr: string[] | null): (r: string[]) => boolean {
  const i = hdr ? hdr.findIndex((h) => normHeader(h) === 'typeessai') : -1
  return i < 0 ? () => true : (r) => /^essai$/i.test((r[i] ?? '').trim())
}
