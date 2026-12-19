import { create } from 'zustand'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

/** phasage des travaux : chaque élément apparaît à partir de sa phase (affichage cumulatif) ; partagé par la coupe, la vue de dessus et la 3D */
export const PHASES = [
  { n: 'Terrain naturel', d: 'État initial : terrain naturel, sondages et nappe. Le niveau fini projeté est rappelé en grisé.' },
  { n: 'Déblais', d: 'Terrassement en déblai jusqu’au fond de forme, talus de déblai ; rabattement de nappe si les travaux passent dessous.' },
  { n: 'Purges et substitution', d: 'Purge des sols médiocres sous le fond de forme, remplacés par un matériau de substitution.' },
  { n: 'Remblais', d: 'Remblais compactés jusqu’au fond de forme, talus de remblai.' },
  { n: 'Fouilles des fondations', d: 'Ouverture des fouilles jusqu’à la cote d’assise (blindage là où il est signalé).' },
  { n: 'Fondations', d: 'Semelles et gros béton coulés dans les fouilles encore ouvertes, amorces des poteaux.' },
  { n: 'Dallage', d: 'Fouilles refermées, couche de forme et dallage (ou plancher porté) au niveau fini.' },
  { n: 'Élévation', d: 'Bâtiment monté sur le dallage : étages et toiture saisis dans les plateformes projetées.' },
]

const lit = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
/** phase mémorisée ; l'ancien phasage en 7 phases (sans « Fondations » seule) est converti */
function phaseLue(): number {
  const v = Number(lit('gd.terrass.ph8'))
  if (v) return Math.min(PHASES.length, Math.max(1, v))
  const a = Number(lit('gd.terrass.phase')) || 1
  return Math.min(PHASES.length, Math.max(1, a >= 6 ? a + 1 : a))
}
const garde = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* stockage indisponible */ } }

interface Phasage {
  on: boolean; ph: number; vides: boolean; vs: boolean
  setOn: (v: boolean) => void; setPh: (v: number) => void; setVides: (v: boolean) => void; setVs: (v: boolean) => void
}
/** état mémorisé entre deux visites (mêmes clés qu'avant : rien n'est perdu) */
export const usePhasage = create<Phasage>((set) => ({
  on: lit('gd.terrass.phasage') === '1',
  ph: phaseLue(),
  vides: lit('gd.terrass.vides') !== '0',
  vs: lit('gd.terrass.vs') === '1',
  setOn: (v) => { set({ on: v }); garde('gd.terrass.phasage', v ? '1' : '0') },
  setPh: (v) => { set({ ph: v }); garde('gd.terrass.ph8', String(v)) },
  setVides: (v) => { set({ vides: v }); garde('gd.terrass.vides', v ? '1' : '0') },
  setVs: (v) => { set({ vs: v }); garde('gd.terrass.vs', v ? '1' : '0') },
}))
/** phase affichée : 0 = vue complète */
export const usePhase = () => usePhasage((s) => (s.on ? s.ph : 0))

/** Barre de phasage : interrupteur, curseur 1–8, précédent / suivant, nom et description de la phase */
export function PhaseBar({ vides = true }: { vides?: boolean }) {
  const { on, ph, setOn, setPh, vides: v, setVides } = usePhasage()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 text-xs">
      <label className="flex cursor-pointer items-center gap-1.5 font-medium" title="Afficher les travaux phase par phase : chaque étape ajoute ce qui est réalisé"><Switch checked={on} onCheckedChange={setOn} />Phasage des travaux</label>
      {on ? <>
        <Button variant="outline" size="icon" className="h-7 w-7" disabled={ph <= 1} onClick={() => setPh(ph - 1)} aria-label="Phase précédente"><ChevronLeft /></Button>
        <div className="w-48">
          <Slider min={1} max={PHASES.length} step={1} value={[ph]} onValueChange={([x]) => setPh(x)} aria-label="Phase des travaux" />
          <div className="mt-1 flex justify-between px-0.5 text-[10px] text-muted-foreground">{PHASES.map((_, i) => <button key={i} type="button" className={cn('w-3 text-center', i + 1 === ph && 'font-bold text-foreground')} onClick={() => setPh(i + 1)}>{i + 1}</button>)}</div>
        </div>
        <Button variant="outline" size="icon" className="h-7 w-7" disabled={ph >= PHASES.length} onClick={() => setPh(ph + 1)} aria-label="Phase suivante"><ChevronRight /></Button>
        <span className="font-semibold">{`Phase ${ph}/${PHASES.length} · ${PHASES[ph - 1].n}`}</span>
        <span className="text-muted-foreground">{PHASES[ph - 1].d}</span>
        {vides && ph >= 2 && <label className="ml-auto flex cursor-pointer items-center gap-1.5" title="Volumes des terres déblayées (et des fouilles ouvertes) : décochés, il ne reste que le vide"><Switch checked={v} onCheckedChange={setVides} />Volumes déblayés</label>}
      </> : <span className="text-muted-foreground">vue complète (toutes les phases)</span>}
    </div>
  )
}
