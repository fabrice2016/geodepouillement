import * as React from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { investigations, profTxt } from '@/core/investig'
import type { Sondage } from '@/core/types'

const HEAD = ['Sondage', 'Type', 'Prof. (m)', 'Essais', 'Analyse au laboratoire']

/** Tableau récapitulatif des investigations, au format rapport (copiable dans Word) */
export function InvestigDialog({ open, onOpenChange, list }: { open: boolean; onOpenChange: (o: boolean) => void; list: Sondage[] }) {
  const rows = React.useMemo(() => investigations(list), [list])
  const copy = async () => {
    const th = (t: string) => `<th style="background:#3398a8;color:#fff;padding:6px 8px;border:1px solid #888;text-align:center">${t}</th>`
    const td = (t: string, o = '', extra = '') => `<td ${extra} style="padding:6px 8px;border:1px solid #888;vertical-align:middle;${o}">${t}</td>`
    const html = `<table style="border-collapse:collapse;font-family:Arial;font-size:10pt"><tr>${HEAD.map(th).join('')}</tr>${rows.map((r, i) => `<tr style="background:${i % 2 ? '#fff' : '#d9d9d9'}">${td(`<b>${r.names}</b>`, 'text-align:center')}${r.typeSpan ? td(r.type, 'text-align:center;background:#d9d9d9', `rowspan="${r.typeSpan}"`) : ''}${td(r.type === '' ? '' : profTxt(r.prof), 'text-align:center')}${td(r.essais.join('<br>') || '—', 'text-align:center')}${td(r.labo.map((l) => '• ' + l).join('<br>'), 'text-align:left')}</tr>`).join('')}</table>`
    const txt = [HEAD, ...rows.map((r) => [r.names, r.type, profTxt(r.prof), r.essais.join(' ; '), r.labo.join(' ; ')])].map((r) => r.join('\t')).join('\n')
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); toast.success('Tableau copié : collez-le dans Word') }
    catch { try { await navigator.clipboard.writeText(txt); toast.success('Tableau copié (texte)') } catch { toast.error('Copie impossible dans ce navigateur') } }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[90vh] w-[96vw] max-w-5xl grid-rows-[auto_auto_minmax(0,1fr)] gap-3 overflow-hidden p-4">
        <DialogHeader><DialogTitle>Tableau récapitulatif des investigations</DialogTitle><DialogDescription>Construit d’après les mesures saisies : types de sondage, profondeurs, nombre d’essais et pas, analyses de laboratoire. Les sondages identiques consécutifs sont regroupés.</DialogDescription></DialogHeader>
        <div className="flex justify-end"><Button size="sm" variant="outline" onClick={copy} disabled={!rows.length}><Copy /> Copier pour Word</Button></div>
        <div className="min-h-0 overflow-auto rounded-lg border scroll-thin">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="bg-[#3398a8] text-white">{HEAD.map((h) => <th key={h} className="px-3 py-2.5 text-center text-sm font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.names + i} className={i % 2 ? 'bg-card' : 'bg-muted/70'}>
                  <td className="border px-3 py-2 text-center font-semibold">{r.names}</td>
                  {r.typeSpan ? <td rowSpan={r.typeSpan} className="border bg-muted/70 px-3 py-2 text-center">{r.type}</td> : null}
                  <td className="num border px-3 py-2 text-center">{profTxt(r.prof)}</td>
                  <td className="border px-3 py-2 text-center">{r.essais.length ? r.essais.map((e) => <div key={e}>{e}</div>) : '—'}</td>
                  <td className="border px-3 py-2 text-left">{r.labo.map((l) => <div key={l} className="flex gap-2"><span>•</span><span>{l}</span></div>)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Aucun sondage.</td></tr>}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  )
}
