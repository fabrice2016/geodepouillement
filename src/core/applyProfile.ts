import type { Layer, Project, Sondage, Stratum } from './types'
import { ok, uid } from './geocore'

/** Couches d'un profil, triées par toit puis base ; seules celles qui ont une limite basse (ou la dernière) comptent */
export function profileLayers(p: Project, profId: string): Layer[] {
  return p.layers.filter((l) => l.prof === profId).sort((a, b) => (a.top ?? a.base ?? 1e9) - (b.top ?? b.base ?? 1e9))
}

/** Profondeur atteinte par un sondage : plus grande profondeur de mesure, sinon base des strates */
export function sondageDepth(sd: Sondage): number {
  let m = 0
  for (const rows of Object.values(sd.data ?? {})) for (const r of rows as unknown as Record<string, unknown>[]) {
    for (const k of ['z', 'z1', 'zb', 'base']) { const v = r[k]; if (ok(v) && v > m) m = v }
  }
  if (!m) m = sd.strata.reduce((x, t) => Math.max(x, t.base), 0)
  return m
}

/** Strates d'un profil pour un sondage de profondeur `depth` (0 = inconnue) ; null si aucune limite n'est définie */
export function strataFromProfile(layers: Layer[], depth: number): Stratum[] | null {
  const ls = layers.filter((l) => ok(l.base) || ok(l.top))
  if (!ls.length) return null
  const out: Stratum[] = []
  let top = 0
  ls.forEach((l, i) => {
    const t = ok(l.top) ? l.top : top
    let b = ok(l.base) ? l.base : i === ls.length - 1 ? (depth > t ? depth : t + 2) : t
    if (depth > 0) { if (t >= depth) return; b = Math.min(b, depth) }
    if (b <= t) return
    out.push({ id: uid('T'), layerId: l.id, top: t, base: b })
    top = b
  })
  return out.length ? out : null
}

export type ApplyMode = 'replace' | 'empty'
/** Applique un profil à des sondages (strates + profil du groupe). Retourne le nombre de sondages modifiés. */
export function applyProfile(d: Project, profId: string, ids: string[], mode: ApplyMode, setGroupProfile: boolean): { done: number; skipped: number } {
  const layers = profileLayers(d, profId)
  let done = 0, skipped = 0
  const groups = new Set<string>()
  for (const id of ids) {
    const s = d.sondages.find((x) => x.id === id)
    if (!s) continue
    if (setGroupProfile && s.grp) groups.add(s.grp)
    if (mode === 'empty' && s.strata.length) { skipped++; continue }
    const st = strataFromProfile(layers, sondageDepth(s))
    if (!st) { skipped++; continue }
    s.strata = st
    done++
  }
  if (setGroupProfile) groups.forEach((g) => { d.gprof[g] = profId })
  return { done, skipped }
}
