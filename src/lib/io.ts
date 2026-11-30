import * as XLSX from 'xlsx'
import { CATALOG, TEST, fmtP } from '@/core/catalog'
import { globalSummary, groupsOf, summarizeStratum } from '@/core/calc'
import { ok } from '@/core/geocore'
import { toLegacyJson } from '@/core/normalize'
import type { Project, Sondage } from '@/core/types'

export function download(content: BlobPart, name: string, mime: string) {
  const a = document.createElement('a')
  const u = URL.createObjectURL(new Blob([content], { type: mime }))
  a.href = u; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(u), 2000)
}
export const slug = (s: string) => (s || 'projet').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase() || 'projet'
export const stamp = () => new Date().toISOString().slice(0, 10)

export const exportJson = (p: Project) => download(JSON.stringify(toLegacyJson(p)), `${slug(p.name)}_${stamp()}.json`, 'application/json')

const csvNum = (v: number | null | undefined, d: number | 'sci') => (!ok(v) ? '' : d === 'sci' ? v.toExponential(3).replace('.', ',') : v.toFixed((d as number) + 1).replace('.', ','))

export interface SynthRow {
  scope: string; sondage: string; groupe: string; couche: string; toit: number | null; base: number | null
  essai: string; param: string; unite: string; n: number; mean: string; std: string; min: string; max: string; harm: string; geo: string
}

/** Lignes de synthèse (par sondage, par groupe, globale) */
export function synthRows(p: Project): SynthRow[] {
  const rows: SynthRow[] = []
  const emit = (scope: string, sdName: string, grp: string, layer: string, top: number | null, base: number | null, groups: ReturnType<typeof globalSummary>[number]['groups']) =>
    groups.forEach((g) => g.params.forEach((q) => rows.push({
      scope, sondage: sdName, groupe: grp, couche: layer, toit: top, base, essai: g.label, param: q.P.l, unite: q.P.u, n: q.s.n,
      mean: csvNum(q.s.mean, q.P.d), std: csvNum(q.s.std, q.P.d), min: csvNum(q.s.min, q.P.d), max: csvNum(q.s.max, q.P.d), harm: csvNum(q.s.harm, q.P.d), geo: csvNum(q.s.geo, q.P.d),
    })))
  for (const sd of p.sondages)
    for (const a of sd.strata.slice().sort((x, y) => x.top - y.top)) {
      const l = p.layers.find((x) => x.id === a.layerId)
      emit('Sondage', sd.name, sd.grp || '', l?.name ?? '?', a.top, a.base, summarizeStratum(p, sd, a).groups)
    }
  const grps = groupsOf(p)
  globalSummary(p, p.sondages).forEach((g) => emit('Global', g.sondages.join('+'), '', g.name, null, null, g.groups))
  grps.forEach((gn) => globalSummary(p, p.sondages.filter((s) => s.grp === gn)).forEach((g) => emit('Groupe', g.sondages.join('+'), gn, g.name, null, null, g.groups)))
  return rows
}
const HEAD = ['Portée', 'Sondage', 'Groupe', 'Couche', 'Toit (m)', 'Base (m)', 'Essai', 'Paramètre', 'Unité', 'n', 'Moyenne', 'Écart-type', 'Min', 'Max', 'Moy. harmonique', 'Moy. géométrique']
const asArr = (r: SynthRow) => [r.scope, r.sondage, r.groupe, r.couche, ok(r.toit) ? String(r.toit).replace('.', ',') : '', ok(r.base) ? String(r.base).replace('.', ',') : '', r.essai, r.param, r.unite, r.n, r.mean, r.std, r.min, r.max, r.harm, r.geo]

export function exportSynthCsv(p: Project) {
  const q = (v: unknown) => { const s = String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
  const lines = [HEAD, ...synthRows(p).map(asArr)]
  download('﻿' + lines.map((r) => r.map(q).join(';')).join('\r\n'), `${slug(p.name)}_synthese_${stamp()}.csv`, 'text/csv;charset=utf-8')
  return lines.length - 1
}

/** Classeur Excel : synthèse + un onglet par essai renseigné (valeurs mesurées et calculées) */
export function exportXlsx(p: Project) {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HEAD, ...synthRows(p).map(asArr)]), 'Synthèse')
  for (const t of CATALOG) {
    const rows = p.sondages.flatMap((sd) => (sd.data[t.key] || []).map((r) => ({ sd, r })))
    if (!rows.length) continue
    const head = ['Sondage', 'Groupe', 'z (m)', ...t.cols.map((c) => `${c.l}${c.u ? ` (${c.u})` : ''}`)]
    const aoa = [head, ...rows.map(({ sd, r }) => [sd.name, sd.grp || '', r.z, ...t.cols.map((c) => r[c.k] ?? '')])]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), t.label.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))
  }
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  download(out, `${slug(p.name)}_${stamp()}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}

/* ---------- Lecture de tableaux collés / fichiers ---------- */
export function splitCells(line: string): string[] {
  const c = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : line.includes(',') && /\d\.\d/.test(line) ? line.split(',') : line.trim().split(/\s+/)
  return c.map((x) => x.trim().replace(/^"|"$/g, ''))
}
export const parseNum = (s: string): number | null => {
  if (s == null) return null
  const t = String(s).trim().replace(/\s/g, '').replace(',', '.')
  if (t === '' || t === '-' || t === '–') return null
  const v = Number(t)
  return isFinite(v) ? v : null
}
export function readText(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(String(fr.result))
    fr.onerror = () => rej(fr.error)
    fr.readAsText(file)
  })
}
export const sdByName = (p: Project, name: string): Sondage | undefined => p.sondages.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase())
export { fmtP, TEST }
