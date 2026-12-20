import { expect, test } from '@playwright/test'
import { chargerDemo, projet } from './outils'

test('la démonstration se charge et l’aperçu résume le projet', async ({ page }) => {
  await chargerDemo(page)
  expect(await projet<number>(page, 'p => p.sondages.length')).toBe(20)
  await expect(page.getByText('Avancement du dépouillement')).toBeVisible()
  await expect(page.getByText('Complétude des données')).toBeVisible()
})
