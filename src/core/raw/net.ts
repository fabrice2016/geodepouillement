/**
 * Pl* et Pf* d'un essai pressiométrique brut : valeur imposée (bilan déjà dépouillé : out.Pls / out.Pfs, conservées telles quelles),
 * sinon Pl − p0 et Pf − p0. `p0` : contrainte retenue (par défaut out.p0) ; null si elle manque.
 */
type Out = Record<string, number | null | undefined>
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
export const plNet = (out: Out, p0: number | null | undefined = out.p0): number | null => (num(out.Pls) && out.Pls > 0 ? out.Pls : num(out.Pl) && num(p0) ? out.Pl - p0 : null)
export const pfNet = (out: Out, p0: number | null | undefined = out.p0): number | null => (num(out.Pfs) && out.Pfs > 0 ? out.Pfs : num(out.Pf) && num(p0) ? out.Pf - p0 : null)
