import { pfNet, plNet } from '@/core/raw/net'
import type { Draft } from 'immer'
import { engine, type Essai, type RawResult, type Sonde } from '@/core/raw/api'
import { ok } from '@/core/geocore'

const rd = (v: number, d: number) => Number(v.toFixed(d))
const M = () => engine.METHODES.pressio

/** p1 / p2 déplacés librement (val = pression, MPa) : aimantation au palier le plus proche selon `mode` */
function bornesLibre(bo: Essai['bornes'] & Record<string, any>, R: RawResult, id: 'i1' | 'i2', x: number, mode: 'near' | 'always' | 'never') {
  const P = (R.pts as { P: number }[]).map((q) => q.P), n = R.n as number
  if (!ok(x) || n < 4) return false
  x = Math.max(P[0], Math.min(P[n - 1], x))
  let bi = 0, bd = Infinity
  P.forEach((q, i) => { if (Math.abs(q - x) < bd) { bd = Math.abs(q - x); bi = i } })
  const snap = mode === 'always' || (mode === 'near' && bd <= 0.012 * (P[n - 1] - P[0]))
  if (snap) x = P[bi]
  if (id === 'i1' && !(x < (R.p2 as number) - 1e-6)) return false
  if (id === 'i2' && !(x > (R.p1 as number) + 1e-6)) return false
  const b = { i1: R.i1 as number, i2: R.i2 as number }
  b[id] = bi
  if (id === 'i1' && b.i1 > b.i2 - 1) b.i1 = b.i2 - 1
  if (id === 'i2' && b.i2 < b.i1 + 1) b.i2 = b.i1 + 1
  const c = M().clampB(b, n)
  bo.auto = false; bo.i1 = c.i1; bo.i2 = c.i2
  bo[id === 'i1' ? 'p1v' : 'p2v'] = snap ? null : rd(x, 4)
  return true
}

/** Déplace une borne : pf (MPa), ou p1 / p2 (libre : pression en MPa ; sinon : indice de palier) */
export function applyBorne(d: Draft<Essai>, R: RawResult, id: 'i1' | 'i2' | 'pf', val: number, libre: boolean, snap: 'near' | 'always' | 'never' = 'near') {
  const bo = d.bornes as Essai['bornes'] & Record<string, any>
  if (id === 'pf') {
    if (!ok(val)) return
    if (snap === 'always') {
      const P = (R.pts as { P: number }[]).map((q) => q.P).filter(ok)
      if (P.length) val = P.reduce((a, q) => (Math.abs(q - val) < Math.abs(a - val) ? q : a), P[0])
    }
    bo.pf = rd(val, 4)
    return
  }
  if (libre) { bornesLibre(bo, R, id, val, snap); return }
  const b = { i1: R.i1 as number, i2: R.i2 as number }
  if (b[id] === val) return
  b[id] = val
  if (id === 'i1' && b.i1 > b.i2 - 1) b.i1 = b.i2 - 1
  if (id === 'i2' && b.i2 < b.i1 + 1) b.i2 = b.i1 + 1
  const c = M().clampB(b, R.n as number)
  bo.auto = false; bo.i1 = c.i1; bo.i2 = c.i2
  bo[id === 'i1' ? 'p1v' : 'p2v'] = null
}

export const emPlRead = (r: number | null) => (!ok(r) ? null : r < 8 ? 'inférieur à la plage normalement consolidée (8 à 15)' : r <= 15 ? 'normalement consolidé (8 à 15)' : 'surconsolidé ou altéré (> 15)')

export interface QcLine { ok: boolean; t: string; s: string }
/** Contrôles de qualité d'un essai pressiométrique */
export function qcItems(e: Essai, R: RawResult, sonde: Sonde | undefined): QcLine[] {
  const it: QcLine[] = []
  const f = (v: number, d = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: d })
  if (ok(R.p2)) it.push({ ok: (R.nseg as number) >= 3, t: 'Plage pseudo-élastique', s: `${R.nseg} intervalle${(R.nseg as number) > 1 ? 's' : ''} ≥ 3 requis` })
  it.push({ ok: ok(R.Vc) && (R.Vc as number) > 0, t: 'Étalonnage sonde valide', s: sonde ? sonde.nom : 'Aucune sonde rattachée' })
  const out = R.out as Record<string, number>
  if (ok(out.EM) && (plNet(out) ?? 0) > 0) { const rn = out.EM / (plNet(out) as number); it.push({ ok: rn >= 8 && rn <= 15, t: 'Rapport EM / p*LM (guide)', s: `${f(rn, 1)} : ${emPlRead(rn)}` }) }
  if (ok(out.EM) && ok(out.Pl)) { const r = out.EM / out.Pl; it.push({ ok: r >= 3 && r <= 30, t: 'Rapport EM/pLM cohérent', s: `${f(r, 1)}${r >= 3 && r <= 30 ? '' : ' : hors de la plage usuelle 3 à 30'}` }) }
  const pl = R.pl as { mode: string } | undefined
  if (pl) it.push({ ok: pl.mode === 'directe', t: pl.mode === 'directe' ? 'pLM mesurée' : pl.mode === 'dernier palier' ? 'pLM non atteinte : dernier palier retenu' : 'pLM extrapolée', s: ok(R.VL) ? `V max ${f(Math.max(...(R.pts as { V: number }[]).map((q) => q.V)), 0)} cm³ ${pl.mode === 'directe' ? '≥' : '<'} VL ${f(R.VL as number, 0)} cm³` : '' })
  if (plNet(out) !== null && pfNet(out) !== null) { const r = (plNet(out) as number) / (pfNet(out) as number); if (isFinite(r)) it.push({ ok: r >= 1.3, t: 'Rapport pLM* / pfM*', s: `${f(r)}${r >= 1.3 ? ' ≥ 1,3' : ' < 1,3 : rupture brutale ou éclatement possible'}${r >= 1.7 && r <= 2.0 ? ' · dans la plage usuelle du guide (1,7 à 2,0)' : ' · plage usuelle du guide : 1,7 à 2,0'}` }) }
  return it
}
