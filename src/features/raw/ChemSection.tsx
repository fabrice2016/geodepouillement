import { gridKeyDown } from '@/lib/gridKeys'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { NumInput } from '@/components/common'
import { XA_COL, XA_LABEL, classify, type Milieu } from '@/core/agress'
import type { Row, Sondage } from '@/core/types'
import type { ChemModel, ChemRow } from '@/lib/chemImport'
import { cn, fmtNum } from '@/lib/utils'

export function XaBadge({ k, small }: { k: number | null | undefined; small?: boolean }) {
  if (k === null || k === undefined) return <span className="text-muted-foreground">—</span>
  return <span className={cn('inline-block whitespace-nowrap rounded px-1.5 font-semibold text-[#1f2937]', small ? 'py-0 text-[11px]' : 'py-0.5 text-xs')} style={{ background: XA_COL[k] }}>{XA_LABEL[k]}</span>
}

/** Aperçu des analyses chimiques (agressivité, NF EN 206) : un échantillon par ligne, sondage et profondeurs modifiables, classe calculée et classe du labo */
export function ChemSection({ m, sondages, onRows }: { m: ChemModel; sondages: Sondage[]; onRows: (rows: ChemRow[]) => void }) {
  return <>
    <div className="text-xs text-muted-foreground">{m.ref ? `Rapport ${m.ref} · ` : ''}{m.projet ? `${m.projet} · ` : ''}{m.file}. Vérifiez le sondage et les profondeurs de chaque échantillon.</div>
    {m.bad.length > 0 && <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">Aucun échantillon reconnu : {m.bad.join(', ')}</div>}
    <div className="max-h-[40vh] overflow-auto rounded-md border scroll-thin" onKeyDown={(e) => gridKeyDown(e)}>
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background text-xs"><tr>{['', 'Échantillon', 'Milieu', 'Sondage', 'Toit (m)', 'Base (m)', 'Valeurs lues', 'Classe calculée', 'Classe labo'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 text-left font-medium text-muted-foreground">{h}</th>)}</tr></thead>
        <tbody>
          {m.rows.map((r, i) => {
            const upd = (p: Partial<ChemRow>) => onRows(m.rows.map((q, j) => (j === i ? { ...q, ...p } : q)))
            const row = { z: r.z0 ?? 0, ...Object.fromEntries(Object.entries(r.vals).flatMap(([k, v]) => [[k, v.v], ...(v.lt ? [['lt_' + k, 1]] : [])])) } as Row
            const q = classify(r.type, row)
            return (
              <tr key={i} className={cn('border-t', !r.on && 'opacity-50')}>
                <td className="px-2"><Checkbox checked={r.on} onCheckedChange={(c) => upd({ on: !!c })} aria-label={`Importer ${r.desig || r.id}`} /></td>
                <td className="px-2 py-1.5"><div className="font-medium">{r.desig || '—'}</div><div className="text-[11px] text-muted-foreground">{r.id}{r.date ? ` · prélevé le ${r.date}` : ''}</div></td>
                <td className="px-2"><Select value={r.type} onValueChange={(v) => upd({ type: v as Milieu })}><SelectTrigger className="h-8 w-20"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sol">Sol</SelectItem><SelectItem value="eau">Eau</SelectItem></SelectContent></Select></td>
                <td className="px-2"><Select value={r.sdId ?? ''} onValueChange={(v) => upd({ sdId: v })}><SelectTrigger className={cn('h-8 w-28', !r.sdId && 'border-warning text-warning')}><SelectValue placeholder="à choisir" /></SelectTrigger><SelectContent>{sondages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></td>
                <td className="px-2"><NumInput className="h-8 w-16 border-input" value={r.z0 ?? null} decimals={2} onCommit={(v) => upd({ z0: v ?? undefined })} /></td>
                <td className="px-2"><NumInput className="h-8 w-16 border-input" value={r.z1 ?? null} decimals={2} onCommit={(v) => upd({ z1: v ?? undefined })} /></td>
                <td className="px-2 text-xs">{Object.entries(r.vals).map(([k, v]) => <span key={k} className="mr-2 whitespace-nowrap"><span className="text-muted-foreground">{k}</span> {v.lt ? '<' : ''}{fmtNum(v.v, 2)}</span>)}</td>
                <td className="px-2"><XaBadge k={q.n ? q.cls : null} /></td>
                <td className="px-2 text-xs">{r.xaLabTxt ?? '—'}{r.xaLab !== null && q.n && r.xaLab !== q.calc ? <div className="text-warning">écart avec le calcul : classe du laboratoire retenue</div> : null}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">Les valeurs « &lt; LQ » sont enregistrées à la limite de quantification avec un indicateur ; elles sont considérées comme inférieures à cette limite pour le classement. Un échantillon sans sondage n’est pas importé.</p>
  </>
}
