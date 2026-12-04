import * as React from 'react'
import { ClipboardCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { parseRefNames } from '@/core/refplan'
import { actions, useProject } from '@/store/project'

/** Saisie du plan d'implantation de référence (sondages prévus et annulés) : sert au contrôle de cohérence des sondages importés */
export function RefPlanButton() {
  const refPlan = useProject((s) => s.project.refPlan)
  const [open, setOpen] = React.useState(false)
  const [prevus, setPrevus] = React.useState('')
  const [annules, setAnnules] = React.useState('')
  React.useEffect(() => { if (open) { setPrevus(refPlan?.prevus ?? ''); setAnnules(refPlan?.annules ?? '') } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const np = parseRefNames(prevus), na = parseRefNames(annules)
  const nAct = np.filter((x) => !na.some((a) => a.key === x.key)).length
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><ClipboardCheck /> Plan de référence{refPlan ? ` · ${parseRefNames(refPlan.prevus).length}` : ''}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Plan d’implantation de référence</DialogTitle>
          <DialogDescription>Listez les sondages du plan : les contrôles signalent ceux qui manquent, ceux qui sont annulés mais présents, et ceux qui ne figurent pas au plan.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <label className="block space-y-1.5"><span className="font-medium">Sondages prévus</span>
            <Textarea rows={4} value={prevus} onChange={(e) => setPrevus(e.target.value)} placeholder="SD1-SD8, SD4 bis, SD10-SD18, SD22-SD25, SD27, SP1-SP4, SC1-SC4" className="font-mono text-xs" />
          </label>
          <label className="block space-y-1.5"><span className="font-medium">Sondages annulés</span>
            <Textarea rows={2} value={annules} onChange={(e) => setAnnules(e.target.value)} placeholder="SD9, SD19-SD21, SD26, SD28-SD30" className="font-mono text-xs" />
          </label>
          <p className="text-xs text-muted-foreground">Séparez par des virgules ou des retours à la ligne ; les plages s’écrivent « SD1-SD8 ». Les carottés (SC…) ne demandent pas de mesures. Un sondage listé dans les deux zones est considéré comme annulé.
            {np.length + na.length > 0 && <> · <b className="text-foreground">{nAct} à réaliser</b>, {na.length} annulé{na.length > 1 ? 's' : ''}.</>}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => { setPrevus(''); setAnnules('') }}>Effacer</Button>
          <Button variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
          <Button onClick={() => { actions.setRefPlan(prevus, annules); setOpen(false) }}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
