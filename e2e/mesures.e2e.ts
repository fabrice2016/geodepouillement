import { expect, test } from '@playwright/test'
import { aller, chargerDemo, modifier, projet, sondageDirect, ui } from './outils'

test.beforeEach(async ({ page }) => {
  await chargerDemo(page)
  await ui(page, { mesuresTest: 'pressio' })
})

test('les mesures issues d’essais bruts sont en lecture seule et renvoient vers Essais bruts', async ({ page }) => {
  await modifier(page, `d => { d.activeId = d.sondages.find(s => s.name === 'SP01').id }`)
  await aller(page, 'mesures')
  await expect(page.getByText(/Mesures calculées depuis \d+ essais? bruts? : lecture seule ici/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'EM' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ligne', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Modifier dans Essais bruts' }).click()
  await expect(page).toHaveURL(/#\/bruts/)
})

test('des mesures saisies à la main se convertissent en essais bruts, valeurs inchangées', async ({ page }) => {
  await sondageDirect(page)
  await aller(page, 'mesures')
  await expect(page.getByText(/Mesures saisies directement, sans essai brut/)).toBeVisible()
  await page.getByRole('button', { name: 'Convertir en essais bruts' }).click()
  await expect(page.getByText(/Mesures calculées depuis 2 essais bruts/)).toBeVisible()
  expect(await projet(page, `p => p.depouillement.essais.filter(e => e.sd === 'STEST').map(e => [e.key, e.z, e.statut])`)).toEqual([['pressio', 1, 'retenu'], ['pressio', 2, 'retenu']])
  expect(await projet(page, `p => p.sondages.find(s => s.id === 'STEST').data.pressio.map(r => [r.z, r.EM])`)).toEqual([[1, 10], [2, 12]])
  await page.keyboard.press('Control+z')
  await expect(page.getByText(/Mesures saisies directement, sans essai brut/)).toBeVisible()
})

test('l’import n’écrit pas sous des essais bruts : le pressiomètre passe par Essais bruts, le reste par Mesures', async ({ page }) => {
  await sondageDirect(page)
  await aller(page, 'mesures')
  await page.getByRole('button', { name: 'Convertir en essais bruts' }).click()
  await ui(page, { mesuresTest: 'w' })
  await page.getByRole('button', { name: 'Importer' }).first().click()
  await page.getByRole('dialog').getByRole('textbox').fill('Sondage;z;EM;Pl;Pf;w\nZZTEST;3;14;1,4;0,9;22')
  await expect(page.getByText(/Pressiomètre \(1\), Teneur en eau/)).toBeVisible()
  await page.getByRole('button', { name: /^Importer \(2\)$/ }).click()
  await expect(page.getByText(/Pressiomètre : 1 essai\(s\) créé\(s\) dans Essais bruts/)).toBeVisible()
  expect(await projet(page, `p => p.depouillement.essais.filter(e => e.sd === 'STEST').length`)).toBe(3)
  expect(await projet(page, `p => p.sondages.find(s => s.id === 'STEST').data.w`)).toEqual([{ z: 3, w: 22 }])
})

test('saisie au clavier : Entrée valide et descend, Échap annule', async ({ page }) => {
  await sondageDirect(page)
  await aller(page, 'mesures')
  const em = page.getByRole('textbox', { name: 'EM' })
  await em.first().click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('11,5')
  await page.keyboard.press('Enter')
  await expect(em.nth(1)).toBeFocused()
  await expect.poll(() => projet(page, `p => p.sondages.find(s => s.id === 'STEST').data.pressio[0].EM`)).toBe(11.5)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('99')
  await page.keyboard.press('Escape')
  await expect(em.nth(1)).toHaveValue(/^12$/)
  expect(await projet(page, `p => p.sondages.find(s => s.id === 'STEST').data.pressio[1].EM`)).toBe(12)
})
