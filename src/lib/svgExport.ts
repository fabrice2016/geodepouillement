/**
 * Mise en forme des exports SVG/PNG : même typographie qu'à l'écran (police de l'appli embarquée dans le fichier)
 * et légende HTML de la vue recopiée en SVG sous le dessin.
 */

const NS = 'http://www.w3.org/2000/svg'
const FAMILLE = 'Inter Variable'

let polices: Promise<string> | null = null
/** Règles @font-face de la police de l'appli (latin et latin étendu), fichiers en data URL : le SVG exporté et le PNG s'affichent avec la même police partout */
export function policesEmbarquees(): Promise<string> {
  polices ??= (async () => {
    const regles: string[] = []
    for (const sh of [...document.styleSheets]) {
      let rules: CSSRuleList
      try { rules = sh.cssRules } catch { continue }
      for (const r of [...rules]) {
        if (!(r instanceof CSSFontFaceRule)) continue
        const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim()
        const ur = r.style.getPropertyValue('unicode-range')
        if (fam !== FAMILLE || !/^U\+0*(0|100)-/i.test(ur.trim())) continue // latin, latin étendu
        const m = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue('src'))
        if (!m) continue
        try {
          const b = await (await fetch(new URL(m[1], sh.href ?? location.href))).blob()
          const data = await new Promise<string>((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = ko; fr.readAsDataURL(b) })
          regles.push(`@font-face{font-family:"${FAMILLE}";font-style:normal;font-weight:${r.style.getPropertyValue('font-weight') || '100 900'};src:url(${data}) format("woff2");unicode-range:${ur}}`)
        } catch { /* police non embarquée : repli sur la police système */ }
      }
    }
    return regles.join('')
  })()
  return polices
}

/** Applique au clone la police et les réglages typographiques du <svg> affiché */
export async function typographie(src: SVGSVGElement, c: SVGSVGElement) {
  const cs = getComputedStyle(src)
  c.setAttribute('font-family', `"${FAMILLE}", system-ui, sans-serif`)
  const st = document.createElementNS(NS, 'style')
  st.textContent = (await policesEmbarquees()) + `svg{font-feature-settings:${cs.fontFeatureSettings || 'normal'};font-variant-numeric:${cs.fontVariantNumeric || 'normal'}}`
  c.insertBefore(st, c.firstChild)
}

const mesure = (() => { let cx: CanvasRenderingContext2D | null = null; return (t: string, px: number, poids = 400) => { cx ??= document.createElement('canvas').getContext('2d'); if (!cx) return t.length * px * 0.55; cx.font = `${poids} ${px}px "${FAMILLE}", system-ui, sans-serif`; return cx.measureText(t).width } })()

interface Item { pastille: Element | null; couleur: string | null; texte: string; detail: string }
/** Éléments d'une légende HTML : chaque `span.inline-flex` (pastille <svg> ou carré de couleur, libellé, précision en gris) */
function items(el: Element): Item[] {
  return [...el.querySelectorAll(':scope > span.inline-flex')].map((s) => {
    const svg = s.querySelector(':scope > svg'), carre = s.querySelector(':scope > span[style]') as HTMLElement | null
    let texte = '', detail = ''
    s.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) texte += n.textContent
      else if (n instanceof HTMLElement && n.tagName === 'SPAN' && n !== carre && !n.hasAttribute('data-sansexport')) detail += n.textContent
    })
    return { pastille: svg, couleur: carre ? getComputedStyle(carre).backgroundColor : null, texte: texte.trim(), detail: detail.trim() }
  }).filter((i) => i.texte)
}

/**
 * Ajoute sous le dessin du clone un bloc de légende : titre, légendes (pastilles et libellés en 12 px comme à l'écran) et note.
 * Renvoie la nouvelle hauteur.
 */
export function ajouterLegende(c: SVGSVGElement, w: number, h: number, o: { titre?: string; legendes: (Element | null)[]; note?: string }): number {
  const g = document.createElementNS(NS, 'g'), FS = 12, LH = 22, PAD = 16, coul = '#0f172a', gris = '#64748b'
  let y = h + 14, x = PAD
  const txt = (t: string, px: number, py: number, fs: number, fill: string, poids = 400) => {
    const e = document.createElementNS(NS, 'text'); e.setAttribute('x', String(px)); e.setAttribute('y', String(py)); e.setAttribute('font-size', String(fs)); e.setAttribute('fill', fill); if (poids !== 400) e.setAttribute('font-weight', String(poids)); e.textContent = t; g.appendChild(e)
  }
  const sep = document.createElementNS(NS, 'line'); sep.setAttribute('x1', '0'); sep.setAttribute('x2', String(w)); sep.setAttribute('y1', String(h + 0.5)); sep.setAttribute('y2', String(h + 0.5)); sep.setAttribute('stroke', '#e2e8f0'); g.appendChild(sep)
  if (o.titre) { y += 6; txt(o.titre, PAD, y + 4, 14, coul, 600); y += LH }
  for (const el of o.legendes) {
    if (!el) continue
    const its = items(el)
    if (!its.length) continue
    x = PAD
    for (const it of its) {
      const pw = it.pastille ? Number(it.pastille.getAttribute('width')) || 18 : 12, ph = it.pastille ? Number(it.pastille.getAttribute('height')) || 10 : 12
      const tw = mesure(it.texte, FS) + (it.detail ? 5 + mesure(it.detail, FS) : 0), larg = pw + 6 + tw
      if (x > PAD && x + larg > w - PAD) { x = PAD; y += LH }
      if (it.pastille) {
        const p = it.pastille.cloneNode(true) as SVGSVGElement
        p.setAttribute('x', String(x)); p.setAttribute('y', String(y - ph / 2 - 4)); p.setAttribute('overflow', 'visible'); g.appendChild(p)
      } else {
        const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', String(x)); r.setAttribute('y', String(y - 10)); r.setAttribute('width', '12'); r.setAttribute('height', '12'); r.setAttribute('rx', '2'); r.setAttribute('fill', it.couleur ?? '#ccc'); r.setAttribute('stroke', '#cbd5e1'); g.appendChild(r)
      }
      txt(it.texte, x + pw + 6, y, FS, coul)
      if (it.detail) txt(it.detail, x + pw + 6 + mesure(it.texte, FS) + 5, y, FS, gris)
      x += larg + 18
    }
    y += LH
  }
  if (o.note) { // note sur une ou plusieurs lignes
    let ligne = ''
    for (const mot of o.note.split(' ')) {
      const t = ligne ? ligne + ' ' + mot : mot
      if (ligne && mesure(t, 11) > w - 2 * PAD) { txt(ligne, PAD, y, 11, gris); y += 16; ligne = mot } else ligne = t
    }
    if (ligne) { txt(ligne, PAD, y, 11, gris); y += 16 }
  }
  c.appendChild(g)
  return Math.ceil(y + 4)
}
