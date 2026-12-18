import { globalSummary } from '@/core/calc'
import { ok } from '@/core/geocore'
import { investigations } from '@/core/investig'
import { labInterp } from '@/core/labInterp'
import { gtrParCouche } from '@/features/raw/gtr'
import type { Project } from '@/core/types'
import { gdSynthese } from '@/features/guide/guide'
import { agressByLayer, agressPhrase } from '@/features/pages/Agress'
import { modelRows } from '@/features/pages/ModeleGeo'
import { visibleSondages } from '@/lib/useVisible'
import { useProject } from '@/store/project'
import { XA_LABEL } from '@/core/agress'

/**
 * Synthèse géotechnique envoyée à AppGeo pour son dossier de calcul (localStorage « appgeo.geodep.synthese.v1 »,
 * même origine quand GéoDépouillement est ouvert dans AppGeo). Ce sont les tableaux de la page Synthèse,
 * calculés sur tous les sondages du projet : campagne de reconnaissance, modèle géotechnique, nappe, agressivité.
 */
export const CLE = 'appgeo.geodep.synthese.v1'

const r = (v: number | null | undefined, d: number) => (ok(v) ? Math.round((v as number) * 10 ** d) / 10 ** d : null)
const borne = (a: number[]) => (a.length ? [r(Math.min(...a), 2), r(Math.max(...a), 2)] : null)
const caract = (s: { mean: number; std: number | null } | null) => (s ? (s.std !== null ? s.mean - s.std / 2 : s.mean) : null)

export function synthese(p: Project) {
  const list = visibleSondages(p, '')
  const gtrC = gtrParCouche(p, list)
  const interp = new Map(globalSummary(p, list).map((g) => [g.name.trim().toLowerCase(), labInterp(g.groups, g.clsPvs, gtrC.get(g.name.trim().toLowerCase()))]))
  const guide = gdSynthese(p, list)
  const agSol = agressByLayer(p, list, 'sol'), agEau = agressByLayer(p, list, 'eau')
  const modele = modelRows(p, list).map((m) => {
    const k = m.name.trim().toLowerCase(), ag = agSol.get(k)
    return {
      nom: m.name, couleur: m.color, desc: m.desc, base: borne(m.zb), baseNgf: borne(m.nb), baseOuverte: m.baseOpen,
      EM: r(m.em ? m.em.harm ?? m.em.mean : null, 1), pl: r(caract(m.pl), 2), pf: r(caract(m.pf), 2), nPressio: m.pl?.n ?? m.em?.n ?? 0,
      alpha: r(m.alpha.a, 2), alphaImpose: m.alpha.forced,
      commentaires: [m.com, ...(interp.get(k) ?? []), ...(guide.get(k) ?? []), ag ? agressPhrase('sol', ag.cls) : ''].filter(Boolean),
    }
  })
  const nappes = list.filter((s) => ok(s.nappe)).map((s) => ({ sondage: s.name, prof: r(s.nappe, 2), ngf: ok(s.zt) ? r((s.zt as number) - (s.nappe as number), 2) : null, date: s.nappeDate || '' }))
  const agr = (m: Map<string, { name: string; cls: number; n: number }>) => [...m.values()].map((g) => ({ couche: g.name, classe: XA_LABEL[g.cls], n: g.n }))
  return {
    format: 'appgeo-geodep-synthese', version: 1, modifie: new Date().toISOString(), projet: p.name,
    sondages: list.map((s) => ({ nom: s.name, x: r(s.x, 2), y: r(s.y, 2), zTN: r(s.zt, 2), groupe: s.grp || '' })),
    campagne: investigations(list).map((c) => ({ sondages: c.names, type: c.type, prof: c.prof, essais: c.essais, labo: c.labo })),
    modele, nappes,
    agressivite: { sol: agr(agSol), eau: agr(agEau), eauMax: agEau.size ? XA_LABEL[Math.max(...[...agEau.values()].map((g) => g.cls))] : null },
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
function publier() {
  try { localStorage.setItem(CLE, JSON.stringify(synthese(useProject.getState().project))) } catch { /* stockage plein ou refusé : le dossier gardera la synthèse précédente */ }
}
/** Publie maintenant, puis à chaque modification du projet (après une seconde de calme) */
export function demarrer() {
  publier()
  useProject.subscribe((s, avant) => { if (s.project !== avant.project) { clearTimeout(timer); timer = setTimeout(publier, 1000) } })
}
