import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { labVizOf, type Essai } from '@/core/raw/api'
import { useProject } from '@/store/project'

/** Fiche visuelle de laboratoire / SPT de l'ancienne application (cercles de Mohr, abaque de Casagrande, granulométrie annotée…) */
const VARS = {
  '--ink': 'hsl(var(--foreground))', '--mut': 'hsl(var(--muted-foreground))', '--line': 'hsl(var(--border))', '--line2': 'hsl(var(--border))', '--pan': 'hsl(var(--card))',
  '--ok': '#15803d', '--rv': '#2563eb', '--warn': '#b45309', '--c1': '#2563eb', '--c2': '#D96B27', '--c3': '#1E6091', '--mono': 'ui-monospace, monospace',
} as React.CSSProperties

export function LabViz({ e }: { e: Essai }) {
  const project = useProject((s) => s.project)
  const v = labVizOf(project, e)
  if (!v) return null
  return (
    <div className="space-y-4" style={VARS}>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{v.title}</CardTitle>{v.sub && <CardDescription>{v.sub}</CardDescription>}</CardHeader>
        <CardContent><div className="overflow-x-auto scroll-thin"><svg viewBox={`0 0 ${v.W} ${v.H}`} className="h-auto w-full min-w-[640px] max-w-[1000px]" style={{ ['--tc' as string]: v.tc }} role="img" aria-label={v.aria} dangerouslySetInnerHTML={{ __html: v.g }} /></div></CardContent>
      </Card>
      {v.plot && <Card><CardContent className="overflow-x-auto p-3 scroll-thin"><div className="min-w-[560px] max-w-[900px] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: v.plot }} /></CardContent></Card>}
    </div>
  )
}
