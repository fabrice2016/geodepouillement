import type { TestGroup } from './calc'
import { ok } from './geocore'
import { GTR_NOM, gtrClass } from '@/features/raw/gtr'
const fmtNum = (v: number, d: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false })

/**
 * Interprétation usuelle des essais (labo et in situ hors pressiomètre) d'une couche, à partir des moyennes :
 * classes et qualificatifs repris des classifications courantes (GTR 2024, LPC, Terzaghi, ISRM).
 * Les phrases sont indicatives et destinées aux commentaires du modèle géotechnique.
 */
export function labInterp(groups: TestGroup[], clsPvs?: string[], raw?: { p2m: number | null; dmax: number | null; cu: number | null } | null): string[] {
  const M = (k: string, id: string) => { const p = groups.find((g) => g.key === k)?.params.find((q) => q.id === id); return p ? p.s : null }
  const m = (k: string, id: string) => M(k, id)?.mean ?? null
  const n = (v: number, d = 1) => fmtNum(v, Math.abs(v) >= 100 ? 0 : d)
  const out: string[] = []

  // identification
  const w = m('w', 'w') ?? m('gamma', 'w'), rhod = m('w', 'rhod') ?? m('gamma', 'rhod')
  const ip = m('atterberg', 'IPc'), wl = m('atterberg', 'wL'), ic = m('atterberg', 'IC')
  const vbs = m('vbs', 'VBS'), es = m('vbs', 'ES'), p80 = m('granulo', 'p80'), p2 = raw?.p2m ?? null // « < 2 µm » du tableau n'est pas le passant à 2 mm : celui-ci vient de la courbe (essais bruts)
  if (ok(w) || ok(rhod)) out.push([ok(w) ? `Teneur en eau naturelle moyenne w ≈ ${n(w)} %` : '', ok(rhod) ? `ρd ≈ ${n(rhod, 2)} Mg/m³` : ''].filter(Boolean).join(', '))
  if (ok(ip)) {
    const pl = ip <= 12 ? 'peu plastique' : ip <= 25 ? 'moyennement plastique' : ip <= 40 ? 'plastique' : 'très plastique'
    const cons = ok(ic) ? (ic < 0 ? ', état liquide' : ic < 0.25 ? ', consistance très molle' : ic < 0.5 ? ', consistance molle' : ic < 0.75 ? ', consistance ferme' : ic < 1 ? ', consistance très ferme' : ', consistance dure') : ''
    out.push(`Sol ${pl} (IP ≈ ${n(ip)} %${ok(wl) ? `, wL ≈ ${n(wl)} %` : ''}${ok(ic) ? `, IC ≈ ${n(ic, 2)}` : ''})${cons}`)
  }
  if (ok(vbs)) {
    const t = vbs <= 0.1 ? 'sol insensible à l’eau' : vbs <= 0.2 ? 'sol sableux sensible à l’eau' : vbs <= 1.5 ? 'sol sablo-limoneux' : vbs <= 2.5 ? 'sol sablo-argileux peu plastique' : vbs <= 6 ? 'sol limoneux de plasticité moyenne' : vbs <= 8 ? 'sol argileux' : 'sol très argileux'
    out.push(`VBS ≈ ${n(vbs, 2)} g/100 g : ${t}${ok(es) ? ` (ES ≈ ${n(es, 0)})` : ''}`)
  }
  if (ok(p80)) out.push(`Passant à 80 µm ≈ ${n(p80, 0)} %${ok(p2) ? `, à 2 mm ≈ ${n(p2, 0)} %` : ''}${p80 > 35 ? ' : sol fin' : p80 > 12 ? ' : sol sableux ou graveleux avec fines' : ' : sol sableux ou graveleux pauvre en fines'}`)
  const K = gtrClass(p80, p2, raw?.dmax ?? null, ip, vbs, raw?.cu ?? null) // p80 ≈ passant à 63 µm ; Dmax, Cu et passant à 2 mm lus sur les courbes granulométriques quand elles existent
  // classe inscrite sur le PV du laboratoire : lue d'abord, le calcul n'est qu'un repli
  if (clsPvs?.length) out.push(`Classe${clsPvs.length > 1 ? 's' : ''} GTR 2024 lue${clsPvs.length > 1 ? 's' : ''} sur le${clsPvs.length > 1 ? 's' : ''} PV du laboratoire : ${clsPvs.join(', ')}`)
  else if (K.cls && ok(p80)) out.push(`Classe GTR 2024 indicative : ${K.cls}${GTR_NOM[K.cls] ? ` (${GTR_NOM[K.cls].toLowerCase()})` : ''}${raw && (ok(raw.dmax) || ok(raw.cu)) ? ` (courbe : ${[ok(raw.dmax) ? `Dmax ≈ ${n(raw.dmax, 0)} mm` : '', ok(raw.cu) ? `Cu ≈ ${n(raw.cu, 1)}` : ''].filter(Boolean).join(', ')})` : ''}${K.miss?.length ? ` ; à préciser : ${K.miss.join(', ')}` : ''}`)
  const wopt = m('proctor', 'wopt')
  if (ok(w) && ok(wopt) && wopt > 0) {
    const r = w / wopt, st = r > 1.3 ? 'très humide (th)' : r > 1.1 ? 'humide (h)' : r >= 0.9 ? 'moyen (m)' : r >= 0.7 ? 'sec (s)' : 'très sec (ts)'
    out.push(`État hydrique ${st} : w / wOPN ≈ ${n(r, 2)} (wOPN ≈ ${n(wopt)} %)`)
  }
  const ipi = m('cbr', 'IPI'), cbr = m('cbr', 'CBR')
  if (ok(ipi) || ok(cbr)) out.push([ok(ipi) ? `IPI ≈ ${n(ipi, 0)}${ipi < 5 ? ' (traficabilité très difficile)' : ipi < 15 ? ' (traficabilité médiocre)' : ''}` : '', ok(cbr) ? `CBR ≈ ${n(cbr, 0)}` : ''].filter(Boolean).join(', '))

  // chimie
  const mo = m('chimie', 'MO'), ca = m('chimie', 'CaCO3')
  if (ok(mo)) out.push(`Matières organiques ≈ ${n(mo)} % : ${mo < 3 ? 'sol non organique' : mo < 10 ? 'sol faiblement organique (F11)' : mo < 30 ? 'sol moyennement organique (F12)' : 'sol très organique (F13)'}`)
  if (ok(ca)) out.push(`CaCO3 ≈ ${n(ca, 0)} % : ${ca < 10 ? 'non calcaire (argile, limon)' : ca < 30 ? 'argile marneuse' : ca < 70 ? 'marne' : ca < 90 ? 'calcaire marneux' : 'calcaire, craie'}`)

  // mécanique
  const cc = m('oedo', 'Cc'), cs = m('oedo', 'Cs'), sp = m('oedo', 'sigp'), e0 = m('oedo', 'e0')
  if (ok(cc)) {
    const t = cc < 0.02 ? 'incompressible' : cc < 0.05 ? 'très peu compressible' : cc < 0.1 ? 'peu compressible' : cc < 0.2 ? 'moyennement compressible' : cc < 0.3 ? 'assez fortement compressible' : cc < 0.5 ? 'très compressible' : 'extrêmement compressible'
    out.push(`Sol ${t} (Cc ≈ ${n(cc, 2)}${ok(cs) ? `, Cs ≈ ${n(cs, 3)}` : ''}${ok(e0) ? `, e0 ≈ ${n(e0, 2)}` : ''}${ok(sp) ? `, σ’p ≈ ${n(sp, 0)} kPa` : ''})`)
  }
  const cu = m('scisso', 'cu') ?? m('triax', 'cu') ?? m('cpt', 'cuC')
  if (ok(cu)) out.push(`Cohésion non drainée cu ≈ ${n(cu, 0)} kPa : ${cu < 25 ? 'très mou' : cu < 50 ? 'mou' : cu < 100 ? 'ferme' : cu < 200 ? 'raide' : 'très raide'}`)
  for (const k of ['triax', 'boite', 'phico'] as const) {
    const c = m(k, 'c'), phi = m(k, 'phi')
    if (ok(c) || ok(phi)) { out.push(`Cisaillement (${k === 'triax' ? 'triaxial' : k === 'boite' ? 'boîte' : 'phicomètre'}) : ${[ok(c) ? `c’ ≈ ${n(c, 0)} kPa` : '', ok(phi) ? `φ’ ≈ ${n(phi, 0)}°` : ''].filter(Boolean).join(', ')}`); break }
  }
  const rc = m('rc', 'Rc')
  if (ok(rc)) out.push(`Résistance en compression simple Rc ≈ ${n(rc)} MPa : ${rc < 1 ? 'roche extrêmement tendre' : rc < 5 ? 'roche très tendre' : rc < 25 ? 'roche tendre' : rc < 50 ? 'roche moyennement résistante' : rc < 100 ? 'roche résistante' : 'roche très résistante'} (ISRM)`)
  const la = m('lamde', 'LA'), mde = m('lamde', 'MDE')
  if (ok(la) || ok(mde)) out.push([ok(la) ? `LA ≈ ${n(la, 0)}` : '', ok(mde) ? `MDE ≈ ${n(mde, 0)}` : ''].filter(Boolean).join(', '))
  const fr = m('frdg', 'FR'), dg = m('frdg', 'DG')
  if (ok(fr) || ok(dg)) out.push(`Matériau rocheux : ${[ok(fr) ? `FR ≈ ${n(fr)}` : '', ok(dg) ? `DG ≈ ${n(dg)}` : ''].filter(Boolean).join(', ')}`)

  // in situ (hors pressiomètre, déjà détaillé)
  const N = m('spt', 'N')
  if (ok(N)) out.push(`SPT N ≈ ${n(N, 0)} : sol ${N < 4 ? 'très lâche' : N < 10 ? 'lâche' : N < 30 ? 'moyennement dense' : N < 50 ? 'dense' : 'très dense'}`)
  const qc = m('cpt', 'qc')
  if (ok(qc)) out.push(`Résistance de pointe CPT moyenne qc ≈ ${n(qc)} MPa`)
  const qd = m('pdg', 'qdu') ?? m('pdg', 'qd') ?? m('panda', 'qd')
  if (ok(qd)) out.push(`Résistance dynamique moyenne qd ≈ ${n(qd)} MPa`)
  const k = M('lefranc', 'k') ?? M('nasberg', 'k') ?? M('matsuo', 'k')
  if (k) { const v = k.geo ?? k.mean; out.push(`Perméabilité k ≈ ${v.toExponential(1).replace('.', ',')} m/s : ${v < 1e-9 ? 'pratiquement imperméable' : v < 1e-7 ? 'très peu perméable' : v < 1e-5 ? 'peu perméable' : v < 1e-3 ? 'moyennement perméable' : 'très perméable'}`) }
  return out
}
