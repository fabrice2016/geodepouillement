import * as React from 'react'
import { create } from 'zustand'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'

interface S { open: boolean; title: string; desc: string; action: string; danger: boolean; resolve?: (v: boolean) => void }
const useConfirmStore = create<S>(() => ({ open: false, title: '', desc: '', action: 'Confirmer', danger: false }))

export function confirm(title: string, desc = '', opts: { action?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => useConfirmStore.setState({ open: true, title, desc, action: opts.action ?? 'Confirmer', danger: !!opts.danger, resolve }))
}
export function ConfirmHost() {
  const s = useConfirmStore()
  const close = (v: boolean) => { s.resolve?.(v); useConfirmStore.setState({ open: false, resolve: undefined }) }
  return (
    <AlertDialog open={s.open} onOpenChange={(o) => { if (!o) close(false) }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{s.title}</AlertDialogTitle>{s.desc && <AlertDialogDescription>{s.desc}</AlertDialogDescription>}</AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(false)}>Annuler</AlertDialogCancel>
          <AlertDialogAction className={s.danger ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : ''} onClick={() => close(true)}>{s.action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
