import * as React from 'react'
import { FileUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { IMPORT_ACCEPT, importAll } from '@/lib/importAll'
import { cn } from '@/lib/utils'

export const IMPORT_LABEL = 'Importer des sondages et essais'
export const IMPORT_FORMATS = 'PDF / TXT / XML / CSV / Excel'
const TIP = 'Relevés d’appareil (pressiomètre, PRESSIOLIM, paramètres de forage, étalonnages, pénétromètre), exports Jean Lutz (.txt, .epf.xml), coupes Excel / CSV / PDF, PV de laboratoire PDF, archives .zip : chaque fichier est reconnu et envoyé vers les coupes, les essais, ou les deux.'

/** Sélecteur de fichiers caché de l'import unique : `open()` l'ouvre */
export function useImportAll() {
  const ref = React.useRef<HTMLInputElement>(null)
  const input = <input ref={ref} type="file" multiple hidden accept={IMPORT_ACCEPT} onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void importAll(f) }} />
  return { open: () => ref.current?.click(), input }
}

/** Bouton unique « Importer des sondages et essais (PDF / TXT / XML / CSV / Excel) » */
export function ImportAllButton({ className, compact }: { className?: string; compact?: boolean }) {
  const { open, input } = useImportAll()
  return <>
    <Button variant="outline" size="sm" className={cn('min-w-0', className)} onClick={open} title={TIP} aria-label={`${IMPORT_LABEL} (${IMPORT_FORMATS})`}>
      <FileUp />{compact ? <span>Importer<span className="hidden sm:inline"> des sondages et essais <span className="text-muted-foreground">({IMPORT_FORMATS})</span></span></span>
        : <span className="flex min-w-0 flex-col items-start leading-tight"><span className="truncate">{IMPORT_LABEL}</span><span className="truncate text-[11px] font-normal text-muted-foreground">{IMPORT_FORMATS}</span></span>}
    </Button>
    {input}
  </>
}
