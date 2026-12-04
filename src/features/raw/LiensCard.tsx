import { Link2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CAT, type Essai } from '@/core/raw/api'
import { fmtNum } from '@/lib/utils'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { rawActions } from '@/store/raw'
import { liensDe, rhosVoisin } from './liaison'

/** Valeurs fournies par les autres essais du même sondage (Atterberg ↔ granulométrie ↔ teneur en eau…) */
export function LiensCard({ e }: { e: Essai }) {
  const project = useProject((s) => s.project)
  const L = liensDe(project, e)
  const rs = rhosVoisin(project, e)
  if (!L.length && !rs) return null
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm"><Link2 className="h-4 w-4 text-primary" />Essais liés du sondage</CardTitle>
        <CardDescription>Valeurs des autres essais du même sondage, à ±1,5 m ou dans la même couche : elles complètent les données manquantes (classification GTR, état hydrique…).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-medium">Paramètre</th><th className="py-1 text-right font-medium">Valeur</th><th className="py-1 pl-4 font-medium">Source</th></tr></thead>
          <tbody>{L.map((l) => (
            <tr key={l.from.e.id + l.label} className="border-t">
              <td className="py-1">{l.label}</td>
              <td className="num py-1 text-right font-medium">{fmtNum(l.value, l.d)} <span className="text-xs font-normal text-muted-foreground">{l.unit}</span></td>
              <td className="py-1 pl-4"><button className="text-left text-xs text-primary hover:underline" onClick={() => useUI.getState().set({ rawSel: l.from.e.id })}>{CAT[l.from.e.key]?.short ?? l.from.e.key} à {fmtNum(l.from.e.z, 2)} m</button>
                {l.from.couche ? <Badge variant="outline" className="ml-2 font-normal">même couche · {fmtNum(l.from.dz, 1)} m</Badge> : l.from.dz > 0.01 && <span className="ml-2 text-xs text-muted-foreground">{fmtNum(l.from.dz, 1)} m</span>}</td>
            </tr>))}</tbody>
        </table>
        {rs && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-sm">
            <span>ρs non renseigné : {fmtNum(rs.out.rhos as number, 2)} Mg/m³ mesuré à {fmtNum(rs.e.z, 2)} m{rs.couche ? ' (même couche)' : ''}.</span>
            <Button size="xs" variant="outline" onClick={() => rawActions.patch(e.id, (d) => { d.par.rhos = rs.out.rhos })}>Utiliser cette valeur</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
