import * as React from 'react'
import { ChevronDown, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { globalSummary, type stats } from '@/core/calc'
import { labInterp } from '@/core/labInterp'
import { gtrParCouche } from '@/features/raw/gtr'
import { ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { gdSynthese } from '@/features/guide/guide'
import { actions } from '@/store/project'
import { cn, fmtNum } from '@/lib/utils'
import { useUI } from '@/store/ui'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'
import { RefBadge } from '@/components/common'
import { agressByLayer, agressPhrase } from './Agress'
import { modelRows, resumeFacies, type ModelRow as Row } from './modeleRows'

export { alphaOf, modelRows } from './modeleRows'

/**
 * Modèle géotechnique au format des rapports : une ligne par couche, profondeur et cote de la base (min à max),
 * données pressiométriques moyennes (EM harmonique, pl* − σ/2, pf* − σ/2, α) et commentaires.
 */
const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !isFinite(v) ? '—' : fmtNum(v, d))
const range = (a: number[], d = 1) => (!a.length ? '—' : Math.abs(Math.max(...a) - Math.min(...a)) < 0.05 ? fmtNum(a[0], d) : `${fmtNum(Math.min(...a), d)} à ${fmtNum(Math.max(...a), d)}`)

const MG_COLS: [string, string][] = [['desc', 'Description du faciès / classe du sol'], ['zb', 'Prof. de la base (m)'], ['nb', 'Cote de la base (NGF)'], ['pressio', 'Données pressio, moyennes'], ['com', 'Commentaires']]
export function ModeleGeoCard({ project, list, by = 'couche' }: { project: Project; list: Sondage[]; by?: 'couche' | 'formation' }) {
  const ui = useUI()
  const hid = ui.mgHideCols, off = ui.mgOffTests
  const sh = (k: string) => !hid.includes(k)
  const allTests = React.useMemo(() => {
    const m = new Map<string, string>([['pressio', 'Pressiomètre']])
    globalSummary(project, list).forEach((g) => g.groups.forEach((t) => m.set(t.key, t.label)))
    return [...m.entries()] as [string, string][]
  }, [project, list])
  const rows = React.useMemo(() => modelRows(project, list, by), [project, list, by])
  const agOff = useUI((u) => u.agOff) // échantillons exclus sur la page Essais au laboratoire
  const agr = React.useMemo(() => agressByLayer(project, list, 'sol', agOff), [project, list, agOff])
  const agrEau = React.useMemo(() => { const m = agressByLayer(project, list, 'eau', agOff); return m.size ? Math.max(...[...m.values()].map((q) => q.cls)) : null }, [project, list, agOff])
  const gtrC = React.useMemo(() => gtrParCouche(project, list), [project, list])
  const interp = React.useMemo(() => new Map(globalSummary(project, list, { by }).map((g) => [g.name.trim().toLowerCase(), labInterp(g.groups.filter((t) => !off.includes(t.key)), g.clsPvs, gtrC.get(g.name.trim().toLowerCase()) ?? g.couches.map((c) => gtrC.get(c.trim().toLowerCase())).find(Boolean))])), [project, list, off, gtrC, by])
  const guide = React.useMemo(() => gdSynthese(project, list, undefined, { by }), [project, list, by]) // par formation : lectures EM / pLM de tous les sondages de la formation
  const autoOf = (r: Row) => [...(interp.get(r.name.trim().toLowerCase()) ?? []), ...(guide.get(r.name.trim().toLowerCase()) ?? []), agrOf(r), r.baseOpen && r.zb.length ? (r.form ? 'Base de la formation non atteinte dans au moins un sondage' : 'Base du faciès non atteinte dans au moins un sondage') : ''].filter(Boolean)
  /** Formation : liste de ses faciès (couches regroupées), rangée dans la colonne Description */
  const facies = (r: Row) => (by === 'formation' && (r.couches.length > 1 || r.couches[0] !== r.name) ? resumeFacies(r.couches) : '')
  const upd = (r: Row, v: { desc?: string; com?: string; alpha?: number }) => (r.form ? actions.updateFormation(r.name, v) : actions.updateLayer(r.id, v))
  const agrOf = (r: Row) => { const cl = r.couches.map((c) => agr.get(c.trim().toLowerCase())?.cls).filter((x): x is number => x != null); return cl.length ? agressPhrase('sol', Math.max(...cl)) : '' } // formation : classe la plus sévère de ses couches
  const naps = list.filter((s) => ok(s.nappe)).map((s) => s.nappe as number)
  const napNgf = list.filter((s) => ok(s.nappe) && ok(s.zt)).map((s) => (s.zt as number) - (s.nappe as number))
  const nappe = naps.length ? `Le niveau moyen de la nappe est obtenu à ${fmtNum(naps.reduce((a, b) => a + b, 0) / naps.length, 1)} m/TN${napNgf.length ? ` (${range(napNgf, 2)} m NGF)` : ''}, sur ${naps.length} sondage(s). Ce niveau peut subir des fluctuations saisonnières.${agrEau !== null ? ` ${agressPhrase('eau', agrEau)}.` : ''}` : ''
  const charac = (s: ReturnType<typeof stats>) => (s ? (s.std !== null ? s.mean - s.std / 2 : s.mean) : null)
  const pressio = (r: Row) => off.includes('pressio') ? [] : [r.em ? `Em ≈ ${f(r.em.harm ?? r.em.mean, 1)} MPa` : '', r.pl ? `Pl*−σ/2 = ${f(charac(r.pl))} MPa` : '', r.pf ? `Pf*−σ/2 ≈ ${f(charac(r.pf))} MPa` : '', ok(r.alpha.a) ? `α = ${fmtNum(r.alpha.a as number, 2)}` : ''].filter(Boolean)
  const comment = (r: Row) => [r.com, ...autoOf(r)].filter(Boolean).join('\n')
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:6px;border:1px solid #888;font-weight:bold">${t}</th>`
    const td = (t: string, al = 'center') => `<td style="padding:6px;border:1px solid #888;text-align:${al};vertical-align:middle">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${[by === 'formation' ? 'Formation' : 'Faciès (formation présumée)', ...[['desc', 'Description du faciès / Classe du sol'], ['zb', 'Prof. de la base (m)'], ['nb', 'Cote de la base (NGF)'], ['pressio', 'Données pressio, moyennes'], ['com', 'Commentaires']].filter(([k]) => sh(k)).map(([, l]) => l)].map(th).join('')}</tr>${rows.map((r, i) => `<tr style="background:${i % 2 ? '#ffffff' : '#d0d0d0'}">${td(`<b><u>${by === 'formation' ? 'Formation' : 'Faciès'} ${i}</u></b><br>${r.name}`, 'left')}${sh('desc') ? td([r.desc ? `<u>${r.desc}</u>` : '', facies(r) ? `<i>${facies(r)}</i>` : ''].filter(Boolean).join('<br>') || '—') : ''}${sh('zb') ? td((r.baseOpen ? '&gt; ' : '') + range(r.zb)) : ''}${sh('nb') ? td(r.nb.length ? (r.baseOpen ? '&lt; ' : '') + range(r.nb) : '—') : ''}${sh('pressio') ? td(pressio(r).join('<br>') || '—') : ''}${sh('com') ? td(comment(r).split('\n').map((x) => '• ' + x).join('<br>') || '', 'left') : ''}</tr>`).join('')}</table>${nappe ? `<p style="font-family:Arial;font-size:10pt">${nappe}</p>` : ''}`
    const txt = rows.map((r, i) => [`${by === 'formation' ? 'Formation' : 'Faciès'} ${i} ${r.name}`, ...[['desc', [r.desc, facies(r)].filter(Boolean).join(' ; ')], ['zb', range(r.zb)], ['nb', range(r.nb)], ['pressio', pressio(r).join(' ; ')], ['com', comment(r).replace(/\n/g, ' ; ')]].filter(([k]) => sh(k)).map(([, v]) => v)].join('\t')).join('\n')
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
              <thead><tr className="bg-[#3398a8] text-white">{[['', by === 'formation' ? 'Formation' : 'Faciès (formation présumée)'], ...MG_COLS].filter(([k]) => !k || sh(k)).map(([, h]) => <th key={h} className="border-x border-white/30 px-3 py-2.5 text-center text-xs font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={cn('align-middle', i % 2 ? 'bg-card' : 'bg-muted/70')}>
                    <td className="border px-3 py-2"><div className="flex items-start gap-2"><span className="mt-1 h-3 w-3 shrink-0 rounded-sm border" style={{ background: r.color }} /><div><div className="font-semibold underline">{by === 'formation' ? 'Formation' : 'Faciès'} {i}</div><div>{r.name}</div></div></div></td>
                    {sh('desc') && <td className="border px-2 py-2 text-center"><textarea className="w-full resize-none rounded border border-transparent bg-transparent p-1 text-center text-sm underline placeholder:italic placeholder:no-underline placeholder:text-placeholder hover:border-input focus:border-input focus:outline-none" rows={3} defaultValue={r.desc} placeholder={facies(r) ? '+ compléter la description' : '+ décrire le faciès'} onBlur={(ev) => ev.target.value !== r.desc && upd(r, { desc: ev.target.value })} />{facies(r) && <div className="mt-1 text-left text-xs text-muted-foreground" title="Faciès regroupés dans cette formation">{facies(r)}</div>}</td>}
                    {sh('zb') && <td className="num border px-3 py-2 text-center">{r.baseOpen ? '> ' : ''}{range(r.zb)}</td>}
                    {sh('nb') && <td className="num border px-3 py-2 text-center">{r.nb.length ? `${r.baseOpen ? '< ' : ''}${range(r.nb)}` : '—'}</td>}
                    {sh('pressio') && <td className="border px-3 py-2 text-center"><div className="space-y-0.5 whitespace-nowrap">{pressio(r).slice(0, 3).map((t) => <div key={t}>{t}</div>)}
                      <label className="inline-flex items-center gap-1" title={r.alpha.why}>α =<input className="num w-14 rounded border border-transparent bg-transparent text-center hover:border-input focus:border-input focus:outline-none" defaultValue={ok(r.alpha.a) ? fmtNum(r.alpha.a as number, 2) : ''} placeholder="—" key={String(r.alpha.a)} onBlur={(ev) => { const v = ev.target.value.trim().replace(',', '.'); upd(r, { alpha: v === '' ? undefined : Number(v) }) }} /></label>
                      <div className="text-[11px] text-muted-foreground">{r.alpha.forced ? 'imposé' : `suggéré : ${r.alpha.why}`}</div>
                      {!r.em && <div className="text-xs text-muted-foreground">pas d’essai pressiométrique</div>}</div></td>}
                    {sh('com') && <td className="border px-2 py-2"><textarea className="w-full resize-y rounded border border-transparent bg-transparent p-1 text-sm placeholder:italic placeholder:text-placeholder hover:border-input focus:border-input focus:outline-none" rows={4} defaultValue={r.com} placeholder="+ ajouter un commentaire" onBlur={(ev) => ev.target.value !== r.com && upd(r, { com: ev.target.value })} />
                      {autoOf(r).map((t) => <div key={t} className="px-1 text-xs text-muted-foreground">• {t}</div>)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {nappe && <p className="border-t px-4 py-2.5 text-sm">{nappe}</p>}
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">Em : moyenne harmonique. Pl*−σ/2 et Pf*−σ/2 : moyenne arithmétique moins une demi-écart-type. α : tableau usuel de Ménard (NF P 94-261) selon la famille de sol et E<sub>M</sub>/p<sub>l</sub>* ; saisissez une valeur pour l’imposer, videz le champ pour revenir à la suggestion. Commentaires automatiques (en gris) : moyennes du faciès ou de la formation interprétées selon les classifications usuelles (GTR NF P 11-300, LPC, Terzaghi, ISRM), à valider par l’ingénieur.</p>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
