import { paramsOf, pv } from '@/core/catalog'
import { stats, stratumRows } from '@/core/calc'
import { ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { gdFam } from '@/features/guide/guide'

/** Lignes du modèle géotechnique (calcul seul, sans interface) : une ligne par couche ou par formation */
/** Coefficient rhéologique de Ménard suggéré d'après la famille de sol et EM / pl* (NF P 94-261, tableau usuel) */
export function alphaOf(name: string, r: number | null): { a: number | null; why: string } {
  const fam = gdFam(name)
  const n = name.toLowerCase()
  if (/tourbe/.test(n)) return { a: 1, why: 'tourbe' }
  if (!ok(r)) return { a: null, why: 'EM / pl* inconnu' }
  if (fam === 'argile') return r > 16 ? { a: 1, why: 'argile surconsolidée (EM/pl* > 16)' } : r >= 9 ? { a: 2 / 3, why: 'argile normalement consolidée (9 à 16)' } : { a: 1 / 2, why: 'argile sous-consolidée ou remaniée (< 9)' }
  if (fam === 'sable') { if (/grav|galet|ballast/.test(n)) return r > 10 ? { a: 1 / 3, why: 'grave surconsolidée (> 10)' } : { a: 1 / 4, why: 'grave normalement consolidée (≤ 10)' }; return r > 12 ? { a: 1 / 2, why: 'sable surconsolidé (> 12)' } : { a: 1 / 3, why: 'sable normalement consolidé (≤ 12)' } }
  if (fam === 'marne' || fam === 'craie') return { a: 2 / 3, why: 'marne, craie ou roche altérée' }
  return r > 16 ? { a: 1, why: 'surconsolidé (EM/pl* > 16)' } : r >= 9 ? { a: 2 / 3, why: 'normalement consolidé (9 à 16)' } : { a: 1 / 2, why: 'sous-consolidé ou remanié (< 9)' }
}

export interface ModelRow { id: string; name: string; /** couches regroupées (par formation) */ couches: string[]; /** ligne d'une formation : description, commentaires et α propres à la formation */ form: boolean; color: string; desc: string; com: string; zb: number[]; nb: number[]; baseOpen: boolean; em: ReturnType<typeof stats>; pl: ReturnType<typeof stats>; pf: ReturnType<typeof stats>; alpha: { a: number | null; why: string; forced: boolean } }

/** Lignes du modèle géotechnique, par couche (défaut) ou par formation (`by: 'formation'` : couches de même formation regroupées, sans formation la couche reste seule) */
export function modelRows(project: Project, list: Sondage[], by: 'couche' | 'formation' = 'couche'): ModelRow[] {
  const keyOf = (L: { name: string; form?: string }) => (by === 'formation' ? L.form?.trim() || L.name : L.name)
  const FI = new Map((project.formations ?? []).map((f) => [f.name.trim().toLowerCase(), f]))
  const P = Object.fromEntries(paramsOf('pressio').map((q) => [q.id, q]))
  const out = new Map<string, ModelRow & { _em: number[]; _pl: number[]; _pf: number[] }>()
  for (const sd of list) {
    const st = [...sd.strata].sort((a, b) => a.top - b.top)
    st.forEach((t, i) => {
      const L = project.layers.find((l) => l.id === t.layerId); if (!L) return
      const nm = keyOf(L), k = nm.trim().toLowerCase(), fo = by === 'formation' && !!L.form?.trim(), fi = fo ? FI.get(k) : undefined
      let g = out.get(k)
      if (!g) { g = { id: L.id, name: nm, couches: [], form: fo, color: L.color, desc: (fo ? fi?.desc : L.desc) ?? '', com: (fo ? fi?.com : L.com) ?? '', zb: [], nb: [], baseOpen: false, em: null, pl: null, pf: null, alpha: { a: null, why: '', forced: false }, _em: [], _pl: [], _pf: [] }; out.set(k, g) }
      if (!g.couches.includes(L.name)) g.couches.push(L.name)
      g.zb.push(t.base)
      if (ok(sd.zt)) g.nb.push(sd.zt - t.base)
      if (i === st.length - 1) g.baseOpen = true // base non atteinte dans au moins un sondage
      const rows = stratumRows(sd.data.pressio ?? [], t, st)
      const ctx = { proj: project, sd }
      rows.forEach((r) => {
        const e = pv('pressio', P.EM, r, ctx), l = pv('pressio', P.Pls, r, ctx), q = pv('pressio', P.Pfs, r, ctx)
        if (ok(e) && e > 0) g!._em.push(e); if (ok(l) && l > 0) g!._pl.push(l); if (ok(q) && q > 0) g!._pf.push(q)
      })
    })
  }
  const order = project.layers.map((l) => keyOf(l).trim().toLowerCase())
  return [...out.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([, g]) => {
    const em = stats(g._em), pl = stats(g._pl), pf = stats(g._pf)
    const L = project.layers.find((l) => l.id === g.id), imp = g.form ? FI.get(g.name.trim().toLowerCase())?.alpha : L?.alpha
    const sug = alphaOf(g.form ? [g.name, ...g.couches].join(' ') : g.name, em?.harm && pl?.mean ? em.harm / pl.mean : null) // formation : famille de sol lue sur les noms des couches
    return { ...g, em, pl, pf, alpha: ok(imp) ? { a: imp as number, why: 'valeur imposée', forced: true } : { ...sug, forced: false } }
  })
}


/* ------------------------------------------------------------ formation : faciès condensés */

export { fusionLignes } from '@/features/guide/fusion'

const COULEURS = /^(brun|brune|brunâtre|marron|beige|orangé|orangée|orange|ocre|jaune|jaunâtre|gris|grise|grisâtre|noir|noire|noirâtre|blanc|blanche|blanchâtre|rouge|rougeâtre|roux|rousse|vert|verte|verdâtre|bleu|bleue|bleuté|bleutée|bariolé|bariolée|clair|claire|foncé|foncée|sombre)$/i
const LIENS = new Set(['à', 'a', 'avec', 'de', 'du', 'des', 'et', 'en', 'peu', 'très', 'légèrement', 'localement', 'parfois'])

/**
 * Faciès d'une formation résumés sans répétition : regroupés par nature principale (premier mot : Sable, Craie,
 * Remblais…), avec leurs qualificatifs distincts (fin, graveleux, à silex…) puis leurs teintes distinctes.
 * Ex. « Sable fin à silex », « Sable à silex marron », « Sable graveleux marron-clair à orangé »
 *  → « Sable fin, à silex, graveleux (marron, orangé) ».
 */
export function resumeFacies(couches: string[]): string {
  const grp = new Map<string, { nom: string; q: string[]; c: string[] }>()
  for (const f of couches) {
    const w = f.trim().split(/\s+/).filter(Boolean)
    if (!w.length) continue
    const k = w[0].toLowerCase()
    const g = grp.get(k) ?? { nom: w[0][0].toUpperCase() + w[0].slice(1), q: [], c: [] }
    grp.set(k, g)
    const add = (arr: string[], v: string) => { if (!arr.some((x) => x.toLowerCase() === v.toLowerCase())) arr.push(v) }
    for (let i = 1; i < w.length; i++) {
      const x = w[i].replace(/[,;.]$/, ''), lx = x.toLowerCase()
      const parts = lx.split('-')
      if (parts.every((p) => COULEURS.test(p))) { parts.filter((p) => !/^(clair|claire|foncé|foncée|sombre)$/.test(p) || parts.length === 1).forEach((p) => add(g.c, p)); continue }
      if (LIENS.has(lx)) {
        // « à silex », « avec cailloutis » : le lien reste attaché au mot suivant ; « marron à orangé » : simple plage de teintes
        const nx = w[i + 1]?.toLowerCase()
        if (nx && !nx.split('-').every((p) => COULEURS.test(p)) && !LIENS.has(nx)) { add(g.q, `${lx} ${w[i + 1]}`); i++ }
        continue
      }
      add(g.q, lx)
    }
  }
  return [...grp.values()].map((g) => `${g.nom}${g.q.length ? ' ' + g.q.join(', ') : ''}${g.c.length ? ` (${g.c.join(', ')})` : ''}`).join(' ; ')
}
