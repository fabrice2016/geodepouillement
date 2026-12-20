/**
 * Navigation clavier commune aux grilles de saisie (façon tableur), branchée sur le conteneur du tableau :
 * - Entrée : valide et descend (Maj+Entrée : remonte) ; en dernière ligne, ajoute une ligne si la grille le permet ;
 * - flèches ↑ ↓ : ligne voisine ; ← → : colonne voisine quand la case vient d'être atteinte ou que le curseur est au bout du texte ;
 * - Tab / Maj+Tab : colonne suivante / précédente, puis ligne suivante / précédente (cases à cocher et boutons sautés) ;
 * - Échap : annule la saisie en cours de la case ;
 * - Ctrl (⌘) + Entrée : insère une ligne sous la ligne courante ; Ctrl (⌘) + Suppr (ou Ctrl+Maj+Retour arrière) : supprime la ligne ;
 *   Ctrl (⌘) + D : recopie la valeur de la case du dessus.
 * Les cases sont les champs de saisie de chaque ligne <tr> (input texte, textarea, liste déroulante) ; les grilles virtualisées
 * repèrent leurs cases par data-r (ligne) et data-c (colonne).
 */
import type * as React from 'react'

export interface GridOpts {
  /** ajoute une ligne en fin de grille (Entrée ou Tab sur la dernière case) */
  addRow?: () => void
  /** insère une ligne sous la ligne r (index de ligne de la grille) */
  insertRow?: (r: number) => void
  /** supprime la ligne r */
  deleteRow?: (r: number) => void
  /** hauteur d'une ligne, pour les grilles virtualisées : défile pour atteindre une ligne pas encore affichée */
  rowH?: number
}

const CELL = 'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [role=combobox]:not([disabled])'
const textual = (el: Element): el is HTMLInputElement | HTMLTextAreaElement => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement

/** valeur au moment où la case a pris le focus, pour Échap */
const initial = new WeakMap<Element, string>()
if (typeof document !== 'undefined') document.addEventListener('focusin', (e) => { const t = e.target as Element; if (t && textual(t)) initial.set(t, t.value) }, true)

/** change la valeur d'un champ contrôlé par React (déclenche onChange) */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** lignes de la grille (celles qui ont au moins une case) et cases de chaque ligne */
export function gridOf(root: HTMLElement): HTMLElement[][] {
  return [...root.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll<HTMLElement>(CELL)].filter((el) => el.closest('tr') === tr)).filter((r) => r.length)
}

/** position (ligne, colonne) d'une case : data-r/data-c si présents, sinon place dans le DOM */
function posOf(root: HTMLElement, el: HTMLElement): { r: number; c: number; virt: boolean } | null {
  if (el.dataset.r !== undefined && el.dataset.c !== undefined) {
    const tr = el.closest('tr'); const cols = tr ? [...tr.querySelectorAll<HTMLElement>('[data-c]')].map((q) => q.dataset.c) : []
    return { r: +el.dataset.r, c: cols.indexOf(el.dataset.c), virt: true }
  }
  const g = gridOf(root)
  for (let r = 0; r < g.length; r++) { const c = g[r].indexOf(el); if (c >= 0) return { r, c, virt: false } }
  return null
}

/** case (r, c) ; en grille virtualisée, colonne c = c-ième case data-c de la ligne */
function cellAt(root: HTMLElement, r: number, c: number, virt: boolean, cHint?: string): HTMLElement | null {
  if (virt) {
    const row = [...root.querySelectorAll<HTMLElement>(`[data-r="${r}"]`)]
    return (cHint !== undefined ? row.find((q) => q.dataset.c === cHint) : null) ?? row[Math.max(0, Math.min(row.length - 1, c))] ?? null
  }
  const g = gridOf(root)
  const row = g[r]
  return row ? row[Math.max(0, Math.min(row.length - 1, c))] ?? null : null
}

const after = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn))
/** vise une case qui n'existe qu'après le rendu suivant (ligne ajoutée, insérée…) : réessaie quelques images */
const viser = (get: () => HTMLElement | null, n = 12) => { const t = () => { const el = get(); if (el && el.isConnected) { focusCell(el); return } if (n-- > 0) requestAnimationFrame(t) }; requestAnimationFrame(t) }
const focusCell = (el: HTMLElement | null) => { if (!el) return false; el.focus(); if (textual(el)) el.select?.(); el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); return true }

/** nombre de lignes (grille virtualisée : plus grand data-r affiché ne suffit pas, on lit data-rows sur le conteneur) */
const rowCount = (root: HTMLElement, virt: boolean) => (virt ? Number(root.dataset.rows ?? 0) : gridOf(root).length)

export function gridKeyDown(e: React.KeyboardEvent<HTMLElement>, o: GridOpts = {}) {
  const root = e.currentTarget as HTMLElement
  const el = e.target as HTMLElement
  if (!el.matches?.(CELL) || e.nativeEvent.isComposing) return
  // liste déroulante ouverte : elle garde ses touches
  if (el.getAttribute('role') === 'combobox' && el.getAttribute('aria-expanded') === 'true') return
  const p = posOf(root, el)
  if (!p) return
  const mod = e.ctrlKey || e.metaKey
  const n = rowCount(root, p.virt)
  const cName = el.dataset.c
  const go = (r: number, c: number, cHint?: string) => {
    if (r < 0) return false
    if (focusCell(cellAt(root, r, c, p.virt, cHint))) return true
    if (p.virt && r < n && o.rowH) { // ligne pas encore affichée : défiler puis viser
      const sc = root.scrollHeight > root.clientHeight ? root : root.querySelector<HTMLElement>('[data-scroll]') ?? root
      sc.scrollTop += (r > p.r ? 1 : -1) * o.rowH * 2
      viser(() => cellAt(root, r, c, p.virt, cHint))
      return true
    }
    return false
  }
  const ajouterPuis = (r: number, c: number, cHint?: string) => { if (!o.addRow) return false; o.addRow(); viser(() => cellAt(root, r, c, p.virt, cHint)); return true }
  const key = e.key

  // --- raccourcis de ligne
  if (mod && key === 'Enter' && o.insertRow) { e.preventDefault(); (el as HTMLElement).blur(); o.insertRow(p.r); after(() => viser(() => cellAt(root, p.r + 1, p.c, p.virt, cName))); return }
  if (mod && (key === 'Delete' || (e.shiftKey && key === 'Backspace')) && o.deleteRow) {
    e.preventDefault(); (el as HTMLElement).blur(); o.deleteRow(p.r); after(() => viser(() => cellAt(root, Math.min(p.r, Math.max(0, rowCount(root, p.virt) - 1)), p.c, p.virt, cName))); return
  }
  if (mod && (key === 'd' || key === 'D') && !e.shiftKey && !e.altKey) {
    const up = p.r > 0 ? cellAt(root, p.r - 1, p.c, p.virt, cName) : null
    if (up && textual(up) && textual(el)) { e.preventDefault(); setNativeValue(el, up.value); after(() => { el.blur(); el.focus() }) } // sortie/retour : enregistre la valeur recopiée
    return
  }
  if (mod || e.altKey) return

  switch (key) {
    case 'Enter': {
      if (el instanceof HTMLTextAreaElement && !e.shiftKey) return // retour à la ligne dans une zone de texte
      if (el.getAttribute('role') === 'combobox') return // Entrée ouvre la liste
      e.preventDefault()
      if (document.activeElement === el) el.blur() // valide la case (les champs enregistrent à la sortie)
      const r = p.r + (e.shiftKey ? -1 : 1)
      if (!go(r, p.c, cName) && !e.shiftKey && r >= n) { if (!ajouterPuis(r, p.c, cName)) focusCell(el) }
      return
    }
    case 'ArrowDown': case 'ArrowUp': {
      if (el.getAttribute('role') === 'combobox' || el instanceof HTMLSelectElement) return // ouvre / parcourt la liste
      if (el instanceof HTMLTextAreaElement) { const v = el.value, s = el.selectionStart ?? 0; if (key === 'ArrowUp' ? v.slice(0, s).includes('\n') : v.slice(s).includes('\n')) return }
      if (go(p.r + (key === 'ArrowDown' ? 1 : -1), p.c, cName)) e.preventDefault()
      return
    }
    case 'ArrowLeft': case 'ArrowRight': {
      if (textual(el)) {
        const s = el.selectionStart, f = el.selectionEnd
        if (s === null || f === null) return
        const tout = s === 0 && f === el.value.length // case tout juste atteinte (contenu sélectionné) : les flèches changent de case
        if (!tout && s !== f) return // une partie du texte est sélectionnée : comportement normal
        if (!tout && (key === 'ArrowLeft' ? s > 0 : s < el.value.length)) return
      }
      const c = p.c + (key === 'ArrowRight' ? 1 : -1)
      if (c >= 0 && c < cellsIn(root, p, el)) { e.preventDefault(); go(p.r, c) }
      return
    }
    case 'Tab': {
      const nc = cellsIn(root, p, el)
      let r = p.r, c = p.c + (e.shiftKey ? -1 : 1)
      if (c >= nc) { r++; c = 0 } else if (c < 0) { r--; c = Number.MAX_SAFE_INTEGER }
      if (r < 0) return // sortie normale de la grille
      if (r >= n) { if (!e.shiftKey && o.addRow) { e.preventDefault(); ajouterPuis(r, 0) } return }
      e.preventDefault(); go(r, c)
      return
    }
    case 'Escape': {
      if (document.activeElement === el && textual(el) && initial.has(el) && el.value !== initial.get(el)) { e.preventDefault(); setNativeValue(el, initial.get(el)!); el.select() }
      return
    }
  }
}

/** nombre de cases de la ligne de el */
function cellsIn(root: HTMLElement, p: { r: number; virt: boolean }, el: HTMLElement) {
  if (p.virt) return el.closest('tr')?.querySelectorAll('[data-c]').length ?? 1
  return gridOf(root)[p.r]?.length ?? 1
}

/** rappel des touches, à afficher sous une grille */
export const GRID_HINT = 'Entrée : case du dessous (Maj : dessus) · Tab : case suivante · ← → au bout du texte · Échap : annuler · Ctrl+Entrée : insérer une ligne · Ctrl+Suppr : supprimer la ligne · Ctrl+D : recopier la valeur du dessus'
