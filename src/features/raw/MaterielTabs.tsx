import * as React from 'react'
import { cn } from '@/lib/utils'

/** Rangée d'onglets d'une bibliothèque de matériel (sondes, foreuses) : nom et nombre d'essais rattachés */
export function MaterielTabs({ items, sel, onSel, icon, label, countTitle }: {
  items: { id: string; nom: string; n: number }[]; sel?: string; onSel: (id: string) => void; icon: React.ReactNode; label: string; countTitle: string
}) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const move = (d: number) => { const i = items.findIndex((x) => x.id === sel), j = (i + d + items.length) % items.length; onSel(items[j].id); refs.current[items[j].id]?.focus() }
  return (
    <div role="tablist" aria-label={label} className="flex gap-1.5 overflow-x-auto border-b pb-2 scroll-thin"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); move(1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1) } }}>
      {items.map((x) => { const on = x.id === sel; return (
        <button key={x.id} ref={(el) => { refs.current[x.id] = el }} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onSel(x.id)} title={x.nom}
          className={cn('flex max-w-xs shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'border-primary/50 bg-primary/10 text-primary' : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground')}>
          <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">{icon}</span><span className="min-w-0 truncate font-medium">{x.nom}</span>
          <span title={countTitle} className={cn('rounded-md px-1.5 text-xs tabular-nums', on ? 'bg-primary/15' : 'bg-secondary text-secondary-foreground')}>{x.n}</span>
        </button>) })}
    </div>
  )
}
