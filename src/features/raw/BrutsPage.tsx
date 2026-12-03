import * as React from 'react'
import { FileUp, Printer } from 'lucide-react'
import { importRawFiles } from '@/lib/actions'
import { Button } from '@/components/ui/button'
import { RawNative } from './RawPage'
import { useUI } from '@/store/ui'

/** Page « Essais bruts » : interface native, imports d'appareils et PV PDF lus par le moteur d'origine en arrière-plan */
export function BrutsPage() {
  const ref = React.useRef<HTMLInputElement>(null)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b bg-background px-4 py-2">
        <p className="text-xs text-muted-foreground">Les essais <b>retenus</b> alimentent automatiquement les mesures, la coupe et la synthèse.</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => ref.current?.click()}><FileUp /> Importer relevés / PV PDF</Button>
          <Button variant="outline" size="sm" onClick={() => useUI.getState().setPage('print')}><Printer /> Coupes imprimables</Button>
          <input ref={ref} type="file" multiple hidden accept=".pdf,.txt,.lim,.bor,.csv,.tsv,text/plain,application/pdf" onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) importRawFiles(f); e.target.value = '' }} />
        </div>
      </div>
      <div className="min-h-0 flex-1"><RawNative /></div>
    </div>
  )
}
