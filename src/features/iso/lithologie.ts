/** Lithologie d'une couche déduite de son nom (pour choisir la matière du rendu réaliste) */
export type Kind = 'sable' | 'fin' | 'grave' | 'remblai' | 'roche'
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const KINDS: [Kind, RegExp][] = [
  ['remblai', /remblai|deblai|decombr|made ground|fill/], ['grave', /grave|gravi|galet|caillou|ballast|silex/], ['sable', /sabl/],
  ['roche', /roche|calcaire|craie|gres|granit|schiste|basalt|socle|substratum|marno|dolomi|gypse|meuliere/], ['fin', /argil|marne|limon|vase|tourbe|terre|loess|colluvion|alluvion/],
]
export const kindOf = (name: string): Kind => { const n = norm(name); let best: Kind = 'fin', at = 1e9; KINDS.forEach(([k, re]) => { const m = re.exec(n); if (m && m.index < at) { at = m.index; best = k } }); return best }
