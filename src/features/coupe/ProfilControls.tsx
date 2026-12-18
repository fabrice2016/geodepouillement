import { Compass, Map as MapIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useUI } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'
import { ProfilInset } from './ProfilInset'
import { useOrdreProfil } from './useOrdreProfil'

/** Bouton « Profil sur le plan » (réglage commun à la Coupe, aux Terrassements et aux Iso-valeurs) et « Afficher le plan » quand l'encart est fermé */
export function ProfilBouton() {
  const prof = useUI((s) => s.coupeProfil) ?? { on: false, az: null }
  const set = useUI((s) => s.set)
  return <>
    <Tip label={prof.on ? 'Désactiver le profil : retour à l’ordre initial des sondages' : 'Ranger les sondages le long d’un profil tracé sur le plan d’implantation'}>
      <Button variant={prof.on ? 'default' : 'outline'} size="sm" className="h-8" aria-pressed={!!prof.on}
        onClick={() => set({ coupeProfil: { ...prof, az: prof.az ?? null, on: !prof.on, encart: true } })}><Compass /> Profil sur le plan</Button>
    </Tip>
    {prof.on && prof.encart === false && (
      <Tip label="Rouvrir l’encart du plan (l’ordre du profil est conservé)">
        <Button variant="outline" size="sm" className="h-8" onClick={() => set({ coupeProfil: { ...prof, encart: true } })}><MapIcon /> Afficher le plan</Button>
      </Tip>
    )}
  </>
}

/** Encart du plan pour orienter le profil (affiché quand le profil est actif) */
export function ProfilEncart({ project, list, className }: { project: Project; list: Sondage[]; className?: string }) {
  const prof = useUI((s) => s.coupeProfil) ?? { on: false, az: null }
  const set = useUI((s) => s.set)
  const { on, az } = useOrdreProfil(project, list)
  if (!on || prof.encart === false) return null
  return (
    <div className={cn('z-20', className)}>
      <ProfilInset project={project} list={list} az={az} auto={prof.az === null} setAz={(a) => set({ coupeProfil: { ...prof, az: a } })} onClose={() => set({ coupeProfil: { ...prof, encart: false } })} />
    </div>
  )
}
