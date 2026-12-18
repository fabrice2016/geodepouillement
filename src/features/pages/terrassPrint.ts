/**
 * Impression (ou PDF via le navigateur) de la page Terrassements : coupe, puis tableaux marqués data-tprint.
 * On copie le rendu à l'écran dans une zone #print-area (classe pp-root, voir index.css) : les champs de saisie
 * sont remplacés par leur valeur, les boutons retirés, la coupe est remise à la largeur de la page.
 */
export function imprimerTerrass(projet: string) {
  document.getElementById('print-area')?.remove()
  const root = document.createElement('div')
  root.id = 'print-area'
  root.className = 'pp-root terr-print'
  const h = document.createElement('div')
  h.className = 'terr-print-head'
  h.innerHTML = `<b>Terrassements</b><span>${esc(projet)} · ${new Date().toLocaleDateString('fr-FR')}</span>`
  root.appendChild(h)

  const coupe = document.querySelector<SVGSVGElement>('svg[aria-label="Coupe des terrassements"]')
  if (coupe) {
    const sec = bloc('Coupe des terrassements')
    const c = coupe.cloneNode(true) as SVGSVGElement
    c.removeAttribute('width'); c.removeAttribute('height'); c.setAttribute('preserveAspectRatio', 'xMidYMin meet')
    c.style.width = '100%'; c.style.height = 'auto'; c.style.maxHeight = '170mm'
    const ent = coupe.closest('[data-tcoupe]')?.querySelector<HTMLElement>('[data-tentete]')
    if (ent) { const e = nettoie(ent); e.querySelectorAll('label, h2').forEach((x) => x.remove()); e.classList.remove('border-b'); sec.appendChild(e) }
    sec.appendChild(c)
    const leg = coupe.closest('[data-tcoupe]')?.querySelector('[data-tlegende]')
    if (leg) sec.appendChild(nettoie(leg as HTMLElement))
    root.appendChild(sec)
  }
  document.querySelectorAll<HTMLElement>('[data-tprint]').forEach((el) => {
    const sec = bloc(el.dataset.tprint ?? '')
    sec.appendChild(nettoie(el))
    root.appendChild(sec)
  })
  document.body.appendChild(root)
  const fin = () => { root.remove(); window.removeEventListener('afterprint', fin) }
  window.addEventListener('afterprint', fin)
  setTimeout(() => window.print(), 150)
}

function bloc(titre: string) {
  const s = document.createElement('section')
  s.className = 'terr-print-sec'
  if (titre) { const t = document.createElement('h2'); t.textContent = titre; s.appendChild(t) }
  return s
}

/** Copie d'un élément : champs remplacés par leur valeur affichée, boutons, cases et éléments de commande retirés */
function nettoie(el: HTMLElement): HTMLElement {
  const c = el.cloneNode(true) as HTMLElement
  const src = el.querySelectorAll('input, select, textarea, button, [role="combobox"], [role="checkbox"]')
  const dst = c.querySelectorAll('input, select, textarea, button, [role="combobox"], [role="checkbox"]')
  src.forEach((o, i) => {
    const d = dst[i]
    if (!d) return
    let v = ''
    if (o instanceof HTMLInputElement && o.type !== 'checkbox') v = o.value || o.placeholder
    else if (o instanceof HTMLSelectElement || o instanceof HTMLTextAreaElement) v = o.value
    else if (o.getAttribute('role') === 'combobox') v = o.textContent ?? ''
    else if (o.getAttribute('role') === 'checkbox') v = o.getAttribute('data-state') === 'checked' ? '☑' : '☐'
    if (v) { const s = document.createElement('span'); s.textContent = v; d.replaceWith(s) } else d.remove()
  })
  c.querySelectorAll('[data-noprint]').forEach((x) => x.remove())
  return c
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] as string)
