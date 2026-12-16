import * as React from 'react'
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react'

/** Réordonner les lignes d'un tableau : poignée à glisser + flèches ↑ ↓ (clavier) */
export function useReorder(move: (id: string, to: number) => void) {
  const [drag, setDrag] = React.useState<string | null>(null)
  const [over, setOver] = React.useState<number | null>(null)
  const end = () => { setDrag(null); setOver(null) }
  const row = (id: string, i: number) => ({
    className: drag && over === i && drag !== id ? 'shadow-[inset_0_2px_0_hsl(var(--primary))]' : drag === id ? 'opacity-50' : undefined,
    onDragOver: (e: React.DragEvent) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== i) setOver(i) },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); if (drag) move(drag, i); end() },
  })
  const handle = (id: string, i: number, n: number, name: string) => (
    <div className="flex items-center">
      <span draggable aria-hidden title="Glisser pour déplacer" className="cursor-grab p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); const tr = (e.currentTarget as HTMLElement).closest('tr'); if (tr) e.dataTransfer.setDragImage(tr, 20, 20); setDrag(id) }}
        onDragEnd={end}><GripVertical className="h-4 w-4" /></span>
      <div className="flex flex-col">
        <button type="button" aria-label={`Monter « ${name} »`} disabled={i === 0} onClick={() => move(id, i - 1)} className="rounded text-muted-foreground hover:text-foreground disabled:opacity-25"><ChevronUp className="h-3.5 w-3.5" /></button>
        <button type="button" aria-label={`Descendre « ${name} »`} disabled={i === n - 1} onClick={() => move(id, i + 1)} className="rounded text-muted-foreground hover:text-foreground disabled:opacity-25"><ChevronDown className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  )
  return { row, handle }
}
