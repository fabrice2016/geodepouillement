import { SMART, SMART_SD, normHeader } from '@/core/catalog'
import { nameKey } from '@/lib/niveau'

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

/** Colonne dont la plupart des valeurs sont des noms de sondages du projet (si l'en-tête n'a pas été reconnu) : indice, ou -1 */
export function sondageColumnByContent(body: string[][], maps: Map1[], names: string[]): number {
  const known = new Set(names.map(nameKey))
  let best = -1, share = 0.6
  maps.forEach((m, i) => {
    if (m !== 'ignore') return
    const v = body.map((r) => (r[i] ?? '').trim()).filter(Boolean)
    if (!v.length) return
    const s = v.filter((x) => known.has(nameKey(x))).length / v.length
    if (s >= share) { best = i; share = s }
  })
  return best
}

/**
 * Bilan du pressiomètre déjà dépouillé ailleurs : Pl* et Pf* du fichier sont conservés tels quels.
 * L'application les calcule par Pl* = Pl − p0 et Pf* = Pf − p0 ; on retrouve donc le p0 de chaque ligne (Pl − Pl*, sinon Pf − Pf*),
 * saisi ensuite dans la colonne p0, modifiable. Renvoie null si le fichier n'a ni Pl*, ni Pf*. Un p0 nul ou négatif n'est pas retenu.
 */
export function p0FromNet(hdr: string[], num: (s: string) => number | null): ((r: string[]) => number | null) | null {
  const at = (re: RegExp) => hdr.findIndex((h) => re.test(h.trim()))
  const pl = at(/^pl\b(?!\*)/i), pls = at(/^pl\*/i), pf = at(/^pf\b(?!\*)/i), pfs = at(/^pf\*/i)
  const pair = [[pl, pls], [pf, pfs]].filter(([a, b]) => a >= 0 && b >= 0)
  if (!pair.length) return null
  return (r) => {
    for (const [a, b] of pair) {
      const g = num(r[a] ?? ''), n = num(r[b] ?? '')
      if (g !== null && n !== null) { const p0 = Math.round((g - n) * 1000) / 1000; return p0 > 0 ? p0 : null }
    }
    return null
  }
}

/** Garde les lignes de mesure : avec une colonne « Type essai », seules les lignes « Essai » (pas Calibrage ni Etalonnage) */
export function rowKeeper(hdr: string[] | null): (r: string[]) => boolean {
  const i = hdr ? hdr.findIndex((h) => normHeader(h) === 'typeessai') : -1
  return i < 0 ? () => true : (r) => /^essai$/i.test((r[i] ?? '').trim())
}
