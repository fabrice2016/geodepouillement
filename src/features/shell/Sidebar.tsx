import { useShallow } from 'zustand/react/shallow'
import { ChevronsLeft, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { useUI } from '@/store/ui'
import { useProject } from '@/store/project'
import { NAV, pageKey } from './nav'
import { useQc } from '@/lib/useQc'
import { Badge } from '@/components/ui/badge'

export function Sidebar() {
  const { page, setPage, sidebar, set } = useUI(useShallow((s) => ({ page: s.page, setPage: s.setPage, sidebar: s.sidebar, set: s.set })))
  const name = useProject((s) => s.project.name)
  const qc = useQc()
  const nErr = qc.filter((q) => q.sev === 'err').length
  return (
    <aside className={cn('hidden md:flex shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200', sidebar ? 'w-60' : 'w-[60px]')}>
      <div className={cn('flex h-14 items-center gap-2 border-b', sidebar ? 'px-3' : 'justify-center px-0')}>
        <Tip label={sidebar ? 'Réduire le menu' : 'Étendre le menu'} side="right">
          <button onClick={() => set({ sidebar: !sidebar })} aria-label={sidebar ? 'Réduire le menu' : 'Étendre le menu'} className="flex min-w-0 items-center gap-2.5 rounded-lg text-left outline-none ring-ring focus-visible:ring-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-105"><Layers className="h-4.5 w-4.5" /></span>
            {sidebar && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold">GéoDépouillement</span>
                <span className="block truncate text-xs text-muted-foreground" title={name}>{name}</span>
              </span>
            )}
          </button>
        </Tip>
        {sidebar && <Button variant="ghost" size="icon-sm" className="ml-auto shrink-0 text-muted-foreground" onClick={() => set({ sidebar: false })} aria-label="Réduire le menu"><ChevronsLeft /></Button>}
      </div>
      <nav className="flex-1 overflow-y-auto scroll-thin p-2" aria-label="Navigation principale">
        {NAV.map((g, gi) => (
          <div key={g.group} className={cn(gi > 0 && 'mt-3')}>
            {sidebar ? <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">{g.group}</div> : gi > 0 && <div className="mx-2 mb-2 border-t" />}
            {g.items.map((it) => {
              const Icon = it.icon
              const active = page === it.page
              const btn = (
                <button key={it.page} onClick={() => setPage(it.page)} aria-current={active ? 'page' : undefined}
                  className={cn('group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors', active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground', !sidebar && 'justify-center px-0')}>
                  <Icon className="h-4 w-4 shrink-0" />
                  {sidebar && <span className="truncate">{it.label}</span>}
                  {sidebar && pageKey(it.page) && <kbd className="ml-auto hidden rounded border border-transparent px-1 text-[10px] font-normal text-muted-foreground/70 group-hover:border-border group-hover:inline">{pageKey(it.page)}</kbd>}
                  {it.page === 'apercu' && nErr > 0 && (sidebar ? <Badge variant="destructive" className="ml-auto px-1.5 py-0">{nErr}</Badge> : <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-destructive" />)}
                  {active && <span className="absolute -left-2 top-1.5 h-6 w-1 rounded-r bg-primary" />}
                </button>
              )
              return sidebar ? <Tip key={it.page} label={it.hint} side="right">{btn}</Tip> : <Tip key={it.page} label={`${it.label}${pageKey(it.page) ? ` (${pageKey(it.page)})` : ''}`} side="right">{btn}</Tip>
            })}
          </div>
        ))}
      </nav>
    </aside>
  )
}

export function MobileNav() {
  const { page, setPage } = useUI(useShallow((s) => ({ page: s.page, setPage: s.setPage })))
  const items = NAV.flatMap((g) => g.items)
  return (
    <nav className="md:hidden flex shrink-0 gap-1 overflow-x-auto border-b bg-sidebar px-2 py-1.5 scroll-thin" aria-label="Navigation principale">
      {items.map((it) => {
        const Icon = it.icon
        return (
          <button key={it.page} onClick={() => setPage(it.page)} className={cn('flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium', page === it.page ? 'bg-primary/10 text-primary' : 'text-muted-foreground')}>
            <Icon className="h-3.5 w-3.5" />{it.label}
          </button>
        )
      })}
    </nav>
  )
}
