import { expect, type Page } from '@playwright/test'

/** Ouvre l'appli sur un profil neuf et charge le projet de démonstration (20 sondages) */
export async function chargerDemo(page: Page) {
  await page.goto('./#/apercu')
  await page.getByRole('button', { name: 'Charger l’exemple' }).click()
  await expect(page.getByText(/Démonstration chargée/)).toBeVisible()
}

/**
 * Exécute `src` (texte d'une fonction) dans la page avec un module de l'appli. Le module est importé par l'adresse exacte
 * que l'appli a chargée : une autre adresse (sans ?v=…) créerait un second exemplaire du store, vide.
 */
const avecModule = <T>(page: Page, module: string, src: string, arg?: unknown) =>
  page.evaluate(async ([re, f, a]) => {
    const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp(re as string).test(n))
    if (!u) throw new Error('module non chargé : ' + re)
    const m = await import(/* @vite-ignore */ u.replace(location.origin, ''))
    return new Function('m', 'a', `return (${f})(m, a)`)(m, a)
  }, [module, src, arg] as const) as Promise<T>

/** Lit une valeur du projet : `f` reçoit le projet */
export const projet = <T>(page: Page, f: string) => avecModule<T>(page, 'src/store/project\\.ts', `(m) => (${f})(m.useProject.getState().project)`)

/** Modifie le projet (modification annulable) pour préparer un cas de test : `f` reçoit le brouillon */
export const modifier = (page: Page, f: string) => avecModule(page, 'src/store/project\\.ts', `(m) => m.useProject.getState().edit((d) => (${f})(d))`)

/** Change une préférence d'affichage (ex. type d'essai affiché dans Mesures) */
export const ui = (page: Page, o: Record<string, unknown>) => avecModule(page, 'src/store/ui\\.ts', `(m, a) => m.useUI.getState().set(a)`, o)

export const aller = (page: Page, p: string) => page.evaluate((h) => { location.hash = '#/' + h }, p)

/** Ajoute un sondage « ZZTEST » avec des mesures pressiométriques saisies à la main (sans essai brut) et le rend actif */
export const sondageDirect = (page: Page) => modifier(page, `d => { d.sondages.push({ id: 'STEST', name: 'ZZTEST', strata: [], data: { pressio: [{ z: 1, EM: 10, Pl: 1, Pf: 0.7 }, { z: 2, EM: 12, Pl: 1.2, Pf: 0.8 }] } }); d.activeId = 'STEST' }`)

/**
 * Clique un point d'un profil par son infobulle (« SP01 · z=3,00 m… ») : les points de sondages voisins peuvent se chevaucher,
 * on envoie donc le clic à ce point précis, à sa position à l'écran.
 */
export async function cliquerPoint(page: Page, titre: RegExp) {
  const c = page.locator('circle').filter({ has: page.locator('title', { hasText: titre }) }).first()
  await c.scrollIntoViewIfNeeded()
  const b = (await c.boundingBox())!
  await c.dispatchEvent('click', { clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true })
}

/** Choisit le paramètre affiché dans la page Profils */
export async function parametre(page: Page, nom: RegExp) {
  await page.getByText('Paramètre', { exact: true }).locator('..').getByRole('combobox').click()
  await page.getByRole('option', { name: nom }).click()
}
