import { TEST, paramsOf, pv } from './catalog'
import { depthMax, outside, stratumRows, summarizeStratum } from './calc'
import { ok } from './geocore'
import { checkRefPlan } from './refplan'
import type { Project, Sondage } from './types'

export type Severity = 'err' | 'warn' | 'info'
export interface QcItem {
  sev: Severity; sdId: string; sdName: string; msg: string
  /** page cible */
  go: 'sondages' | 'mesures' | 'plan'; test?: string
}
const f2 = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })

export function runQc(p: Project): QcItem[] {
  const out: QcItem[] = []
  const names: Record<string, number> = {}
  p.sondages.forEach((sd) => { names[sd.name] = (names[sd.name] || 0) + 1 })
  const noXY: Sondage[] = []
  const lname = (id: string) => p.layers.find((l) => l.id === id)?.name ?? '?'
  const add = (sev: Severity, sd: Sondage, msg: string, go: QcItem['go'] = 'sondages', test?: string) =>
    out.push({ sev, sdId: sd.id, sdName: sd.name, msg, go, test })

  p.sondages.forEach((sd) => {
    if (names[sd.name] > 1) add('err', sd, `nom en double (${names[sd.name]} sondages « ${sd.name} »)`)
    const st = sd.strata.slice().sort((a, b) => a.top - b.top)
    if (!st.length) add('warn', sd, 'aucune strate définie')
    st.forEach((a, i) => {
      const nm = lname(a.layerId)
      if (!ok(a.top) || !ok(a.base) || a.base <= a.top) add('err', sd, `strate « ${nm} » invalide (toit ${f2(a.top)} · base ${f2(a.base)})`)
      else if (a.top < 0) add('warn', sd, `strate « ${nm} » commence au-dessus du terrain (toit ${f2(a.top)} m)`)
      const n = st[i + 1]
      if (n && ok(a.base) && ok(n.top)) {
        const d = a.base - n.top
        if (d > 0.01) add('warn', sd, `chevauchement de ${f2(d)} m entre « ${nm} » et « ${lname(n.layerId)} »`)
        else if (d < -0.01) add('info', sd, `vide de ${f2(-d)} m entre « ${nm} » et « ${lname(n.layerId)} »`)
      }
    })
    if (st.length && st[0].top > 0.01) add('info', sd, `aucune strate entre 0 et ${f2(st[0].top)} m`)
    Object.entries(outside(sd)).forEach(([k, n]) => add('warn', sd, `${n} mesure(s) « ${TEST[k].label} » hors de toute strate`, 'mesures', k))
    if (ok(sd.nappe) && sd.nappe < 0) add('err', sd, `profondeur de nappe négative (${f2(sd.nappe)} m)`)
    if (p.ngf && !ok(sd.zt)) add('info', sd, 'cote de tête non renseignée (affichage en repère relatif)')
    if (!ok(sd.x) || !ok(sd.y)) noXY.push(sd)
    const dm = depthMax(sd)
    void dm
    // valeurs extrêmes (> 3,2 σ) dans une strate
    sd.strata.forEach((a) => {
      summarizeStratum(p, sd, a).groups.forEach((g) =>
        g.params.forEach((q) => {
          const m = q.s
          if (!q.P.derived && m.n >= 6 && m.std && m.std > 0) {
            const z = Math.max((m.max - m.mean) / m.std, (m.mean - m.min) / m.std)
            if (z > 3.2) {
              const rows = stratumRows(sd.data[g.key] || [], a, sd.strata)
              let bz: number | null = null, bd = -1
              rows.forEach((r) => {
                const v = pv(g.key, q.P, r, { proj: p, sd })
                if (ok(v) && Math.abs(v - m.mean) > bd) { bd = Math.abs(v - m.mean); bz = r.z }
              })
              add('info', sd, `valeur extrême : ${g.label} · ${q.P.l} à ${bz !== null ? f2(bz) : '?'} m (écart > 3,2 σ dans « ${lname(a.layerId)} »)`, 'mesures', g.key)
            }
          }
        }),
      )
    })
  })
  if (noXY.length) {
    const first = noXY[0]
    out.push({ sev: 'info', sdId: first.id, sdName: noXY.length === 1 ? first.name : `${noXY.length} sondages`, msg: noXY.length === 1 ? 'implantation X/Y non renseignée (placement automatique)' : 'sans coordonnées X/Y : placés automatiquement sur le plan, groupés par ouvrage', go: 'plan' })
  }
  checkRefPlan(p).forEach((q) => out.push({ sev: q.sev, sdId: q.sdId, sdName: q.name, msg: q.msg, go: 'sondages' }))
  void paramsOf
  return out
}
