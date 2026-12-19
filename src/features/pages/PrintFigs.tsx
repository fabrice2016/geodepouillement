import * as React from 'react'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { engine } from '@/core/raw/api'
import { cn } from '@/lib/utils'

interface Fig { l: string; w?: number; h?: number; d?: string; g?: string }
const A = () => engine.coupeApi
const FIGS = () => A().CP_FIGS as Record<string, Fig>
const nrm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe')

/** Vignette d'un figuré (le motif du moteur, répété) */
export function FigSwatch({ k, color, className }: { k: string; color?: string; className?: string }) {
  const F = FIGS()[k], id = React.useId().replace(/:/g, '')
  if (!F?.d) return <span className={cn('inline-block h-5 w-8 shrink-0 rounded-sm border', className)} style={{ background: color || 'transparent' }} />
  return (
    <svg width="32" height="20" className={cn('shrink-0 rounded-sm border', className)} aria-hidden="true">
      <defs><pattern id={id} width={F.w} height={F.h} patternUnits="userSpaceOnUse" patternTransform="scale(1.6)" dangerouslySetInnerHTML={{ __html: F.d }} /></defs>
      <rect width="32" height="20" fill={color || '#fff'} /><rect width="32" height="20" fill={`url(#${id})`} />
    </svg>
  )
}

/** Choix d'un figuré dans la liste complète, regroupée par famille de roches et de sols */
export function FigPicker({ value, color, onChange }: { value: string; color?: string; onChange: (k: string) => void }) {
  const figs = FIGS(), meta = A().CP_FIG_META as Record<string, string[]>
  return (
    <Select value={value || 'none'} onValueChange={onChange}>
      <SelectTrigger className="h-8 text-xs" aria-label="Figuré"><span className="flex min-w-0 items-center gap-2"><FigSwatch k={value || 'none'} color={color} /><SelectValue /></span></SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectItem value="none">{figs.none.l}</SelectItem>
        {Object.entries(meta).map(([g, ks]) => (
          <SelectGroup key={g}><SelectLabel>{g}</SelectLabel>
            {ks.filter((k) => figs[k]).map((k) => <SelectItem key={k} value={k}><span className="flex items-center gap-2"><FigSwatch k={k} color={color} />{figs[k].l}</span></SelectItem>)}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Nom de couche avec saisie assistée : propositions issues des figurés et des formations courantes (Infoterre) */
export function NameCombo({ value, color, onType, onPick, onBlurFig }: { value: string; color?: string; onType: (v: string) => void; onPick: (name: string, fig: string) => void; onBlurFig: (name: string) => void }) {
  const [open, setOpen] = React.useState(false)
  const [hi, setHi] = React.useState(0)
  const figs = FIGS()
  const all = React.useMemo(() => {
    const m = new Map<string, string>()
    ;(A().CP_NOMS as [string, string][]).forEach(([n, k]) => m.set(n, k))
    Object.entries(figs).forEach(([k, f]) => { if (k !== 'none' && !m.has(f.l)) m.set(f.l, k) })
    return [...m.entries()]
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const q = nrm(value.trim())
  const list = (q ? all.filter(([n]) => nrm(n).includes(q) && nrm(n) !== q) : []).sort((a, b) => (nrm(a[0]).startsWith(q) ? 0 : 1) - (nrm(b[0]).startsWith(q) ? 0 : 1)).slice(0, 8)
  const pick = (i: number) => { const it = list[i]; if (!it) return; onPick(it[0], it[1]); setOpen(false) }
  return (
    <div className="relative flex-1">
      <Input className="h-8" value={value} aria-label="Nom de la couche" role="combobox" aria-expanded={open && list.length > 0} aria-autocomplete="list" autoComplete="off"
        onChange={(e) => { onType(e.target.value); setOpen(true); setHi(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); onBlurFig(value) }}
        onKeyDown={(e) => {
          if (!open || !list.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % list.length) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + list.length) % list.length) }
          else if (e.key === 'Enter' || e.key === 'Tab') { if (e.key === 'Enter') e.preventDefault(); pick(hi) }
          else if (e.key === 'Escape') setOpen(false)
        }} />
      {open && list.length > 0 && (
        <ul role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md scroll-thin">
          {list.map(([n, k], i) => (
            <li key={n} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); pick(i) }} onMouseEnter={() => setHi(i)}
              className={cn('flex cursor-pointer items-center gap-2 rounded px-2 py-1', i === hi && 'bg-accent')}><FigSwatch k={k} color={color} />{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

type Lit = { col?: string; name?: string; litho?: string; fig?: string }
/** Réglage d'une couche pour la coupe imprimée : formation (stratigraphie), lithologie, figuré, couleur.
 *  Le figuré ne renomme plus la formation : son libellé sert de lithologie quand aucune n'est saisie. */
export function LitEdit({ layer, lc, set, compact }: { layer: { id: string; name: string; litho?: string; color: string }; lc: Lit; set: (patch: Lit) => void; compact?: boolean }) {
  const figs = engine.coupeApi.CP_FIGS as Record<string, { l: string }>
  const figL = lc.fig && lc.fig !== 'none' ? figs[lc.fig]?.l ?? '' : ''
  // anciens réglages : le nom avait été remplacé par le libellé du figuré
  const formation = lc.name && lc.name !== figL ? lc.name : layer.name
  const col = lc.col || layer.color || '#dddddd'
  const lab = (t: string, el: React.ReactNode) => <label className="grid gap-1 text-xs text-muted-foreground">{t}{el}</label>
  return (
    <div className={cn('grid gap-2', !compact && 'gap-3')}>
      <div className="flex items-end gap-1.5">
        {compact && <input type="color" className="h-8 w-9 shrink-0 cursor-pointer rounded border bg-transparent p-0.5" value={col} aria-label={`Couleur de ${layer.name}`} onChange={(e) => set({ col: e.target.value })} />}
        <div className="min-w-0 flex-1">{lab('Formation (stratigraphie)', <NameCombo value={formation} color={col} onType={(v) => set({ name: v })} onPick={(n, k) => set({ name: n, fig: k })}
          onBlurFig={(n) => { if (!lc.fig || lc.fig === 'none') { const k = engine.coupeApi.cpAutoFig(lc.litho || layer.litho || n); if (k) set({ fig: k }) } }} />)}</div>
      </div>
      {lab('Lithologie', <Input className="h-8" value={lc.litho ?? ''} placeholder={layer.litho || figL || 'ex. Sable graveleux brun'} aria-label={`Lithologie de ${layer.name}`}
        onChange={(e) => set({ litho: e.target.value || undefined })}
        onBlur={(e) => { const v = e.target.value.trim(); if (v && (!lc.fig || lc.fig === 'none')) { const k = engine.coupeApi.cpAutoFig(v); if (k) set({ fig: k }) } }} />)}
      {lab('Figuré', <FigPicker value={lc.fig || 'none'} color={col} onChange={(v) => set({ fig: v })} />)}
      {!compact && <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Couleur<input type="color" className="h-8 w-12 cursor-pointer rounded border bg-transparent p-0.5" value={col} onChange={(e) => set({ col: e.target.value })} /></label>}
    </div>
  )
}
