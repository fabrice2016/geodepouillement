import { Columns3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** Menu « Colonnes & essais » : choisir les colonnes affichées et les essais pris en compte */
export function ColsTestsMenu({ cols, hiddenCols, onCols, tests, offTests, onTests, testsTitle = 'Essais pris en compte', label = 'Colonnes & essais' }: {
  testsTitle?: string; label?: string
  cols: [string, string][]; hiddenCols: string[]; onCols: (hidden: string[]) => void
  tests: [string, string][]; offTests: string[]; onTests: (off: string[]) => void
}) {
  const tog = (arr: string[], k: string) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k])
  const nOff = offTests.filter((k) => tests.some(([t]) => t === k)).length
  return (
    <Popover>
      <PopoverTrigger asChild><Button size="sm" variant="outline"><Columns3 /> {label}{(hiddenCols.length > 0 || nOff > 0) && <span className="ml-1 rounded bg-primary/10 px-1.5 text-xs text-primary">filtré</span>}</Button></PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-72 overflow-y-auto p-2">
        <div className="flex items-center justify-between px-2 pb-1"><span className="text-xs font-medium text-muted-foreground">Colonnes affichées</span>
          <Button variant="ghost" size="xs" disabled={!hiddenCols.length} onClick={() => onCols([])}>Toutes</Button></div>
        {cols.map(([k, l]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent">
            <Checkbox checked={!hiddenCols.includes(k)} onCheckedChange={() => onCols(tog(hiddenCols, k))} />{l}
          </label>
        ))}
        <div className="mt-2 flex items-center justify-between px-2 pb-1"><span className="text-xs font-medium text-muted-foreground">{testsTitle}</span>
          <Button variant="ghost" size="xs" disabled={!nOff} onClick={() => onTests([])}>Tous</Button></div>
        {tests.length === 0 && <p className="px-2 text-xs text-muted-foreground">Aucun essai.</p>}
        {tests.map(([k, l]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent">
            <Checkbox checked={!offTests.includes(k)} onCheckedChange={() => onTests(tog(offTests, k))} />{l}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  )
}
