import * as React from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { groupsOf } from '@/core/calc'
import { prefixeLabel, prefixeNom } from '@/features/plan/sondIcon'
import { useUI } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

/** Type d'un sondage pour les filtres : préfixe du nom (« # » s'il n'en a pas) */
export const cleType = (name: string) => prefixeNom(name) || '#'

/** Filtre par type de sondage (préfixe du nom : SP, RT, EM…) : types présents (du plus fréquent au moins fréquent), liste filtrée */
export function useFiltreType(list: Sondage[], voulu: string | undefined) {
  const types = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const s of list) { const k = cleType(s.name); m.set(k, (m.get(k) ?? 0) + 1) }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [list])
  const typ = voulu && types.some(([k]) => k === voulu) ? voulu : ''
  const filtree = React.useMemo(() => (typ ? list.filter((s) => cleType(s.name) === typ) : list), [list, typ])
  return { types, typ, filtree }
}

export const typeOptions = (types: [string, number][], total: number): [string, string][] => [
  ['__all', `Tous les sondages · ${total}`],
  ...types.map(([k, n]) => [k, `${k === '#' ? 'Sans préfixe' : k}${prefixeLabel(k) ? ` · ${prefixeLabel(k)}` : ''} · ${n}`] as [string, string]),
]

/** Sélecteur de type de sondage (masqué s'il n'y a qu'un type) */
export function TypeSelect({ types, total, typ, onChange, className = 'h-8 w-56 text-xs' }: { types: [string, number][]; total: number; typ: string; onChange: (t: string) => void; className?: string }) {
  if (types.length < 2) return null
  return (
    <Select value={typ || '__all'} onValueChange={(v) => onChange(v === '__all' ? '' : v)}>
      <SelectTrigger className={className} aria-label="Type de sondage" title="Ne garder que les sondages d’un même type (d’après le début de leur nom)"><SelectValue /></SelectTrigger>
      <SelectContent>{typeOptions(types, total).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
    </Select>
  )
}

/** Sélecteur d'ouvrage (groupe de sondages) : filtre commun à toute l'appli, le même que celui de la barre du haut */
export function OuvrageSelect({ project, className = 'h-8 w-48 text-xs' }: { project: Project; className?: string }) {
  const filter = useUI((s) => s.groupFilter)
  const groups = groupsOf(project)
  if (!groups.length) return null
  return (
    <Select value={filter || '__all'} onValueChange={(v) => useUI.getState().set({ groupFilter: v === '__all' ? '' : v })}>
      <SelectTrigger className={className} aria-label="Ouvrage"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">Tous les ouvrages · {project.sondages.length}</SelectItem>
        {groups.map((g) => <SelectItem key={g} value={g}>{g} · {project.sondages.filter((s) => s.grp === g).length}</SelectItem>)}
        {project.sondages.some((s) => !s.grp) && <SelectItem value="__none">(sans ouvrage) · {project.sondages.filter((s) => !s.grp).length}</SelectItem>}
      </SelectContent>
    </Select>
  )
}
