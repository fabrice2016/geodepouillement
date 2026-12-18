import * as React from 'react'
import { ChevronDown, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { paramsOf, pv } from '@/core/catalog'
import { globalSummary, stats, stratumRows } from '@/core/calc'
import { labInterp } from '@/core/labInterp'
import { gtrParCouche } from '@/features/raw/gtr'
import { ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { gdFam, gdSynthese } from '@/features/guide/guide'
import { actions } from '@/store/project'
import { cn, fmtNum } from '@/lib/utils'
import { useUI } from '@/store/ui'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { RefBadge } from '@/components/common'
import { agressByLayer, agressPhrase } from './Agress'

/**
 * Modèle géotechnique au format des rapports : une ligne par couche, profondeur et cote de la base (min à max),
 * données pressiométriques moyennes (EM harmonique, pl* − σ/2, pf* − σ/2, α) et commentaires.
 */
const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !isFinite(v) ? '—' : fmtNum(v, d))
const range = (a: number[], d = 1) => (!a.length ? '—' : Math.abs(Math.max(...a) - Math.min(...a)) < 0.05 ? fmtNum(a[0], d) : `${fmtNum(Math.min(...a), d)} à ${fmtNum(Math.max(...a), d)}`)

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

interface Row { id: string; name: string; color: string; desc: string; com: string; zb: number[]; nb: number[]; baseOpen: boolean; em: ReturnType<typeof stats>; pl: ReturnType<typeof stats>; pf: ReturnType<typeof stats>; alpha: { a: number | null; why: string; forced: boolean } }

export function modelRows(project: Project, list: Sondage[]): Row[] {
  const P = Object.fromEntries(paramsOf('pressio').map((q) => [q.id, q]))
  const out = new Map<string, Row & { _em: number[]; _pl: number[]; _pf: number[] }>()
  for (const sd of list) {
    const st = [...sd.strata].sort((a, b) => a.top - b.top)
    st.forEach((t, i) => {
      const L = project.layers.find((l) => l.id === t.layerId); if (!L) return
      const k = L.name.trim().toLowerCase()
      let g = out.get(k)
      if (!g) { g = { id: L.id, name: L.name, color: L.color, desc: L.desc ?? '', com: L.com ?? '', zb: [], nb: [], baseOpen: false, em: null, pl: null, pf: null, alpha: { a: null, why: '', forced: false }, _em: [], _pl: [], _pf: [] }; out.set(k, g) }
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
  const order = project.layers.map((l) => l.name.trim().toLowerCase())
  return [...out.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([, g]) => {
    const em = stats(g._em), pl = stats(g._pl), pf = stats(g._pf)
    const L = project.layers.find((l) => l.id === g.id)
    const sug = alphaOf(g.name, em?.harm && pl?.mean ? em.harm / pl.mean : null)
    return { ...g, em, pl, pf, alpha: ok(L?.alpha) ? { a: L!.alpha as number, why: 'valeur imposée', forced: true } : { ...sug, forced: false } }
  })
}

const MG_COLS: [string, string][] = [['desc', 'Description du faciès / classe du sol'], ['zb', 'Prof. de la base (m)'], ['nb', 'Cote de la base (NGF)'], ['pressio', 'Données pressio, moyennes'], ['com', 'Commentaires']]
export function ModeleGeoCard({ project, list }: { project: Project; list: Sondage[] }) {
  const ui = useUI()
  const hid = ui.mgHideCols, off = ui.mgOffTests
  const sh = (k: string) => !hid.includes(k)
  const allTests = React.useMemo(() => {
    const m = new Map<string, string>([['pressio', 'Pressiomètre']])
    globalSummary(project, list).forEach((g) => g.groups.forEach((t) => m.set(t.key, t.label)))
    return [...m.entries()] as [string, string][]
  }, [project, list])
  const rows = React.useMemo(() => modelRows(project, list), [project, list])
  const agOff = useUI((u) => u.agOff) // échantillons exclus sur la page Essais au laboratoire
  const agr = React.useMemo(() => agressByLayer(project, list, 'sol', agOff), [project, list, agOff])
  const agrEau = React.useMemo(() => { const m = agressByLayer(project, list, 'eau', agOff); return m.size ? Math.max(...[...m.values()].map((q) => q.cls)) : null }, [project, list, agOff])
  const gtrC = React.useMemo(() => gtrParCouche(project, list), [project, list])
  const interp = React.useMemo(() => new Map(globalSummary(project, list).map((g) => [g.name.trim().toLowerCase(), labInterp(g.groups.filter((t) => !off.includes(t.key)), g.clsPvs, gtrC.get(g.name.trim().toLowerCase()))])), [project, list, off, gtrC])
  const guide = React.useMemo(() => gdSynthese(project, list), [project, list])
  const autoOf = (r: Row) => [...(interp.get(r.name.trim().toLowerCase()) ?? []), ...(guide.get(r.name.trim().toLowerCase()) ?? []), agrOf(r.name), r.baseOpen && r.zb.length ? 'Base de la couche non atteinte dans au moins un sondage' : ''].filter(Boolean)
  const agrOf = (name: string) => { const g = agr.get(name.trim().toLowerCase()); return g ? agressPhrase('sol', g.cls) : '' }
  const naps = list.filter((s) => ok(s.nappe)).map((s) => s.nappe as number)
  const napNgf = list.filter((s) => ok(s.nappe) && ok(s.zt)).map((s) => (s.zt as number) - (s.nappe as number))
  const nappe = naps.length ? `Le niveau moyen de la nappe est obtenu à ${fmtNum(naps.reduce((a, b) => a + b, 0) / naps.length, 1)} m/TN${napNgf.length ? ` (${range(napNgf, 2)} m NGF)` : ''}, sur ${naps.length} sondage(s). Ce niveau peut subir des fluctuations saisonnières.${agrEau !== null ? ` ${agressPhrase('eau', agrEau)}.` : ''}` : ''
  const charac = (s: ReturnType<typeof stats>) => (s ? (s.std !== null ? s.mean - s.std / 2 : s.mean) : null)
  const pressio = (r: Row) => off.includes('pressio') ? [] : [r.em ? `Em ≈ ${f(r.em.harm ?? r.em.mean, 1)} MPa` : '', r.pl ? `Pl*−σ/2 = ${f(charac(r.pl))} MPa` : '', r.pf ? `Pf*−σ/2 ≈ ${f(charac(r.pf))} MPa` : '', ok(r.alpha.a) ? `α = ${fmtNum(r.alpha.a as number, 2)}` : ''].filter(Boolean)
  const comment = (r: Row) => [r.com, ...autoOf(r)].filter(Boolean).join('\n')
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:6px;border:1px solid #888;font-weight:bold">${t}</th>`
    const td = (t: string, al = 'center') => `<td style="padding:6px;border:1px solid #888;text-align:${al};vertical-align:middle">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${['Couche (Formation présumée)', ...[['desc', 'Description du faciès / Classe du sol'], ['zb', 'Prof. de la base (m)'], ['nb', 'Cote de la base (NGF)'], ['pressio', 'Données pressio, moyennes'], ['com', 'Commentaires']].filter(([k]) => sh(k)).map(([, l]) => l)].map(th).join('')}</tr>${rows.map((r, i) => `<tr style="background:${i % 2 ? '#ffffff' : '#d0d0d0'}">${td(`<b><u>Couche ${i}</u></b><br>${r.name}`, 'left')}${sh('desc') ? td(`<u>${r.desc || '—'}</u>`) : ''}${sh('zb') ? td((r.baseOpen ? '&gt; ' : '') + range(r.zb)) : ''}${sh('nb') ? td(r.nb.length ? (r.baseOpen ? '&lt; ' : '') + range(r.nb) : '—') : ''}${sh('pressio') ? td(pressio(r).join('<br>') || '—') : ''}${sh('com') ? td(comment(r).split('\n').map((x) => '• ' + x).join('<br>') || '', 'left') : ''}</tr>`).join('')}</table>${nappe ? `<p style="font-family:Arial;font-size:10pt">${nappe}</p>` : ''}`
    const txt = rows.map((r, i) => [`Couche ${i} ${r.name}`, ...[['desc', r.desc], ['zb', range(r.zb)], ['nb', range(r.nb)], ['pressio', pressio(r).join(' ; ')], ['com', comment(r).replace(/\n/g, ' ; ')]].filter(([k]) => sh(k)).map(([, v]) => v)].join('\t')).join('\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Modèle géotechnique copié : collez-le dans Word') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Tableau copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  if (!rows.length) return null
  return (
    <Collapsible defaultOpen={false}>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <CollapsibleTrigger className="mr-auto flex items-center gap-2 text-left [&[data-state=closed]>svg]:-rotate-90"><ChevronDown className="h-4 w-4 text-muted-foreground transition-transform" /><span><span className="flex items-center gap-2 text-sm font-semibold">Modèle géotechnique<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span><RefBadge kind="indic" note="α : tableau usuel de Ménard (NF P 94-261) ; commentaires automatiques : classifications usuelles et guide ISO 22476, à valider." /></span><span className="block text-xs text-muted-foreground">Tableau récapitulatif au format rapport : description et commentaires modifiables, α suggéré d’après le sol et E<sub>M</sub>/p<sub>l</sub>*, interprétation automatique des essais de laboratoire et in situ (classes du guide ISO 22476).</span></span></CollapsibleTrigger>
          <ColsTestsMenu cols={MG_COLS} hiddenCols={hid} onCols={(v) => ui.set({ mgHideCols: v })} tests={allTests} offTests={off} onTests={(v) => ui.set({ mgOffTests: v })} />
          <Button size="sm" variant="outline" onClick={copy}><Copy /> Copier pour Word</Button>
        </div>
        <CollapsibleContent>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[980px] border-t text-sm">
              <thead><tr className="bg-[#3398a8] text-white">{[['', 'Couche (formation présumée)'], ...MG_COLS].filter(([k]) => !k || sh(k)).map(([, h]) => <th key={h} className="border-x border-white/30 px-3 py-2.5 text-center text-xs font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={cn('align-middle', i % 2 ? 'bg-card' : 'bg-muted/70')}>
                    <td className="border px-3 py-2"><div className="flex items-start gap-2"><span className="mt-1 h-3 w-3 shrink-0 rounded-sm border" style={{ background: r.color }} /><div><div className="font-semibold underline">Couche {i}</div><div>{r.name}</div></div></div></td>
                    {sh('desc') && <td className="border px-2 py-2 text-center"><textarea className="w-full resize-none rounded border border-transparent bg-transparent p-1 text-center text-sm underline placeholder:italic placeholder:no-underline placeholder:text-placeholder hover:border-input focus:border-input focus:outline-none" rows={3} defaultValue={r.desc} placeholder="+ décrire le faciès" onBlur={(ev) => ev.target.value !== r.desc && actions.updateLayer(r.id, { desc: ev.target.value })} /></td>}
                    {sh('zb') && <td className="num border px-3 py-2 text-center">{r.baseOpen ? '> ' : ''}{range(r.zb)}</td>}
                    {sh('nb') && <td className="num border px-3 py-2 text-center">{r.nb.length ? `${r.baseOpen ? '< ' : ''}${range(r.nb)}` : '—'}</td>}
                    {sh('pressio') && <td className="border px-3 py-2 text-center"><div className="space-y-0.5 whitespace-nowrap">{pressio(r).slice(0, 3).map((t) => <div key={t}>{t}</div>)}
                      <label className="inline-flex items-center gap-1" title={r.alpha.why}>α =<input className="num w-14 rounded border border-transparent bg-transparent text-center hover:border-input focus:border-input focus:outline-none" defaultValue={ok(r.alpha.a) ? fmtNum(r.alpha.a as number, 2) : ''} placeholder="—" key={String(r.alpha.a)} onBlur={(ev) => { const v = ev.target.value.trim().replace(',', '.'); actions.updateLayer(r.id, { alpha: v === '' ? undefined : Number(v) }) }} /></label>
                      <div className="text-[11px] text-muted-foreground">{r.alpha.forced ? 'imposé' : `suggéré : ${r.alpha.why}`}</div>
                      {!r.em && <div className="text-xs text-muted-foreground">pas d’essai pressiométrique</div>}</div></td>}
                    {sh('com') && <td className="border px-2 py-2"><textarea className="w-full resize-y rounded border border-transparent bg-transparent p-1 text-sm placeholder:italic placeholder:text-placeholder hover:border-input focus:border-input focus:outline-none" rows={4} defaultValue={r.com} placeholder="+ ajouter un commentaire" onBlur={(ev) => ev.target.value !== r.com && actions.updateLayer(r.id, { com: ev.target.value })} />
                      {autoOf(r).map((t) => <div key={t} className="px-1 text-xs text-muted-foreground">• {t}</div>)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {nappe && <p className="border-t px-4 py-2.5 text-sm">{nappe}</p>}
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">Em : moyenne harmonique. Pl*−σ/2 et Pf*−σ/2 : moyenne arithmétique moins une demi-écart-type. α : tableau usuel de Ménard (NF P 94-261) selon la famille de sol et E<sub>M</sub>/p<sub>l</sub>* ; saisissez une valeur pour l’imposer, videz le champ pour revenir à la suggestion. Commentaires automatiques (en gris) : moyennes de la couche interprétées selon les classifications usuelles (GTR NF P 11-300, LPC, Terzaghi, ISRM), à valider par l’ingénieur.</p>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
