import * as React from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Filet de sécurité : une erreur dans une page affiche un message au lieu d'une page blanche ; le projet n'est pas touché */
export class PageBoundary extends React.Component<{ page: string; children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  componentDidCatch(err: Error) { console.error('Erreur dans la page', this.props.page, err) }
  componentDidUpdate(prev: { page: string }) { if (prev.page !== this.props.page && this.state.err) this.setState({ err: null }) }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="mx-auto mt-16 max-w-lg rounded-lg border bg-card p-6 text-sm">
        <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-warning" /> Cet écran a rencontré une erreur</div>
        <p className="mt-2 text-muted-foreground">Vos données ne sont pas perdues : le projet est enregistré dans ce navigateur. Réessayez, ou annulez la dernière action (Ctrl+Z).</p>
        <p className="mt-2 break-words rounded bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">{this.state.err.message}</p>
        <div className="mt-4 flex gap-2"><Button onClick={() => this.setState({ err: null })}>Réessayer</Button><Button variant="outline" onClick={() => location.reload()}>Recharger l’application</Button></div>
      </div>
    )
  }
}
