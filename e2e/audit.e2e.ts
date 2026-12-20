import { expect, test, type Page } from '@playwright/test'
import { chargerDemo, aller } from './outils'

/**
 * Recette d'affichage : chaque page de l'appli, sur la démonstration, en thème clair et sombre.
 * Échoue sur : erreur JavaScript ou de console, requête en échec, « NaN / undefined / [object Object] » affiché,
 * page plus large que la fenêtre. Signale aussi (sans échouer) les textes coupés et les étiquettes SVG qui sortent
 * de leur graphique. AUDIT_DIR=dossier : enregistre une capture pleine page et le rapport détaillé de chaque page.
 */
const PAGES = ['apercu', 'referentiel', 'sondages', 'plan', 'bruts', 'mesures', 'agress', 'eau', 'sondes', 'coupe', 'profils', 'iso', 'synthese', 'terrass', 'guide', 'print']
const DIR = process.env.AUDIT_DIR

interface Constat { debordePage: number; mots: string[]; coupes: string[]; horsCadre: string[]; svgHors: string[]; images: string[] }

/** Contrôles faits dans la page (DOM affiché) */
const inspecter = (page: Page) => page.evaluate((): Constat => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0 }
  const txt = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)
  const chemin = (e: Element) => { const p: string[] = []; let x: Element | null = e; for (let i = 0; x && i < 3; i++, x = x.parentElement) p.unshift(x.tagName.toLowerCase() + (x.getAttribute('aria-label') ? `[${x.getAttribute('aria-label')}]` : '')); return p.join('>') }
  const out: Constat = { debordePage: document.documentElement.scrollWidth - innerWidth, mots: [], coupes: [], horsCadre: [], svgHors: [], images: [] }
  // valeurs mal formatées dans le texte visible
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent || '', el = n.parentElement
    if (!el || !vis(el) || el.closest('script,style,textarea,[contenteditable]')) continue
    const m = t.match(/\bNaN\b|\bundefined\b|\[object Object\]|\bnull\b(?! ?%)|Infinity/)
    if (m) out.mots.push(`« ${m[0]} » dans ${chemin(el)} : ${t.trim().slice(0, 80)}`)
  }
  for (const i of document.querySelectorAll('input')) if (/NaN|undefined/.test(i.value)) out.mots.push(`champ ${chemin(i)} = ${i.value}`)
  // textes coupés sans points de suspension, éléments sortant de la fenêtre hors zone défilante
  for (const e of document.querySelectorAll('main *, header *, aside *')) {
    if (!(e instanceof HTMLElement) || !vis(e) || e.closest('svg') || e.clientWidth <= 1 || e.closest('.sr-only')) continue
    const s = getComputedStyle(e)
    const direct = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim())
    if (direct && /hidden|clip/.test(s.overflowX + s.overflow) && s.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2) out.coupes.push(`${chemin(e)} : « ${txt(e)} » (${e.scrollWidth} > ${e.clientWidth} px)`)
    if (direct && s.whiteSpace === 'nowrap' && e.scrollHeight > e.clientHeight + 4 && /hidden|clip/.test(s.overflowY + s.overflow)) out.coupes.push(`${chemin(e)} (hauteur) : « ${txt(e)} »`)
    const r = e.getBoundingClientRect()
    if (r.right > innerWidth + 1 && direct) {
      let a: HTMLElement | null = e.parentElement, defile = false
      while (a) { const t = getComputedStyle(a); if (/auto|scroll|hidden|clip/.test(t.overflowX)) { defile = true; break } a = a.parentElement }
      if (!defile) out.horsCadre.push(`${chemin(e)} : « ${txt(e)} » (bord droit ${Math.round(r.right)} > ${innerWidth})`)
    }
  }
  // étiquettes SVG qui sortent de leur graphique
  for (const svg of document.querySelectorAll('svg')) {
    if (!vis(svg) || svg.getBoundingClientRect().width < 120) continue
    const R = svg.getBoundingClientRect(), sv = getComputedStyle(svg)
    if (sv.overflow === 'visible') continue
    for (const t of svg.querySelectorAll('text')) {
      if (!t.textContent?.trim() || !vis(t)) continue
      const r = t.getBoundingClientRect()
      const hors = Math.max(R.left - r.left, r.right - R.right, R.top - r.top, r.bottom - R.bottom)
      if (hors > 3) out.svgHors.push(`${svg.getAttribute('aria-label') || chemin(svg)} : « ${t.textContent.trim().slice(0, 40)} » dépasse de ${Math.round(hors)} px`)
    }
  }
  for (const i of document.querySelectorAll('img')) if (vis(i) && i.complete && i.naturalWidth === 0) out.images.push(i.src.slice(0, 100))
  const uniq = (a: string[]) => [...new Set(a)].slice(0, 25)
  return { ...out, mots: uniq(out.mots), coupes: uniq(out.coupes), horsCadre: uniq(out.horsCadre), svgHors: uniq(out.svgHors), images: uniq(out.images) }
})

for (const theme of ['clair', 'sombre'] as const) {
  test(`recette d’affichage (${theme})`, async ({ page }, info) => {
    test.setTimeout(240_000)
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push('JS : ' + e.message))
    page.on('console', (m) => { if (m.type() === 'error') erreurs.push('console : ' + m.text().slice(0, 200)) })
    page.on('response', (r) => { if (r.status() >= 400) erreurs.push(`HTTP ${r.status()} : ${r.url().slice(0, 120)}`) })
    await page.emulateMedia({ colorScheme: theme === 'sombre' ? 'dark' : 'light' })
    await chargerDemo(page)
    if (theme === 'sombre') await page.evaluate(() => document.documentElement.classList.add('dark'))
    const rapport: Record<string, Constat & { erreurs: string[] }> = {}
    for (const p of PAGES) {
      const avant = erreurs.length
      await aller(page, p)
      await page.waitForTimeout(1800)
      const c = await inspecter(page)
      rapport[p] = { ...c, erreurs: erreurs.slice(avant) }
      if (DIR) await page.screenshot({ path: `${DIR}/${theme}-${p}.png`, fullPage: true })
    }
    const resume = Object.entries(rapport).map(([p, c]) => `${p} : ${c.erreurs.length} erreur(s), ${c.mots.length} valeur(s) mal formée(s), débord ${c.debordePage} px, ${c.coupes.length} texte(s) coupé(s), ${c.horsCadre.length} hors cadre, ${c.svgHors.length} étiquette(s) SVG hors graphique`).join('\n')
    await info.attach('rapport', { body: JSON.stringify(rapport, null, 2), contentType: 'application/json' })
    if (DIR) { const fs = await import('fs'); fs.writeFileSync(`${DIR}/rapport-${theme}.json`, JSON.stringify(rapport, null, 2)) }
    console.log(resume)
    for (const [p, c] of Object.entries(rapport)) {
      expect.soft(c.erreurs, `${p} : erreurs`).toEqual([])
      expect.soft(c.mots, `${p} : valeurs mal formées`).toEqual([])
      expect.soft(c.debordePage, `${p} : page plus large que la fenêtre`).toBeLessThanOrEqual(1)
    }
  })
}
