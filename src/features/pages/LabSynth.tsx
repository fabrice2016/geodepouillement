import * as React from 'react'
import { Copy, FlaskConical } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fmtP, TEST } from '@/core/catalog'
import { globalSummary } from '@/core/calc'
import { labInterp } from '@/core/labInterp'
import type { Project, Sondage } from '@/core/types'
import { cn } from '@/lib/utils'
import { useUI } from '@/store/ui'
import { ColsTestsMenu } from '@/components/ColsTestsMenu'

/** Synthèse par couche des essais de laboratoire (hors agressivité) avec interprétation usuelle */
const COLS: [string, string][] = [['Essai', 'Essai'], ['Paramètre', 'Paramètre'], ['Nb', 'Nombre de valeurs'], ['Min', 'Min'], ['Moyenne', 'Moyenne'], ['Max', 'Max'], ['Écart-type', 'Écart-type']]
export function LabSynth({ project, list }: { project: Project; list: Sondage[] }) {
  const ui = useUI()
  const off = ui.labOffTests, hid = ui.labHideCols
  const allTests = React.useMemo(() => {
    const m = new Map<string, string>()
    globalSummary(project, list).forEach((g) => g.groups.forEach((t) => { if (TEST[t.key]?.tab === 'labo' && t.key !== 'agsol' && t.key !== 'ageau') m.set(t.key, t.label) }))
    return [...m.entries()] as [string, string][]
  }, [project, list])
  const data = React.useMemo(() => {
    const order = project.layers.map((l) => l.name.trim().toLowerCase())
    return globalSummary(project, list)
      .map((g) => ({ name: g.name, color: g.color, groups: g.groups.filter((t) => TEST[t.key]?.tab === 'labo' && t.key !== 'agsol' && t.key !== 'ageau' && !off.includes(t.key)), interp: labInterp(g.groups.filter((t) => TEST[t.key]?.tab === 'labo' && !off.includes(t.key))) }))
      .filter((g) => g.groups.length)
      .sort((a, b) => order.indexOf(a.name.trim().toLowerCase()) - order.indexOf(b.name.trim().toLowerCase()))
  }, [project, list, off])
  const ALL = ['Couche', 'Essai', 'Paramètre', 'Nb', 'Min', 'Moyenne', 'Max', 'Écart-type']
  const keep = ALL.map((h) => !hid.includes(h))
  const show = (h: string) => !hid.includes(h)
  const head = ALL.filter((_, i) => keep[i])
  const lines = data.flatMap((g) => g.groups.flatMap((t) => t.params.map((p) => [g.name, t.label, `${p.P.l}${p.P.u && p.P.u !== '–' ? ` (${p.P.u})` : ''}`, String(p.s.n), fmtP(p.s.min, p.P), fmtP(p.s.mean, p.P), fmtP(p.s.max, p.P), p.s.std === null ? '—' : fmtP(p.s.std, p.P)].filter((_, i) => keep[i]))))
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:4px 8px;border:1px solid #999">${t}</th>`, td = (t: string, i: number) => `<td style="padding:4px 8px;border:1px solid #999;text-align:${i < 3 ? 'left' : 'center'}">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${head.map(th).join('')}</tr>${lines.map((r, k) => `<tr style="background:${k % 2 ? '#fff' : '#d9d9d9'}">${r.map(td).join('')}</tr>`).join('')}</table>` +
      data.filter((g) => g.interp.length).map((g) => `<p style="font-family:Arial;font-size:10pt"><b>${g.name}</b><br>${g.interp.map((t) => '• ' + t).join('<br>')}</p>`).join('')
    const txt = [head, ...lines].map((r) => r.join('\t')).join('\n') + '\n\n' + data.map((g) => [g.name, ...g.interp.map((t) => '• ' + t)].join('\n')).join('\n\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Synthèse labo copiée : collez-la dans Word') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Synthèse copiée (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  if (!data.length) return (
    <Card className="flex items-center gap-3 p-4 text-sm text-muted-foreground"><FlaskConical className="h-4 w-4 shrink-0" />Aucun autre essai de laboratoire (teneur en eau, granulométrie, Atterberg, VBS, œdomètre, cisaillement…) dans les sondages affichés : saisissez-les dans Mesures.</Card>
  )
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <div className="mr-auto"><div className="flex items-center gap-2 text-sm font-semibold"><FlaskConical className="h-4 w-4 text-muted-foreground" />Synthèse des autres essais de laboratoire<span className="rounded bg-[#3398a8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#1f6f7c] dark:text-[#7fd0dc]">format rapport</span></div>
          <div className="text-xs text-muted-foreground">Identification, état et mécanique par couche ; l’interprétation est reprise dans les commentaires du modèle géotechnique (page Synthèse).</div></div>
        <ColsTestsMenu cols={COLS} hiddenCols={hid} onCols={(v) => ui.set({ labHideCols: v })} tests={allTests} offTests={off} onTests={(v) => ui.set({ labOffTests: v })} />
        <Button size="sm" variant="outline" onClick={copy}><Copy /> Copier pour Word</Button>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[760px] border-t text-sm">
          <thead><tr className="bg-[#3398a8] text-white">{ALL.map((h, i) => show(h) && <th key={h} className={cn('px-3 py-2 text-xs font-semibold', i < 3 ? 'text-left' : 'text-center')}>{h}</th>)}</tr></thead>
          <tbody>
            {data.map((g) => {
              const rows = g.groups.flatMap((t) => t.params.map((p, j) => ({ t, p, first: j === 0 })))
              return (
                <React.Fragment key={g.name}>
                  {rows.map(({ t, p, first }, k) => (
                    <tr key={t.key + p.id} className={cn(k % 2 ? 'bg-card' : 'bg-muted/60', k === 0 && 'border-t-2 border-foreground/15')}>
                      {k === 0 && <td rowSpan={rows.length} className="border-r px-3 py-1.5 align-top"><span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 shrink-0 rounded-sm border" style={{ background: g.color }} />{g.name}</span></td>}
                      {show('Essai') && <td className="px-3 py-1.5 text-muted-foreground">{first ? t.label : ''}</td>}
                      {show('Paramètre') && <td className="px-3 py-1.5">{p.P.l}{p.P.u && p.P.u !== '–' ? <span className="text-muted-foreground"> ({p.P.u})</span> : null}</td>}
                      {show('Nb') && <td className="num px-3 py-1.5 text-center">{p.s.n}</td>}
                      {show('Min') && <td className="num px-3 py-1.5 text-center">{fmtP(p.s.min, p.P)}</td>}
                      {show('Moyenne') && <td className="num px-3 py-1.5 text-center font-medium">{fmtP(p.s.mean, p.P)}</td>}
                      {show('Max') && <td className="num px-3 py-1.5 text-center">{fmtP(p.s.max, p.P)}</td>}
                      {show('Écart-type') && <td className="num px-3 py-1.5 text-center">{p.s.std === null ? '—' : fmtP(p.s.std, p.P)}</td>}
                    </tr>
                  ))}
                  {g.interp.length > 0 && <tr className="bg-card"><td /><td colSpan={ALL.length} className="px-3 pb-2.5 pt-1 text-xs text-muted-foreground">{g.interp.map((t) => <div key={t}>• {t}</div>)}</td></tr>}
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">Interprétation indicative d’après les moyennes de la couche : classification GTR 2024 (fascicule 2, annexe 1 ; Cu et Dmax non disponibles ici : sous-classe S/G à préciser dans Essais bruts), classification LPC (CaCO3, matières organiques), compressibilité œdométrique, consistance (IC, cu), ISRM (Rc). À valider par l’ingénieur.</p>
    </Card>
  )
}
