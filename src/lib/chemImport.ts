/**
 * Rapports d'analyses chimiques (agressivité des sols et eaux vis-à-vis du béton, PDF type ALS) : lecture des échantillons,
 * rattachement aux sondages d'après la désignation, puis enregistrement dans les essais « agsol » / « ageau ».
 * Utilisé par l'aperçu « Laboratoire » de l'import unique (avec les PV de laboratoire).
 */
import { matchSondage, parseAls, type AlsSample } from '@/core/alsParse'
import { ok } from '@/core/geocore'
import type { Project, Row } from '@/core/types'
import type { Draft } from 'immer'

export type ChemRow = AlsSample & { on: boolean; sdId?: string }
export interface ChemModel { ref?: string; projet?: string; file: string; rows: ChemRow[]; bad: string[] }
export const CHEM_KEY = { sol: 'agsol', eau: 'ageau' } as const

/** Un PDF est un rapport d'analyses chimiques s'il donne au moins un paramètre d'agressivité */
export const isChem = (lines: Parameters<typeof parseAls>[0]) => {
  try { return parseAls(lines).samples.some((s) => ['SO4', 'BG', 'pH', 'CO2', 'NH4', 'Mg'].some((k) => k in s.vals)) } catch { return false }
}

/** Échantillons des rapports, rattachés aux sondages du projet ; une eau sans profondeur prend la nappe du sondage */
export function chemModel(reps: { name: string; lines: Parameters<typeof parseAls>[0] }[], project: Project): ChemModel {
  const rows: ChemRow[] = [], bad: string[] = []
  let ref: string | undefined, projet: string | undefined
  for (const f of reps) {
    const rep = parseAls(f.lines)
    if (!rep.samples.length) { bad.push(f.name); continue }
    ref = ref ?? rep.ref; projet = projet ?? rep.projet
    rep.samples.forEach((s) => {
      const sdId = matchSondage(s.sd, project.sondages), sd = project.sondages.find((q) => q.id === sdId)
      const z0 = s.z0 ?? (s.type === 'eau' && sd && ok(sd.nappe) ? (sd.nappe as number) : undefined)
      rows.push({ ...s, z0, on: Object.keys(s.vals).some((k) => k !== 'MS'), sdId })
    })
  }
  return { ref, projet, file: reps.map((f) => f.name).join(', '), rows, bad }
}

export const chemToTake = (rows: ChemRow[]) => rows.filter((r) => r.on && r.sdId)

/** Enregistre les échantillons cochés ; un essai du même sondage à la même profondeur est remplacé. Renvoie le nombre d'échantillons repris. */
export function applyChem(d: Draft<Project>, rows: ChemRow[]) {
  const take = chemToTake(rows)
  take.forEach((s) => {
    const sd = d.sondages.find((q) => q.id === s.sdId); if (!sd) return
    const key = CHEM_KEY[s.type], row: Row = { z: s.z0 ?? 0 } as Row
    if (ok(s.z1)) row.zb = s.z1 as number
    Object.entries(s.vals).forEach(([k, v]) => { row[k] = v.v; if (v.lt) row['lt_' + k] = 1 })
    if (s.xaLab !== null) row.xaLab = s.xaLab
    const list = (sd.data[key] ||= [])
    const same = list.findIndex((q) => Math.abs(q.z - row.z) < 0.005 && (q.zb ?? null) === (row.zb ?? null))
    if (same >= 0) list[same] = row as never; else list.push(row as never)
    list.sort((a, b) => a.z - b.z)
  })
  return take.length
}
