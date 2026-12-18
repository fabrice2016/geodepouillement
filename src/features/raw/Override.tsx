import { Pencil, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { NumInput } from '@/components/common'
import { CAT, type Essai, type RawResult } from '@/core/raw/api'
import { rawActions } from '@/store/raw'
import { ok } from '@/core/geocore'
import { fmtNum } from '@/lib/utils'

/** Correction manuelle : remplace une valeur calculée par une valeur saisie (la valeur calculée reste visible et rétablissable) */
export function OverridePopover({ e, R }: { e: Essai; R: RawResult }) {
  const C = CAT[e.key]
  if (C.profile) return null
  const raw = (R.raw ?? R.out) as Record<string, number | null>
  const n = Object.keys(e.ovr ?? {}).length
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant={n ? 'default' : 'outline'} size="sm" title="Ajuster une valeur à la main"><Pencil /> Ajuster{n ? ` (${n})` : ''}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3">
        <div><div className="text-sm font-medium">Ajuster une valeur à la main</div><p className="text-xs text-muted-foreground">La valeur saisie remplace le calcul dans les mesures. Videz le champ pour rétablir le calcul.</p></div>
        {C.sorties.map((s) => (
          <div key={s.k} className="flex items-center gap-2">
            <span className="w-14 text-sm">{s.l}</span>
            <NumInput className="h-8 w-28 border-input" value={e.ovr?.[s.k] ?? (ok(R.out?.[s.k]) ? (R.out[s.k] as number) : null)} decimals={s.d + 1} placeholder="—"
              onCommit={(v) => rawActions.patch(e.id, (d) => { const o = { ...(d.ovr ?? {}) }; if (v === null || (ok(raw?.[s.k]) && Math.abs(v - (raw[s.k] as number)) < 1e-9)) delete o[s.k]; else o[s.k] = v; if (e.key === 'pressio') { if (s.k === 'Pl' || s.k === 'p0') delete o.Pls; if (s.k === 'Pf' || s.k === 'p0') delete o.Pfs } /* une saisie reprend la main sur la valeur nette importée */ if (Object.keys(o).length) d.ovr = o; else delete d.ovr })} />
            <span className="text-xs text-muted-foreground">{s.u}</span>
            {e.ovr?.[s.k] != null && <span className="text-[11px] text-muted-foreground">calculée {ok(raw?.[s.k]) ? fmtNum(raw[s.k], s.d + 1) : '—'}</span>}
          </div>
        ))}
        {n > 0 && <Button size="sm" variant="outline" onClick={() => rawActions.patch(e.id, (d) => { delete d.ovr; delete d.pvOvr })}><RotateCcw /> Rétablir le calcul</Button>}
      </PopoverContent>
    </Popover>
  )
}

/** Bandeau affiché tant qu'une valeur est ajustée à la main */
export function OverrideBar({ e, R }: { e: Essai; R: RawResult }) {
  const C = CAT[e.key]
  const keys = Object.keys(e.ovr ?? {})
  if (!keys.length) return null
  const raw = (R.raw ?? {}) as Record<string, number | null>
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
      <Pencil className="h-4 w-4 text-warning" />
      <span>{keys.every((k) => (e.pvOvr ?? []).includes(k)) ? 'Valeur lue dans le PV (retenue à la place du calcul) :' : 'Valeur ajustée à la main ou lue dans le PV :'}</span>
      {keys.map((k) => { const so = C.sorties.find((q) => q.k === k); return <b key={k} className="font-medium">{so?.l ?? k} {fmtNum(e.ovr![k], 3)}{ok(raw[k]) && <span className="font-normal text-muted-foreground"> (calculée {fmtNum(raw[k], 3)})</span>}</b> })}
      <Button size="xs" variant="outline" className="ml-auto" onClick={() => rawActions.patch(e.id, (d) => { delete d.ovr; delete d.pvOvr })}><RotateCcw /> Rétablir le calcul</Button>
    </div>
  )
}
