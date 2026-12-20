import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { NomMode } from '@/core/types'
import { useUI } from '@/store/ui'

/** Bascule globale du nom des couches affiché dans l'appli : stratigraphie (formation) ou lithologie */
export function NomCoucheToggle({ className }: { className?: string }) {
  const v = useUI((s) => s.nomCouche ?? 'strat')
  return (
    <div className={className}>
      <span className="mr-2 text-xs text-muted-foreground">Noms affichés</span>
      <ToggleGroup type="single" value={v} onValueChange={(x) => x && useUI.getState().set({ nomCouche: x as NomMode })} className="inline-flex w-fit" aria-label="Nom des couches affiché">
        <ToggleGroupItem value="strat" title="Formation (colonne « Formation ») ; à défaut, le nom de la couche">Stratigraphie</ToggleGroupItem>
        <ToggleGroupItem value="litho" title="Description lithologique ; à défaut, le nom de la couche">Lithologie</ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}
