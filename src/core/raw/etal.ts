/** Étalonnage à vide d'un forage MWD (enregistrements TC / TD = début, TF / TCF = fin) */
export interface EtalRec { fname?: string; name?: string; date?: string; rows: Record<string, number | null>[] }
export const ETAL_PH = { d: 'début', f: 'fin' } as const
const ok = (v: unknown): v is number => typeof v === 'number' && isFinite(v)

/** Valeur d'étalonnage retenue = médiane de l'enregistrement, hors les 10 premiers cm (régime transitoire), arrondie (VIA à l'unité, pressions au centième) */
export function medianeEtal(rows: readonly object[], k: string): number | null {
  const R = rows as Record<string, unknown>[]
  const v = R.filter((r) => ok(r.z) && (r.z as number) >= 0.1 && ok(r[k])).map((r) => r[k] as number).sort((a, b) => a - b)
  if (!v.length) return null
  const m = v[Math.floor((v.length - 1) / 2)]
  return +m.toFixed(k === 'VIA' ? 0 : 2)
}
