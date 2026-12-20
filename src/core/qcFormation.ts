import { ok } from './geocore'
import type { Layer, Project, Sondage } from './types'

/** Contrôles de cohérence liés aux formations (affichés dans Aperçu avec les autres contrôles) */
export interface QcFormItem {
  sev: 'err' | 'warn' | 'info'; sdId: string; sdName: string; msg: string
  go: 'sondages' | 'mesures' | 'referentiel'; test?: string
}

const f2 = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const formOf = (l: Layer | undefined) => l?.form?.trim() || ''
const pluriel = (n: number, s: string, p = s + 's') => `${n} ${n > 1 ? p : s}`

/** 1. Faciès utilisés sans formation, alors que d'autres faciès du projet en ont une */
function faciesSansFormation(p: Project): QcFormItem[] {
  const used = new Map<string, Sondage[]>()
  p.sondages.forEach((sd) => sd.strata.forEach((s) => { const l = used.get(s.layerId) ?? []; if (!l.includes(sd)) l.push(sd); used.set(s.layerId, l) }))
  const layers = p.layers.filter((l) => used.has(l.id))
  if (!layers.some((l) => formOf(l))) return []
  return layers.filter((l) => !formOf(l)).map((l) => {
    const sds = used.get(l.id)!
    return { sev: 'warn', sdId: sds[0].id, sdName: `Faciès « ${l.name} »`, go: 'referentiel',
      msg: `sans formation, alors que les autres faciès en ont une (${pluriel(sds.length, 'sondage')} : ${sds.slice(0, 4).map((s) => s.name).join(', ')}${sds.length > 4 ? '…' : ''}) : il est exclu des regroupements par formation` }
  })
}

/** Toit de chaque formation dans un sondage (première apparition) */
function toits(p: Project, sd: Sondage): Map<string, number> {
  const m = new Map<string, number>()
  sd.strata.forEach((s) => {
    const f = formOf(p.layers.find((l) => l.id === s.layerId))
    if (f && ok(s.top) && (!m.has(f) || s.top < m.get(f)!)) m.set(f, s.top)
  })
  return m
}

/** 2. Ordre de deux formations inversé dans un sondage par rapport à la majorité des autres */
function ordreInverse(p: Project): QcFormItem[] {
  const T = p.sondages.map((sd) => ({ sd, t: toits(p, sd) }))
  const votes = new Map<string, { ab: Sondage[]; ba: Sondage[] }>()   // clé « A|B » avec A < B (ordre alphabétique)
  T.forEach(({ sd, t }) => {
    const fs = [...t.keys()].sort()
    fs.forEach((a, i) => fs.slice(i + 1).forEach((b) => {
      const ta = t.get(a)!, tb = t.get(b)!
      if (Math.abs(ta - tb) < 0.01) return
      const v = votes.get(a + '|' + b) ?? { ab: [], ba: [] }
      ;(ta < tb ? v.ab : v.ba).push(sd); votes.set(a + '|' + b, v)
    }))
  })
  const out: QcFormItem[] = []
  votes.forEach((v, k) => {
    const [a, b] = k.split('|')
    const maj = v.ab.length >= v.ba.length ? v.ab : v.ba, min = maj === v.ab ? v.ba : v.ab
    // une inversion n'est signalée que face à une majorité nette (au moins 2 sondages et le double des cas inverses)
    if (!min.length || maj.length < 2 || maj.length < 2 * min.length) return
    const [haut, bas] = maj === v.ab ? [a, b] : [b, a]
    min.forEach((sd) => out.push({ sev: 'warn', sdId: sd.id, sdName: sd.name, go: 'sondages',
      msg: `« ${bas} » au-dessus de « ${haut} », alors que « ${haut} » est au-dessus dans ${pluriel(maj.length, 'sondage')} (${maj.slice(0, 4).map((s) => s.name).join(', ')}${maj.length > 4 ? '…' : ''})` }))
  })
  return out
}

/** 3. Valeurs pressiométriques atypiques dans une formation par ailleurs homogène (écart robuste sur le logarithme) */
const N_MIN = 8, Z_LIM = 3.5, S_MIN = 0.08   // S_MIN : dispersion plancher en log10 (≈ ± 20 %), évite d'alerter sur une formation très homogène
const PL_DECOMP = 0.3, EMPL_DECOMP = 5         // déjà signalé comme zone décomprimée par runQc
function pressioAtypique(p: Project): QcFormItem[] {
  type Pt = { sd: Sondage; z: number; EM: number; Pl: number }
  const parF = new Map<string, Pt[]>()
  p.sondages.forEach((sd) => (sd.data.pressio ?? []).forEach((r) => {
    if (!ok(r.z) || !ok(r.EM) || !ok(r.Pl) || r.EM <= 0 || r.Pl <= 0) return
    const s = sd.strata.find((q) => r.z >= q.top && r.z < q.base) ?? sd.strata.find((q) => Math.abs(r.z - q.base) < 1e-6)
    const f = formOf(p.layers.find((l) => l.id === s?.layerId))
    if (!f) return
    const l = parF.get(f) ?? []; l.push({ sd, z: r.z, EM: r.EM, Pl: r.Pl }); parF.set(f, l)
  }))
  const med = (a: number[]) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
  const out: QcFormItem[] = []
  const P = [
    { k: 'EM', l: 'EM', u: ' MPa', v: (q: Pt) => q.EM },
    { k: 'Pl', l: 'pLM', u: ' MPa', v: (q: Pt) => q.Pl },
    { k: 'r', l: 'EM/pLM', u: '', v: (q: Pt) => q.EM / q.Pl },
  ]
  parF.forEach((pts, f) => {
    if (pts.length < N_MIN) return
    const st = P.map((q) => {
      const L = pts.map((x) => Math.log10(q.v(x))), m = med(L)
      return { m, s: Math.max(1.4826 * med(L.map((x) => Math.abs(x - m))), S_MIN) }
    })
    pts.forEach((x) => {
      if (x.Pl < PL_DECOMP && x.EM / x.Pl < EMPL_DECOMP) return
      const hors = P.map((q, i) => ({ q, i, z: (Math.log10(q.v(x)) - st[i].m) / st[i].s })).filter((o) => Math.abs(o.z) > Z_LIM)
      if (!hors.length) return
      const txt = hors.map(({ q, i, z }) => `${q.l} = ${f2(q.v(x))}${q.u} (${z > 0 ? 'élevé' : 'faible'} ; médiane ${f2(10 ** st[i].m)})`).join(', ')
      out.push({ sev: 'info', sdId: x.sd.id, sdName: x.sd.name, go: 'mesures', test: 'pressio',
        msg: `valeur atypique dans « ${f} » à ${f2(x.z)} m : ${txt} sur ${pluriel(pts.length, 'essai')} de la formation` })
    })
  })
  return out
}

export function controlesFormations(p: Project): QcFormItem[] {
  return [...faciesSansFormation(p), ...ordreInverse(p), ...pressioAtypique(p)]
}
