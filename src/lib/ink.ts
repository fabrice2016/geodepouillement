import { useUI } from '@/store/ui'

/**
 * Couleurs des graphiques adaptées au thème.
 * Les séries gardent leur teinte (repère métier : p1/p2 orange, fluage bleu, pf vert…),
 * seule la clarté est ajustée pour garantir le contraste sur le fond du thème actif.
 */
type RGB = [number, number, number]
const BG_LIGHT: RGB = [255, 255, 255]
const BG_DARK: RGB = hsl2rgb(224, 0.28, 0.095) // --card en mode sombre

function hex2rgb(h: string): RGB | null {
  let s = h.trim().replace('#', '')
  if (s.length === 3) s = s.split('').map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(s)) return null
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]
}
function rgb2hsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, l]
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function hsl2rgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)]
}
const lum = (c: RGB) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
export const contrast = (a: RGB, b: RGB) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const toHex = (c: RGB) => '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('')

const cache = new Map<string, string>()
/**
 * Encre lisible : même teinte, clarté décalée jusqu'à atteindre `min` de contraste
 * sur le fond du thème (4,5 pour du texte, 3 pour un trait ou un symbole).
 */
export function ink(hex: string, dark: boolean, min = 4.5): string {
  const key = hex + dark + min
  const hit = cache.get(key)
  if (hit) return hit
  const rgb = hex2rgb(hex)
  if (!rgb) return hex
  const bg = dark ? BG_DARK : BG_LIGHT
  let out = hex
  if (contrast(rgb, bg) < min) {
    const [h, s, l] = rgb2hsl(rgb)
    // désature légèrement les couleurs éclaircies sur fond sombre pour éviter l'effet néon
    const ss = dark ? Math.min(s, 0.78) : s
    let lo = dark ? l : 0, hi = dark ? 1 : l
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2, okc = contrast(hsl2rgb(h, ss, mid), bg) >= min
      if (dark) { if (okc) hi = mid; else lo = mid } else { if (okc) lo = mid; else hi = mid }
    }
    out = toHex(hsl2rgb(h, ss, dark ? hi : lo))
  }
  cache.set(key, out)
  return out
}
/** Aplat clair (bandeaux, pastilles) : sur fond sombre, devient une teinte sombre de même famille */
export function tint(hex: string, dark: boolean): string {
  if (!dark) return hex
  const rgb = hex2rgb(hex)
  if (!rgb) return hex
  const [h, s, l] = rgb2hsl(rgb)
  return l > 0.7 ? toHex(hsl2rgb(h, Math.min(s, 0.45), 0.2)) : hex
}

export function isDarkTheme(theme: string) {
  return theme === 'dark' || (theme === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)
}
/** Renvoie les fonctions d'encre liées au thème actif (re-rendu au changement de thème) */
export function useInk() {
  const dark = useUI((s) => isDarkTheme(s.theme))
  return { dark, ink: (c: string, min?: number) => ink(c, dark, min), line: (c: string) => ink(c, dark, 3), tint: (c: string) => tint(c, dark) }
}
