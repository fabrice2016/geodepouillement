import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const NOUVEAU = '__nouveau__'

/** Choix de l'ouvrage d'une emprise : un ouvrage existant ou un nouveau, saisi */
export function EmpriseDialog({ open, groupes, defaut, nSond, onValider, onAnnuler }: { open: boolean; groupes: string[]; defaut?: string; nSond: number; onValider: (grp: string) => void; onAnnuler: () => void }) {
  const [choix, setChoix] = React.useState(NOUVEAU)
  const [nom, setNom] = React.useState('')
  React.useEffect(() => { if (open) { setChoix(defaut && groupes.includes(defaut) ? defaut : groupes.length ? groupes[0] : NOUVEAU); setNom('') } }, [open, defaut, groupes.join('|')])
  const grp = choix === NOUVEAU ? nom.trim() : choix
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onAnnuler() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ouvrage de l’emprise</DialogTitle>
          <DialogDescription>{nSond > 0 ? `${nSond} sondage${nSond > 1 ? 's tombent' : ' tombe'} dans cette emprise : ${nSond > 1 ? 'ils prendront' : 'il prendra'} l’ouvrage choisi.` : 'Aucun sondage dans cette emprise pour l’instant ; ceux que vous y placerez prendront l’ouvrage choisi.'}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (grp) onValider(grp) }}>
          <Select value={choix} onValueChange={setChoix}>
            <SelectTrigger aria-label="Ouvrage"><SelectValue /></SelectTrigger>
            <SelectContent>
              {groupes.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
              <SelectItem value={NOUVEAU}>Nouvel ouvrage…</SelectItem>
            </SelectContent>
          </Select>
          {choix === NOUVEAU && <Input autoFocus placeholder="Nom de l’ouvrage (ex. Maison T5, Garage)" value={nom} onChange={(e) => setNom(e.target.value)} aria-label="Nom du nouvel ouvrage" />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onAnnuler}>Annuler</Button>
            <Button type="submit" disabled={!grp}>Valider</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
