import * as React from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Field } from '@/components/common'
import { parseNum } from '@/lib/io'
import { useUI } from '@/store/ui'
import { GD_STRIP, SEUIL_DEF, seuilGet } from './seuils'

const f1 = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v).replace('.', ','))

export const SEUILS_INTRO = 'En mode « Guide », les classes (« Argiles et limons : mou », « Sables et graves : moyennement compact »…) viennent de la grille ISO 22476 de la lithologie de la couche ; sans lithologie reconnue, les seuils personnalisés s’appliquent. En mode personnalisé : choisissez le paramètre de découpage et les trois seuils croissants qui séparent les quatre classes. Seuils vides : calcul automatique sur les valeurs de l’essai. Réglage enregistré dans ce navigateur.'

/** Seuils d'interprétation des paramètres, en boîte de dialogue (depuis un essai) */
export function SeuilsDialog({ kind, open, onOpenChange }: { kind: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const d = SEUIL_DEF[kind]
  if (!d) return null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Seuils d’interprétation · {d.l}</DialogTitle><DialogDescription>{SEUILS_INTRO}</DialogDescription></DialogHeader>
        {open && <SeuilsEditor kind={kind} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

/** Éditeur des seuils d'un type d'essai : mode guide ISO ou seuils personnalisés, paramètre de découpage, noms et trois seuils croissants */
export function SeuilsEditor({ kind, onDone, onCancel }: { kind: string; onDone?: () => void; onCancel?: () => void }) {
  const prefs = useUI((s) => s.seuils)
  const set = useUI((s) => s.set)
  const d = SEUIL_DEF[kind]
  const g0 = seuilGet(prefs, kind, undefined, true)
  const [mode, setMode] = React.useState<'guide' | 'perso'>(prefs[kind]?.mode === 'perso' ? 'perso' : 'guide')
  const [p, setP] = React.useState(g0.p)
  const [names, setNames] = React.useState<string[]>(g0.n)
  const [t, setT] = React.useState<string[]>([0, 1, 2].map((i) => f1(g0.t?.[i])))
  const resync = () => {
    const g = seuilGet(useUI.getState().seuils, kind, undefined, true)
    setMode(useUI.getState().seuils[kind]?.mode === 'perso' ? 'perso' : 'guide'); setP(g.p); setNames(g.n); setT([0, 1, 2].map((i) => f1(g.t?.[i])))
  }
  React.useEffect(resync, [kind]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null
  const hasGuide = !!GD_STRIP[kind]
  const changeP = (pk: string) => { setP(pk); const q = seuilGet(prefs, kind, pk); setT([0, 1, 2].map((i) => f1(q.t?.[i]))) }
  const P = d.P[p]

  const save = () => {
    const tv = t.map((x) => parseNum(x)), vide = tv.every((v) => v === null)
    if (!vide && (!tv.every((v) => v !== null) || !((tv[0] as number) < (tv[1] as number) && (tv[1] as number) < (tv[2] as number)))) { toast.error('Seuils non enregistrés : trois valeurs croissantes sont attendues.'); return }
    const u = { ...(prefs[kind] ?? {}) }
    if (hasGuide) u.mode = mode
    u.p = p; u.n = names
    u.byP = { ...(u.byP ?? {}), [p]: vide ? null : (tv as number[]) }
    set({ seuils: { ...prefs, [kind]: u } })
    toast.success('Seuils enregistrés'); onDone?.()
  }
  const reset = () => { const { [kind]: _x, ...rest } = prefs; void _x; set({ seuils: rest }); toast.success('Valeurs par défaut rétablies'); setTimeout(resync); onDone?.() }

  return (
      <>
        <div className="grid gap-4">
          {hasGuide && (
            <Field label="Classement des couches">
              <Select value={mode} onValueChange={(v) => setMode(v as 'guide' | 'perso')}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="guide">Guide ISO 22476 : grille choisie d’après la lithologie de la couche</SelectItem><SelectItem value="perso">Seuils personnalisés (ci-dessous)</SelectItem></SelectContent></Select>
            </Field>
          )}
          <div className={mode === 'guide' && hasGuide ? 'pointer-events-none grid gap-4 opacity-50' : 'grid gap-4'}>
            <Field label="Paramètre de découpage">
              <Select value={p} onValueChange={changeP}><SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(d.P).map(([k, q]) => <SelectItem key={k} value={k}>{q.l}{q.u ? ` (${q.u})` : ''}</SelectItem>)}</SelectContent></Select>
            </Field>
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <Input className="h-9 flex-1" value={names[i] ?? ''} aria-label={`Nom de la classe ${i + 1}`} onChange={(e) => setNames((a) => a.map((x, j) => (j === i ? e.target.value : x)))} />
                  <span className="w-16 text-xs text-muted-foreground">{i < 3 ? 'jusqu’à' : 'au-delà'}</span>
                  {i < 3 ? <><Input className="h-9 w-24 text-right tabular-nums" inputMode="decimal" placeholder="auto" value={t[i]} aria-label={`Seuil ${i + 1}`} onChange={(e) => setT((a) => a.map((x, j) => (j === i ? e.target.value : x)))} /><span className="w-14 text-xs text-muted-foreground">{P.u}</span></> : <span className="text-xs text-muted-foreground">du dernier seuil</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">{onCancel ? <Button size="sm" variant="outline" onClick={onCancel}>Annuler</Button> : <Button size="sm" variant="outline" onClick={resync}>Annuler les changements</Button>}<Button size="sm" variant="outline" onClick={reset}>Valeurs par défaut</Button><Button size="sm" onClick={save}>Enregistrer</Button></div>
      </>
  )
}
