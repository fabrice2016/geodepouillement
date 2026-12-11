import * as React from 'react'

/**
 * Ajuste le SVG enfant à la place disponible (largeur et hauteur du conteneur), en gardant ses proportions.
 * L'agrandissement est plafonné pour garder un texte lisible ; `fit=false` affiche la taille réelle (défilement).
 */
export function FitSvg({ children, fit = true, max = 1.8, className }: { children: React.ReactNode; fit?: boolean; max?: number; className?: string }) {
  const box = React.useRef<HTMLDivElement>(null)
  const apply = React.useCallback(() => {
    const el = box.current, sv = el?.querySelector(':scope > svg') as SVGSVGElement | null
    if (!el || !sv) return
    const vb = sv.viewBox.baseVal
    if (!vb || !vb.width || !vb.height) return
    if (!fit) { sv.style.width = ''; sv.style.height = ''; sv.style.margin = ''; return }
    const cs = getComputedStyle(el)
    // clientWidth/Height sont arrondis au pixel : avec des marges fractionnaires (zoom du navigateur, taille de base ≠ 16 px),
    // le SVG pouvait dépasser d'une fraction de pixel, faire apparaître les barres de défilement, rapetisser, les faire
    // disparaître… et vibrer sans fin. Un pixel de marge rompt la boucle.
    const aw = Math.floor(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) - 1
    const ah = Math.floor(el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) - 1
    if (aw <= 0 || ah <= 0) return
    // ajusté à la hauteur ; si la largeur imposerait un texte trop petit, on garde la hauteur et on fait défiler horizontalement
    let s = Math.min(aw / vb.width, ah / vb.height, max)
    if (s < 0.8 && ah / vb.height > s) s = Math.min(ah / vb.height, 1, max)
    s = Math.max(0.2, s)
    sv.style.margin = 'auto'; sv.style.flexShrink = '0'
    sv.style.width = `${Math.floor(vb.width * s)}px`; sv.style.height = `${Math.floor(vb.height * s)}px`
  }, [fit, max])
  React.useLayoutEffect(apply)
  React.useEffect(() => {
    const el = box.current; if (!el) return
    const ro = new ResizeObserver(apply); ro.observe(el)
    return () => ro.disconnect()
  }, [apply])
  return <div ref={box} className={className}>{children}</div>
}
