import * as React from 'react'
import { ChevronRight, Info } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Tip } from '@/components/ui/tooltip'
import { usePageSlot } from '@/components/pageSlot'
import { cn } from '@/lib/utils'
import { parseNum } from '@/lib/io'

/**
 * En-tête de page : il ne prend pas de ligne à lui. Aide (ⓘ), sous-titre et boutons vont dans la barre du haut,
 * à côté du fil d'Ariane qui donne déjà le nom de la page ; le titre reste dans un h1 lu par les lecteurs d'écran.
 * `keepTitle` affiche aussi le titre dans la barre (titre variable, ex. nom du sondage).
 * Sans barre du haut (impression, test isolé), l'en-tête reste à sa place, sur une ligne.
 */
/**
 * Place des boutons de page dans la barre du haut, par paliers : le sous-titre se coupe d'abord (CSS), puis
 * 1 = icônes seules, texte en infobulle (data-compact, voir index.css), 2 = en dernier recours, l'emplacement passe sur une
 * seconde ligne de la barre (data-wrap). On revient au palier précédent quand la barre retrouve la largeur mesurée au moment
 * de la réduction (largeur de la barre entière : elle ne change pas quand l'emplacement passe à la ligne).
 */
function useCompact(slot: HTMLElement | null) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el || !slot || typeof ResizeObserver === 'undefined') return
    let niv = 0
    const besoin = [0, 0, 0]
    const barre = slot.parentElement ?? slot
    const deborde = () => slot.scrollWidth > slot.clientWidth + 1
    const appliquer = () => {
      el.toggleAttribute('data-compact', niv >= 1); slot.toggleAttribute('data-wrap', niv >= 2)
      el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
        if (!b.querySelector(':scope > svg:first-child') || b.getAttribute('aria-label')) return
        if (niv >= 1) { if (!b.title) { b.title = b.textContent?.trim() ?? ''; b.dataset.titreAuto = '1' } } else if (b.dataset.titreAuto) { b.removeAttribute('title'); delete b.dataset.titreAuto }
      })
    }
    const maj = () => {
      while (niv > 0 && barre.clientWidth > besoin[niv]) { niv--; appliquer() }
      while (niv < 2 && deborde()) { niv++; besoin[niv] = barre.clientWidth + 1; appliquer() }
    }
    maj()
    const ro = new ResizeObserver(maj); ro.observe(barre); ro.observe(el)
    return () => { ro.disconnect(); slot.removeAttribute('data-wrap') }
  }, [slot])
  return ref
}

export function PageHeader({ title, description, sub, actions, className, keepTitle }: { title: string; description?: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; className?: string; keepTitle?: boolean }) {
  const slot = usePageSlot((s) => s.el)
  const acts = useCompact(slot)
  const info = description && <Tip label={<span className="block max-w-sm text-xs leading-relaxed">{description}</span>}><button type="button" aria-label="À propos de cette page" className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"><Info className="h-4 w-4" /></button></Tip>
  // rien n'est rendu dans la page elle-même : pas de ligne ni d'espacement perdus au-dessus du contenu
  if (slot) return createPortal(<>
      <h1 className="sr-only">{title}</h1>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {info}
        {keepTitle && <span className="shrink-0 text-sm font-semibold">{title}</span>}
        {sub && <span className="truncate text-sm text-muted-foreground">{keepTitle ? '· ' : ''}{sub}</span>}
      </div>
      {actions && <div ref={acts} data-acts className="ml-auto flex shrink-0 items-center justify-end gap-1.5 [&_button]:h-8">{actions}</div>}
    </>, slot)
  return (
    <div className={cn('flex min-h-9 flex-wrap items-center justify-between gap-3', className)}>
      <div className="flex min-w-0 items-center gap-1.5">
        <h1 className="truncate text-base font-semibold tracking-tight">{title}</h1>
        {sub && <span className="truncate text-sm text-muted-foreground">· {sub}</span>}
        {info}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 [&_button]:h-8">{actions}</div>}
    </div>
  )
}

/** Date au format français jj/mm/aaaa (stockée en ISO aaaa-mm-jj), quelle que soit la langue du navigateur */
export function DateInput({ value, onChange, className, ariaLabel }: { value: string | null | undefined; onChange: (iso: string | undefined) => void; className?: string; ariaLabel?: string }) {
  const toFr = (v?: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '' }
  const [txt, setTxt] = React.useState(toFr(value))
  React.useEffect(() => setTxt(toFr(value)), [value])
  const commit = () => {
    const t = txt.trim()
    if (!t) { if (value) onChange(undefined); return }
    const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/.exec(t)
    if (!m) { setTxt(toFr(value)); return }
    const y = m[3].length === 2 ? '20' + m[3] : m[3], iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    if (isNaN(Date.parse(iso))) { setTxt(toFr(value)); return }
    if (iso !== value) onChange(iso)
    setTxt(toFr(iso))
  }
  return <input inputMode="numeric" placeholder="jj/mm/aaaa" aria-label={ariaLabel} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    className={cn('h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm tabular-nums shadow-sm placeholder:text-placeholder focus:outline-none focus:ring-1 focus:ring-ring', className)} />
}

export function EmptyState({ icon, title, description, children }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
      {icon && <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>}
      <div className="text-base font-semibold">{title}</div>
      {description && <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}

/** Champ numérique : valide à la sortie du champ ou sur Entrée ; accepte la virgule décimale */
export const NumInput = React.forwardRef<
  HTMLInputElement,
  { value: number | null | undefined; onCommit: (v: number | null) => void; decimals?: number | 'sci'; placeholder?: string; className?: string; disabled?: boolean; min?: number; max?: number; ariaLabel?: string; title?: string }
>(({ value, onCommit, decimals = 2, placeholder, className, disabled, min, max, ariaLabel, title }, ref) => {
  const fmt = (v: number | null | undefined) => (v === null || v === undefined || !isFinite(v) ? '' : decimals === 'sci' ? v.toExponential(2).replace('.', ',') : String(Math.round(v * 10 ** decimals) / 10 ** decimals).replace('.', ','))
  const [txt, setTxt] = React.useState(fmt(value))
  const [focus, setFocus] = React.useState(false)
  const annule = React.useRef(false) // Échap : sortir sans enregistrer
  React.useEffect(() => { if (!focus) setTxt(fmt(value)) }, [value, focus]) // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    let v = parseNum(txt)
    if (v !== null) { if (min !== undefined) v = Math.max(min, v); if (max !== undefined) v = Math.min(max, v) }
    if (v !== (value ?? null)) onCommit(v)
    setTxt(fmt(v))
  }
  return (
    <input ref={ref} inputMode="decimal" value={txt} placeholder={placeholder} disabled={disabled} aria-label={ariaLabel} title={title}
      onFocus={(e) => { setFocus(true); e.currentTarget.select() }}
      onBlur={() => { setFocus(false); if (annule.current) { annule.current = false; setTxt(fmt(value)); return } commit() }}
      onChange={(e) => setTxt(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); if (e.key === 'Escape') { const el = e.currentTarget as HTMLInputElement; if (txt !== fmt(value)) { e.preventDefault(); e.stopPropagation(); setTxt(fmt(value)); requestAnimationFrame(() => el.select()) } else { annule.current = true; el.blur() } } }}
      className={cn('h-8 w-full rounded-md text-[0.8125rem] tabular-nums border border-transparent bg-transparent px-2 text-right transition-colors hover:border-input focus:border-input focus:bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50', className)} />
  )
})
NumInput.displayName = 'NumInput'

/** Champ texte validé à la sortie */
export function TextInput({ value, onCommit, className, placeholder, ariaLabel, list }: { value: string; onCommit: (v: string) => void; className?: string; placeholder?: string; ariaLabel?: string; list?: string }) {
  const [txt, setTxt] = React.useState(value)
  React.useEffect(() => setTxt(value), [value])
  return (
    <input value={txt} placeholder={placeholder} aria-label={ariaLabel} list={list} onChange={(e) => setTxt(e.target.value)}
      onBlur={() => { if (txt !== value) onCommit(txt) }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); if (e.key === 'Escape') { setTxt(value); (e.currentTarget as HTMLInputElement).blur() } }}
      className={cn('h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-sm transition-colors hover:border-input focus:border-input focus:bg-background focus:outline-none focus:ring-1 focus:ring-ring', className)} />
  )
}

export function Swatch({ color, className }: { color: string; className?: string }) {
  return <span className={cn('inline-block h-3 w-3 shrink-0 rounded-[3px] border border-black/10', className)} style={{ background: color }} />
}

export function Kpi({ label, value, hint, icon, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode; tone?: 'default' | 'warn' | 'err' | 'ok' }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        <span>{label}</span>
        {icon && <span className="[&_svg]:size-4">{icon}</span>}
      </div>
      <div className={cn('mt-1.5 text-2xl font-semibold tabular-nums tracking-tight', tone === 'err' && 'text-destructive', tone === 'warn' && 'text-warning', tone === 'ok' && 'text-success')}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

export function Field({ label, hint, children, className }: { label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const lid = React.useId()
  const box = React.useRef<HTMLDivElement>(null)
  // relie l'étiquette au premier champ (input, liste, case…) : nom accessible et clic sur l'étiquette
  const ctl = () => box.current?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select, button[role=combobox], [role=switch], [role=checkbox]') ?? null
  React.useEffect(() => {
    const c = ctl()
    if (c && !c.hasAttribute('aria-label') && !c.hasAttribute('aria-labelledby')) c.setAttribute('aria-labelledby', lid)
  })
  return (
    <div ref={box} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5', className)}>
      <label id={lid} className="text-xs font-medium text-muted-foreground" onClick={() => ctl()?.focus()}>{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Virtualisation minimale pour de longs tableaux (hauteur de ligne fixe) */
export function useVirtual(count: number, rowH: number, overscan = 12) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [st, setSt] = React.useState({ top: 0, h: 600 })
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const on = () => setSt({ top: el.scrollTop, h: el.clientHeight })
    on()
    el.addEventListener('scroll', on, { passive: true })
    const ro = new ResizeObserver(on)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', on); ro.disconnect() }
  }, [])
  const start = Math.max(0, Math.floor(st.top / rowH) - overscan)
  const end = Math.min(count, Math.ceil((st.top + st.h) / rowH) + overscan)
  return { ref, start, end, padTop: start * rowH, padBottom: Math.max(0, (count - end) * rowH) }
}

/** Carte de panneau latéral repliable : titre, résumé visible replié, action à droite */
export function SideCard({ title, sub, summary, defaultOpen = true, action, children, className }: { title: React.ReactNode; sub?: React.ReactNode; summary?: React.ReactNode; defaultOpen?: boolean; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = React.useState(defaultOpen)
  return (
    <div className={cn('rounded-xl border bg-card shadow-sm', className)}>
      <div className="flex items-center gap-1 px-3 py-2">
        <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">{title}{sub && <span className="font-normal text-muted-foreground"> · {sub}</span>}</span>
            {!open && summary && <span className="block truncate text-xs text-muted-foreground">{summary}</span>}</span>
        </button>
        {action}
      </div>
      {open && <div className="space-y-3 border-t px-3 py-3 text-sm">{children}</div>}
    </div>
  )
}

/** Statut d'une valeur ou d'une grille : « normatif » (texte de norme), « empirique » (corrélation publiée) ou « indicatif » (seuil de pratique ou réglage de l'appli, à caler) */
const REF = {
  norm: { l: 'normatif', c: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', t: 'Valeur ou méthode tirée d’un texte normatif.' },
  emp: { l: 'empirique', c: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', t: 'Corrélation ou classification publiée, à valider localement.' },
  indic: { l: 'indicatif', c: 'bg-amber-500/20 text-amber-800 dark:text-amber-300', t: 'Seuil de pratique ou réglage de l’application : à caler sur votre contexte et à valider par l’ingénieur.' },
} as const
export function RefBadge({ kind, note, className }: { kind: keyof typeof REF; note?: string; className?: string }) {
  const r = REF[kind]
  return <Tip label={note ? `${r.t} ${note}` : r.t}><span className={cn('inline-flex shrink-0 cursor-help items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium', r.c, className)}>{r.l}</span></Tip>
}
