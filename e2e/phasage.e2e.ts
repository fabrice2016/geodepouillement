import { test, expect } from '@playwright/test'
import { chargerDemo, projet, modifier, aller } from './outils'

for (const w of [1440, 1240]) test(`Terrassements (${w} px) : la pilule de phasage tient sur une ligne et propose « Volumes déblayés »`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 900 })
  await page.addInitScript(() => { localStorage.setItem('gd.terrass.phasage', '1'); localStorage.setItem('gd.terrass.ph8', '2') })
  await chargerDemo(page)
  // la démo n'a pas de plateforme : on en ajoute une, au niveau moyen des têtes de sondage
  const z = await projet<number>(page, 'p => { const t = p.sondages.map((s) => s.zTN ?? s.z ?? s.cote).filter((v) => typeof v === "number"); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0 }')
  await modifier(page, `d => { d.terrass ??= { plats: [], forc: {} }; d.terrass.plats.push({ id: 'pfT', nom: 'RDC', grp: d.sondages[0].grp ?? '', zFini: ${z}, ep: 0.5 }) }`)
  await aller(page, 'terrass')
  await expect(page.getByRole('tab', { name: 'Coupe' })).toBeVisible()
  // fait défiler jusqu'à ce que la barre de phasage de la coupe sorte de l'écran
  await page.getByRole('heading', { name: 'Plateformes projetées' }).hover()
  await page.mouse.wheel(0, 900)
  await page.waitForTimeout(500)
  const pil = page.getByRole('region', { name: 'Phasage des travaux' })
  await expect(pil).toBeVisible()
  await expect(pil.getByText('Volumes déblayés')).toBeVisible()
  await expect(pil.getByText('Sondages entiers')).toBeVisible()
  const b = (await pil.boundingBox())!
  expect(b.height).toBeLessThan(48)
  // rien de caché : la pilule ne défile pas horizontalement à cette largeur
  expect(await pil.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await expect(page.getByText(/Démonstration chargée/)).toBeHidden({ timeout: 10000 })
  await pil.screenshot({ path: `test-results/pilule-phasage-${w}.png` })
})

test('Terrassements : la pilule ne se décale pas d’une phase à l’autre', async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 900 })
  await page.addInitScript(() => { localStorage.setItem('gd.terrass.phasage', '1'); localStorage.setItem('gd.terrass.ph8', '1') })
  await chargerDemo(page)
  const z = await projet<number>(page, 'p => { const t = p.sondages.map((s) => s.zTN ?? s.z ?? s.cote).filter((v) => typeof v === "number"); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0 }')
  await modifier(page, `d => { d.terrass ??= { plats: [], forc: {} }; d.terrass.plats.push({ id: 'pfT', nom: 'RDC', grp: d.sondages[0].grp ?? '', zFini: ${z}, ep: 0.5 }) }`)
  await aller(page, 'terrass')
  await page.getByRole('button', { name: 'Plateformes projetées' }).hover()
  await page.mouse.wheel(0, 900)
  const pil = page.getByRole('region', { name: 'Phasage des travaux' })
  await expect(pil).toBeVisible()
  const suiv = pil.getByRole('button', { name: 'Phase suivante' })
  const pos = async () => { const a = (await pil.getByRole('button', { name: 'Phase précédente' }).boundingBox())!, b = (await suiv.boundingBox())!; return [Math.round(a.x), Math.round(b.x)] }
  const ref = await pos()
  for (let i = 0; i < 7 && await suiv.isEnabled(); i++) {
    await suiv.click()
    expect(await pos()).toEqual(ref)
  }
})
