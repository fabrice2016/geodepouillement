import React from 'react'
import { create } from 'zustand'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { useProject } from '@/store/project'
import { useUI } from '@/store/ui'
import { phasesDe, type Phase } from './phases'
export * from './phases'

/** phases du projet, pour les ouvrages affichés (filtre d'ouvrage) */
export function usePhases(): Phase[] {
  const plats = useProject((s) => s.project.terrass?.plats)
  const grp = useUI((s) => s.groupFilter)
  return React.useMemo(() => phasesDe((plats ?? []).filter((p) => !grp || (grp === '__none' ? !p.grp : p.grp === grp))), [plats, grp])
}
const lit = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
/** phase mémorisée ; l'ancien phasage en 7 phases (sans « Fondations » seule) est converti */
function phaseLue(): number {
  const v = Number(lit('gd.terrass.ph8'))
  if (v) return Math.max(1, v)
  const a = Number(lit('gd.terrass.phase')) || 1
  return Math.max(1, a >= 6 ? a + 1 : a)
}
const garde = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* stockage indisponible */ } }

interface Phasage {
  on: boolean; ph: number; vides: boolean; vs: boolean
  setOn: (v: boolean) => void; setPh: (v: number) => void; setVides: (v: boolean) => void; setVs: (v: boolean) => void
  /** réglages d'affichage de la coupe, partagés avec la pilule flottante (non mémorisés) ; coupe = coupe affichée, reelOk = coordonnées disponibles */
  coupe: boolean; reelOk: boolean; reel: boolean; correl: boolean; entier: boolean
  setReel: (v: boolean) => void; setCorrel: (v: boolean) => void; setEntier: (v: boolean) => void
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
  coupe: false, reelOk: false, reel: true, correl: true, entier: false,
  setReel: (v) => set({ reel: v }), setCorrel: (v) => set({ correl: v }), setEntier: (v) => set({ entier: v }),
}))
/** phase affichée (bornée au nombre de phases du projet) : 0 = vue complète */
export const usePhase = () => { const n = usePhases().length; return usePhasage((s) => (s.on ? Math.min(s.ph, n) : 0)) }

/** barres de phasage visibles à l'écran : la pilule flottante n'apparaît que s'il n'y en a aucune */
const useBarres = create<{ vis: Record<string, boolean> }>(() => ({ vis: {} }))
function useSuiviBarre() {
  const ref = React.useRef<HTMLDivElement>(null), id = React.useId()
  React.useEffect(() => {
    const el = ref.current; if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => useBarres.setState((s) => ({ vis: { ...s.vis, [id]: e.isIntersecting } })), { rootMargin: '-56px 0px 0px 0px' })
    io.observe(el)
    return () => { io.disconnect(); useBarres.setState((s) => { const v = { ...s.vis }; delete v[id]; return { vis: v } }) }
  }, [id])
  return ref
}

/** Pilule de phasage en bas de l'écran, quand le phasage est actif et qu'aucune barre de phasage n'est visible (page qui défile) */
export function PhaseFlottante() {
  const st = usePhasage(), { on, setPh } = st, P = usePhases(), ph = Math.min(st.ph, P.length)
  const vis = useBarres((s) => s.vis), cachee = !Object.values(vis).some(Boolean)
  // tant que la souris (ou le focus clavier) est sur la pilule, elle reste : un réglage qui fait bouger la page
  // (barre de phasage plus basse, coupe plus courte) ne doit pas la faire disparaître sous le curseur
  const [tenue, setTenue] = React.useState(false)
  if (!P.length || (!tenue && (!cachee || (!on && !st.coupe)))) return null
  const cur = P[ph - 1]
  const sw = (l: string, c: boolean, f: (v: boolean) => void, t?: string, dis?: boolean) => <label className={cn('flex shrink-0 items-center gap-1.5', dis ? 'opacity-50' : 'cursor-pointer')} title={t}><Switch className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3" checked={c} disabled={dis} onCheckedChange={f} />{l}</label>
  return (
    <div role="region" aria-label="Phasage des travaux" className="fixed bottom-12 left-1/2 z-40 flex w-max max-w-[calc(100vw-6rem)] -translate-x-1/2 items-center gap-x-2 overflow-x-auto whitespace-nowrap rounded-full border bg-card/95 px-3 py-1 text-xs shadow-lg backdrop-blur print:hidden" data-ui onPointerEnter={() => setTenue(true)} onPointerLeave={() => setTenue(false)} onFocus={() => setTenue(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTenue(false) }}>
      {sw('Phasage', on, st.setOn, 'Afficher les travaux phase par phase')}
      <span className={cn('flex shrink-0 items-center gap-1', !on && 'pointer-events-none opacity-40')} aria-disabled={!on}><Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" disabled={!on || ph <= 1} onClick={() => setPh(ph - 1)} aria-label="Phase précédente"><ChevronLeft /></Button>
      <div style={{ width: Math.max(88, P.length * 10) }}><Slider min={1} max={P.length} step={1} value={[ph]} disabled={!on} onValueChange={([x]) => setPh(x)} aria-label="Phase des travaux" /></div>
      <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" disabled={!on || ph >= P.length} onClick={() => setPh(ph + 1)} aria-label="Phase suivante"><ChevronRight /></Button></span>
      <span className="w-40 shrink-0 truncate font-semibold" title={on ? `Phase ${ph}/${P.length} · ${cur?.n ?? ''} : ${cur?.d ?? ''}` : undefined}>{on ? `Phase ${ph}/${P.length} · ${cur?.n ?? ''}` : 'Vue complète'}</span>
      {/* toujours présent (grisé avant la phase 2) : la pilule garde la même largeur et le curseur ne se déplace pas d'une phase à l'autre */}
      {sw('Volumes déblayés', st.vides, st.setVides, on && ph >= 2 ? 'Volumes des terres déblayées (et des fouilles ouvertes) : décochés, il ne reste que le vide' : 'Disponible à partir de la phase 2 (déblais)', !on || ph < 2)}
      {st.coupe && <>
        <span className="h-5 w-px shrink-0 bg-border" aria-hidden />
        {sw('Distances réelles', st.reel && st.reelOk, st.setReel, st.reelOk ? 'Distances entre sondages d’après leurs coordonnées' : 'Coordonnées X/Y manquantes pour au moins un sondage', !st.reelOk)}
        {sw('Couches corrélées', st.correl, st.setCorrel)}
        {sw('Vide sanitaire', st.vs, st.setVs)}
        {sw('Sondages entiers', st.entier, st.setEntier)}
      </>}
    </div>
  )
}

/** Barre de phasage : interrupteur, curseur 1–8, précédent / suivant, nom et description de la phase */
export function PhaseBar({ vides = true }: { vides?: boolean }) {
  const { on, setOn, setPh, vides: v, setVides } = usePhasage(), P = usePhases(), ph = Math.min(usePhasage((s) => s.ph), P.length)
  const ref = useSuiviBarre()
  return (
    <div ref={ref} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 text-xs">
      <label className="flex cursor-pointer items-center gap-1.5 font-medium" title="Afficher les travaux phase par phase : chaque étape ajoute ce qui est réalisé"><Switch checked={on} onCheckedChange={setOn} />Phasage des travaux</label>
      {on ? <>
        <Button variant="outline" size="icon" className="h-7 w-7" disabled={ph <= 1} onClick={() => setPh(ph - 1)} aria-label="Phase précédente"><ChevronLeft /></Button>
        <div style={{ width: Math.max(192, P.length * 18) }}>
          <Slider min={1} max={P.length} step={1} value={[ph]} onValueChange={([x]) => setPh(x)} aria-label="Phase des travaux" />
          <div className="mt-1 flex justify-between px-0.5 text-[10px] text-muted-foreground">{P.map((_, i) => <button key={i} type="button" className={cn('w-3 text-center', i + 1 === ph && 'font-bold text-foreground')} onClick={() => setPh(i + 1)}>{i + 1}</button>)}</div>
        </div>
        <Button variant="outline" size="icon" className="h-7 w-7" disabled={ph >= P.length} onClick={() => setPh(ph + 1)} aria-label="Phase suivante"><ChevronRight /></Button>
        <span className="font-semibold">{`Phase ${ph}/${P.length} · ${P[ph - 1].n}`}</span>
        <span className="text-muted-foreground">{P[ph - 1].d}</span>
        {vides && ph >= 2 && <label className="ml-auto flex cursor-pointer items-center gap-1.5" title="Volumes des terres déblayées (et des fouilles ouvertes) : décochés, il ne reste que le vide"><Switch checked={v} onCheckedChange={setVides} />Volumes déblayés</label>}
      </> : <span className="text-muted-foreground">vue complète (toutes les phases)</span>}
    </div>
  )
}
