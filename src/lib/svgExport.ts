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

interface Item { pastille: Element | null; couleur: string | null; degrade: string[] | null; lw: number; lh: number; texte: string; detail: string }
/** Couleurs d'un dégradé CSS (linear-gradient(…)) dans l'ordre */
const couleursDegrade = (bg: string) => bg.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/gi) ?? []
let nGrad = 0
/** Rectangle en dégradé horizontal (définition locale au groupe) */
function rectDegrade(g: Element, x: number, y: number, w: number, h: number, cs: string[]) {
  const id = `exp-grad-${++nGrad}`, lg = document.createElementNS(NS, 'linearGradient'); lg.setAttribute('id', id)
  cs.forEach((c, i) => { const st = document.createElementNS(NS, 'stop'); st.setAttribute('offset', String(cs.length > 1 ? i / (cs.length - 1) : 0)); st.setAttribute('stop-color', c); lg.appendChild(st) })
  const d = document.createElementNS(NS, 'defs'); d.appendChild(lg); g.appendChild(d)
  const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', String(x)); r.setAttribute('y', String(y)); r.setAttribute('width', String(w)); r.setAttribute('height', String(h)); r.setAttribute('rx', '2'); r.setAttribute('fill', `url(#${id})`); r.setAttribute('stroke', '#cbd5e1'); g.appendChild(r)
}
/** Éléments d'une légende HTML : chaque `span.inline-flex` (pastille <svg> ou carré de couleur, libellé, précision en gris) */
function items(el: Element): Item[] {
  return [...el.querySelectorAll(':scope > span.inline-flex')].map((s) => {
    const svg = s.querySelector(':scope > svg'), carre = s.querySelector(':scope > span[style]') as HTMLElement | null
    let texte = '', detail = ''
    s.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) texte += n.textContent
      else if (n instanceof HTMLElement && n.tagName === 'SPAN' && n !== carre && !n.hasAttribute('data-sansexport')) detail += n.textContent
    })
    const cs = carre ? getComputedStyle(carre) : null, deg = cs && cs.backgroundImage.includes('gradient') ? couleursDegrade(cs.backgroundImage) : null
    return { pastille: svg, couleur: cs ? cs.backgroundColor : null, degrade: deg && deg.length ? deg : null, lw: deg ? Math.round(carre!.offsetWidth) || 28 : 12, lh: deg ? Math.round(carre!.offsetHeight) || 10 : 12, texte: texte.trim(), detail: detail.trim() }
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
    if (el.hasAttribute('data-echelle')) { // échelle de couleurs : titre, barre (dégradé ou classes), valeurs
      const [ti, barre, vals] = [...el.children] as HTMLElement[], BW = 220
      txt(ti?.textContent ?? '', PAD, y, FS, coul, 500); y += 8
      const cs = barre ? (barre.children.length ? [...barre.children].map((c) => getComputedStyle(c).backgroundColor) : couleursDegrade(getComputedStyle(barre).backgroundImage)) : []
      if (barre?.children.length) cs.forEach((c, i) => { const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', String(PAD + (i * BW) / cs.length)); r.setAttribute('y', String(y)); r.setAttribute('width', String(BW / cs.length + 0.5)); r.setAttribute('height', '10'); r.setAttribute('fill', c); g.appendChild(r) })
      else if (cs.length) rectDegrade(g, PAD, y, BW, 10, cs)
      y += 24
      const vs = vals ? [...vals.children].map((v) => v.textContent ?? '') : []
      vs.forEach((v, i) => txt(v, PAD + (vs.length > 1 ? (i * BW) / (vs.length - 1) : 0), y - 2, 11, gris))
      // valeurs centrées sous la barre : la première calée à gauche, la dernière à droite
      const tx = [...g.querySelectorAll('text')].slice(-vs.length); tx.forEach((t, i) => t.setAttribute('text-anchor', i === 0 ? 'start' : i === vs.length - 1 ? 'end' : 'middle'))
      y += LH - 4; continue
    }
    const its = items(el)
    if (!its.length) continue
    x = PAD
    for (const it of its) {
      const pw = it.pastille ? Number(it.pastille.getAttribute('width')) || 18 : it.lw, ph = it.pastille ? Number(it.pastille.getAttribute('height')) || 10 : it.lh
      const tw = mesure(it.texte, FS) + (it.detail ? 5 + mesure(it.detail, FS) : 0), larg = pw + 6 + tw
      if (x > PAD && x + larg > w - PAD) { x = PAD; y += LH }
      if (it.pastille) {
        const p = it.pastille.cloneNode(true) as SVGSVGElement
        p.setAttribute('x', String(x)); p.setAttribute('y', String(y - ph / 2 - 4)); p.setAttribute('overflow', 'visible'); g.appendChild(p)
      } else if (it.degrade) rectDegrade(g, x, y - 4 - it.lh / 2, it.lw, it.lh, it.degrade)
      else {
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
