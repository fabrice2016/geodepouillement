import { expect, test } from '@playwright/test'
import { aller, chargerDemo, cliquerPoint, parametre, projet } from './outils'

const essai = `p => { const sd = p.sondages.find(s => s.name === 'SP01'); const e = p.depouillement.essais.find(e => e.sd === sd.id && e.key === 'pressio' && e.z === 3); return { statut: e.statut, motif: e.motif ?? null } }`

test('écarter un essai depuis les profils, avec un motif repris dans la synthèse et le CSV, puis annuler', async ({ page }) => {
  await chargerDemo(page)
  await aller(page, 'profils')
  await parametre(page, /^Pressiomètre · EM/)

  await cliquerPoint(page, /^SP01 · z=3,00 m/)
  await page.getByRole('menuitemradio', { name: 'Écarter' }).click()
  await expect(page.getByText('Motif de l’écart')).toBeVisible()
  await page.getByRole('menuitem', { name: 'Sonde éclatée' }).click()

  await expect.poll(() => projet(page, essai)).toEqual({ statut: 'ecarte', motif: 'Sonde éclatée' })
  await expect(page.getByRole('button', { name: 'SP01 · 3,00 m · Sonde éclatée' })).toBeVisible()
  const note = page.locator('p[title^="Reprise"]').first()
  await expect(note).toContainText('SP01 à 3,00 m : essai écarté (Sonde éclatée)')

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV', exact: true }).last().click()])
  const csv = await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8')
  expect(csv).toContain('SP01 à 3,00 m : essai écarté (Sonde éclatée)')

  await page.keyboard.press('Control+z')
  await expect.poll(() => projet(page, essai)).toEqual({ statut: 'retenu', motif: null })
})

test('motif libre, puis « Retenir » efface le motif', async ({ page }) => {
  await chargerDemo(page)
  await aller(page, 'profils')
  await parametre(page, /^Pressiomètre · EM/)
  await cliquerPoint(page, /^SP01 · z=3,00 m/)
  await page.getByRole('menuitemradio', { name: 'À revoir' }).click()
  await page.getByPlaceholder('Autre motif…').fill('Contrôler la calibration')
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect.poll(() => projet(page, essai)).toEqual({ statut: 'revoir', motif: 'Contrôler la calibration' })

  await page.getByRole('button', { name: 'SP01 · 3,00 m · Contrôler la calibration' }).click()
  await page.getByRole('menuitemradio', { name: 'Retenir' }).click()
  await expect.poll(() => projet(page, essai)).toEqual({ statut: 'retenu', motif: null })
})
