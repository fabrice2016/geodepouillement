import * as React from 'react'
import { TextInput } from '@/components/common'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Project } from '@/core/types'

const STRAT_NONE = '__none__', STRAT_NEW = '__new__'
/** Unités stratigraphiques proposées : celles déjà saisies dans les strates et les formations des faciès */
export const unitesStrat = (project: Project) => [...new Set([...project.sondages.flatMap((s) => s.strata.map((t) => t.strat ?? '')), ...project.layers.map((l) => l.form ?? '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))

/** Unité stratigraphique d'une strate : choix parmi celles du projet, ou saisie d'une nouvelle */
/** `auto` : formation de la couche de la strate, retenue (et affichée en grisé) tant qu'aucune unité n'est saisie pour la strate */
export function StratCell({ value, options, onChange, auto, className }: { value: string; options: string[]; onChange: (v: string) => void; auto?: string; className?: string }) {
  const [typing, setTyping] = React.useState(false)
  const list = value && !options.includes(value) ? [value, ...options] : options
  if (typing || !list.length) return <TextInput value={value} placeholder={auto || 'ex. Alluvions anciennes'} ariaLabel="Unité stratigraphique" onCommit={(v) => { onChange(v); setTyping(false) }} />
  return (
    <Select value={value || STRAT_NONE} onValueChange={(v) => (v === STRAT_NEW ? setTyping(true) : onChange(v === STRAT_NONE ? '' : v))}>
      <SelectTrigger aria-label="Unité stratigraphique" className={className ?? 'h-8 border-transparent bg-transparent shadow-none hover:border-input'}>{!value && auto ? <SelectValue><span className="text-muted-foreground">{auto}</span></SelectValue> : <SelectValue />}</SelectTrigger>
      <SelectContent>
        <SelectItem value={STRAT_NONE}><span className="text-muted-foreground" title={auto ? 'Formation du faciès, retenue tant qu’aucune unité n’est choisie' : undefined}>{auto ? `${auto} (formation du faciès)` : '— aucune —'}</span></SelectItem>
        {list.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
        <SelectItem value={STRAT_NEW}>＋ Nouvelle unité…</SelectItem>
      </SelectContent>
    </Select>
  )
}
