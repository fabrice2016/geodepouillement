import { test, expect } from '@playwright/test'
import { chargerDemo, aller } from './outils'

/** L'en-tête de page n'a plus de ligne à lui : ses boutons sont dans la barre du haut, qui reste sur une ligne */
for (const w of [1440, 1240]) test(`Profils (${w} px) : boutons de page dans la barre du haut, sur une ligne`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 900 })
  await chargerDemo(page)
  await aller(page, 'profils')
  const barre = page.locator('header').first()
  await expect(barre.getByRole('button', { name: /Profil sur le plan/ })).toBeVisible()
  await expect(barre.getByRole('button', { name: /SVG/ })).toBeVisible()
  expect((await barre.boundingBox())!.height).toBeLessThan(64)
  // le titre reste disponible pour les lecteurs d'écran
  await expect(page.getByRole('heading', { name: 'Profils en profondeur', level: 1 })).toBeAttached()
})
