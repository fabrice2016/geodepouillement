import { expect, test } from '@playwright/test'
import { aller, chargerDemo } from './outils'

test('Iso-valeurs : les réglages d’expert sont repliés, et le bloc ouvert le reste après rechargement', async ({ page }) => {
  await chargerDemo(page)
  await aller(page, 'iso')
  const champ = page.getByRole('button', { name: 'Champ de valeurs' })
  if ((await champ.getAttribute('aria-expanded')) !== 'true') await champ.click()
  await expect(page.getByText('Palette de couleurs')).toBeVisible()
  await expect(page.getByText(/^Portée verticale/)).toBeHidden()
  await page.getByRole('button', { name: 'Réglages avancés' }).first().click()
  await expect(page.getByText(/^Portée verticale/)).toBeVisible()
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/iso.png` })
  await page.waitForTimeout(400) // écriture groupée des préférences
  await page.reload()
  await expect(page.getByText(/^Portée verticale/)).toBeVisible()
})

test('Profils : options d’affichage regroupées, avec compteur et réinitialisation', async ({ page }) => {
  await chargerDemo(page)
  await aller(page, 'profils')
  const bouton = page.getByRole('button', { name: /Options d’affichage/ })
  await expect(page.getByText('Couleur par groupe')).toBeHidden()
  await bouton.click()
  await page.getByText('Couleur par groupe', { exact: true }).click()
  await expect(bouton).toContainText('1')
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/profils.png` })
  await page.getByRole('button', { name: 'Réinitialiser l’affichage' }).click()
  await expect(bouton).not.toContainText('1')
})

test('Coupes imprimables : la mise en forme est repliée, « Tout déplier » l’ouvre', async ({ page }) => {
  await chargerDemo(page)
  await aller(page, 'print')
  await expect(page.getByText('5 · Essais de', { exact: false })).toBeVisible()
  await expect(page.getByText('7 · Apparence')).toBeHidden()
  await page.getByRole('button', { name: 'Tout déplier' }).click()
  await expect(page.getByText('7 · Apparence')).toBeVisible()
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/coupes.png` })
})
