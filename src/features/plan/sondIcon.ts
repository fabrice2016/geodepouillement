import { hasEquip } from '@/core/equip'
import type { Sondage } from '@/core/types'

/** Icônes de sondages reprises de GéoCampagne 5D (PNG de moins de 4 Ko, donc intégrés au build en data-URI : export SVG et hors connexion OK) */
const FILES = import.meta.glob('@/assets/sondage-icons/*.png', { eager: true, import: 'default' }) as Record<string, string>
const URL_OF = (n: string) => Object.entries(FILES).find(([p]) => p.endsWith(`/${n}.png`))?.[1] ?? ''

/** Type de sondage → icône (table ICO0 de GéoCampagne 5D) */
const ICO0: Record<string, string> = {
  SP: 'quart-vert', SC: 'rond-jaune', SD: 'rond-bleu', TA: 'rond-rouge', PDE: 'quart-bleu', PM: 'noeud-rouge',
  PZ: 'piezo', FM: 'noeud-vert', PL: 'quart-rouge', CPT: 'noeud-bleu', PAN: 'quart-bleu', RF: 'noeud-rouge',
}
const ALIAS: Record<string, string> = { RT: 'TA', PD: 'PDE', PZO: 'PZ' }
export const TYPE_LABEL: Record<string, string> = {
  SP: 'Sondage pressiométrique', SC: 'Sondage carotté', SD: 'Sondage destructif', TA: 'Tarière / sondage à la pelle', PDE: 'Pénétromètre dynamique',
  PM: 'Pressiomètre', PZ: 'Piézomètre', FM: 'Fouille manuelle', PL: 'Essai de plaque', CPT: 'Pénétromètre statique', PAN: 'Panneau', RF: 'Refus',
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
export const symHref = (t: string) => URL_OF(ICO0[t])
export const iconOf = (sd: Sondage): { type: string; href: string; wide: boolean } | null => {
  if (sd.sym === 'none') return null
  const t = sd.sym && ICO0[sd.sym] ? sd.sym : typeOf(sd); if (!t) return null
  const n = ICO0[t], href = URL_OF(n)
  return href ? { type: t, href, wide: n.startsWith('noeud') } : null
}
