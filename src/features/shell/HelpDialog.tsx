import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const KEYS: [string, string][] = [
  ['Ctrl K', 'Palette : aller à une page, un sondage, une action'],
  ['Ctrl S', 'Exporter le projet (.json)'],
  ['Ctrl O', 'Ouvrir un projet (.json)'],
  ['Ctrl Z / Ctrl Maj Z', 'Annuler / rétablir'],
  ['Alt 1 … Alt 9', 'Aller à l’étape 1 à 9 du menu (Aperçu → Profils)'],
  ['Alt PgPréc / PgSuiv', 'Étape précédente / suivante du menu'],
  ['Alt ↑ / Alt ↓', 'Sondage précédent / suivant (selon le filtre de groupe)'],
  ['?', 'Cette aide'],
  ['↑ ↓', 'Mesures : changer de ligne dans la colonne'],
  ['Entrée / Échap', 'Valider / annuler la saisie d’une cellule'],
  ['Glisser une limite', 'Coupe : déplacer la limite de strate (Maj = pas de 1 cm)'],
  ['Double-clic strate', 'Coupe : scinder la strate'],
  ['Double-clic limite', 'Coupe : fusionner les deux strates'],
  ['Alt ← / Alt →', 'Essais bruts : essai précédent / suivant'],
  ['Ctrl Entrée', 'Essais bruts : retenir l’essai et passer au suivant'],
  ['Glisser p1 / p2 / pf', 'Pressiomètre : plage pseudo-élastique et pression de fluage (libre, ou aimantée aux paliers)'],
  ['Molette / glisser', 'Plan : zoom et déplacement'],
]
export function HelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Raccourcis et gestes</DialogTitle><DialogDescription>Les gestes de la souris et du clavier de l’application.</DialogDescription></DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {KEYS.map(([k, d]) => <div key={k} className="contents"><dt className="whitespace-nowrap"><kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs font-medium">{k}</kbd></dt><dd className="text-muted-foreground">{d}</dd></div>)}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
