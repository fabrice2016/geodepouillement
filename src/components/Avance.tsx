import * as React from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useUI } from '@/store/ui'
import { cn } from '@/lib/utils'

/**
 * Bloc « Réglages avancés » replié par défaut : l'essentiel reste visible au-dessus, les réglages d'expert (portées,
 * interpolation, finitions de rendu…) sont regroupés ici. L'état ouvert est mémorisé par `id` (préférence `avance`).
 */
export function Avance({ id, children, className, label = 'Réglages avancés' }: { id: string; children: React.ReactNode; className?: string; label?: string }) {
  const ouvert = useUI((s) => !!s.avance?.includes(id))
  const basculer = (o: boolean) => { const a = useUI.getState().avance ?? []; useUI.getState().set({ avance: o ? [...new Set([...a, id])] : a.filter((x) => x !== id) }) }
  return (
    <Collapsible open={ouvert} onOpenChange={basculer} className={cn('rounded-lg border border-dashed', ouvert && 'border-solid bg-muted/30', className)}>
      <CollapsibleTrigger className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground [&[data-state=open]>svg:last-child]:rotate-180">
        <SlidersHorizontal className="h-3.5 w-3.5" /><span className="mr-auto">{label}</span><ChevronDown className="h-3.5 w-3.5 transition-transform" />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 px-2.5 pb-2.5 pt-1">{children}</CollapsibleContent>
    </Collapsible>
  )
}
