import { hasEquip } from '@/core/equip'
import type { Sondage } from '@/core/types'
import { useUI } from '@/store/ui'

/** Icônes de sondages reprises de GéoCampagne 5D (PNG de moins de 4 Ko, donc intégrés au build en data-URI : export SVG et hors connexion OK) */
const FILES = import.meta.glob('@/assets/sondage-icons/*.png', { eager: true, import: 'default' }) as Record<string, string>
const URL_OF = (n: string) => n.startsWith('cust-') ? useUI.getState().symCustom?.find((c) => 'cust-' + c.id === n)?.src ?? '' : Object.entries(FILES).find(([p]) => p.endsWith(`/${n}.png`))?.[1] ?? ''

/** Type de sondage → icône (table ICO0 de GéoCampagne 5D) */
const ICO0: Record<string, string> = {
  SP: 'quart-vert', SC: 'rond-jaune', SD: 'rond-bleu', TA: 'rond-rouge', PEL: 'triangle-orange', PDE: 'quart-bleu', PM: 'noeud-rouge',
  PZ: 'piezo', FM: 'noeud-vert', PL: 'quart-rouge', CPT: 'noeud-bleu', PAN: 'quart-bleu', RF: 'noeud-rouge', RFM: 'noeud-vert',
}
// conventions de nommage : RT = tarière ; EM, PM = fouille à la pelle mécanique ; FP, TR = fouille ou tranchée ; RF / RFm = fouille de reconnaissance de fondations existantes (mécanique / manuelle)
const ALIAS: Record<string, string> = { RT: 'TA', EM: 'PEL', PM: 'PEL', FP: 'PEL', TR: 'PEL', TAR: 'TA', PD: 'PDE', PZO: 'PZ' }
/** Préfixe alphabétique du nom, en majuscules (« SP01 » → « SP », « rt 3 » → « RT ») ; '' si le nom ne commence pas par une lettre */
export const prefixeNom = (name: string) => (/^\s*([A-Za-zÀ-ÿ]+)/.exec(name)?.[1] ?? '').toUpperCase()
/** Libellé d'un préfixe de nom de sondage (« EM » → « Pelle mécanique / tranchée ») ; null si inconnu */
export const prefixeLabel = (k: string): string | null => TYPE_LABEL[ALIAS[k] ?? k] ?? null
export const TYPE_LABEL: Record<string, string> = {
  SP: 'Sondage pressiométrique', SC: 'Sondage carotté', SD: 'Sondage destructif', TA: 'Tarière', PEL: 'Pelle mécanique / tranchée', PDE: 'Pénétromètre dynamique',
  PM: 'Pressiomètre', PZ: 'Piézomètre', FM: 'Fouille manuelle', PL: 'Essai de plaque', CPT: 'Pénétromètre statique', PAN: 'Panneau', RF: 'Fouille de reconnaissance de fondations', RFM: 'Fouille manuelle de reconnaissance de fondations',
}

/** Préfixe alphabétique du nom (« SP01 » → « SP »), ramené à un type connu ; un sondage équipé est un piézomètre */
export const typeOf = (sd: Sondage): string | null => {
  if (hasEquip(sd.equip)) return 'PZ'
  const m = /^\s*([A-Za-zÀ-ÿ]+)/.exec(sd.name)
  const k = m ? m[1].toUpperCase() : ''
  const t = ALIAS[k] ?? k
  return ICO0[t] ? t : null
}
/** Types proposés au choix, dans l'ordre d'affichage */
export const SYM_TYPES = Object.keys(ICO0)
/** Icônes disponibles (noms de fichier sans extension) et leur libellé */
const BUILTIN = Object.keys(FILES).map((p) => /([^/]+)\.png$/.exec(p)![1]).sort()
export const iconNames = (): string[] => [...BUILTIN, ...(useUI.getState().symCustom ?? []).map((c) => 'cust-' + c.id)]
export const iconLabel = (n: string) => n.startsWith('cust-') ? useUI.getState().symCustom?.find((c) => 'cust-' + c.id === n)?.name ?? 'Tampon' : n === 'piezo' ? 'Piézomètre' : n.replace(/^noeud/, 'nœud').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const symHref = (n: string) => URL_OF(n)
/** Icône d'un type : celle choisie par l'utilisateur (réglage commun à tous les essais du type), sinon celle d'origine */
export const iconNameOf = (t: string): string => useUI.getState().symMap?.[t] || ICO0[t]
export const defaultIcon = (t: string): string => ICO0[t]
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? (t.startsWith('ico:') ? iconLabel(t.slice(4)) : 'Symbole personnalisé')
export const iconOf = (sd: Sondage): { type: string; href: string; wide: boolean } | null => {
  if (sd.sym === 'none') return null
  if (sd.sym?.startsWith('ico:')) { const n = sd.sym.slice(4), href = URL_OF(n); return href ? { type: sd.sym, href, wide: n.startsWith('noeud') } : null }
  const t = sd.sym && ICO0[sd.sym] ? sd.sym : typeOf(sd); if (!t) return null
  const n = iconNameOf(t), href = URL_OF(n)
  return href ? { type: t, href, wide: n.startsWith('noeud') } : null
}
