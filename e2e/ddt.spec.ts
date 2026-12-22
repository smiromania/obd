import { expect, test } from '@playwright/test'
import { demo, hold, level, open } from './helpers'

test('a ddt4all file shows named values and changes one with a backup', async ({ page }) => {
  // Given
  await demo(page)
  await page.getByLabel('Starea mașinii simulate').selectOption('off')
  await level(page, 'Expert')
  await open(page, 'Module')
  await page.getByLabel('Deschide fișier').setInputFiles('tests/fixtures/ecu.json')
  await page.getByRole('button', { name: 'Citește parametrii afișați' }).click()
  await expect(page.getByText('Fișierul corespunde versiunii din mașină.')).toBeVisible()
  const row = page.getByRole('row', { name: /Mod închidere/ })
  await expect(row).toContainText('automat')
  await expect(page.getByRole('row', { name: /Întârziere lumini 30.0 s/ })).toBeVisible()
  // When
  await row.getByRole('button', { name: 'Schimbă' }).click()
  await page.getByLabel('Valoare nouă').selectOption('la 10 km/h')
  await expect(page.getByRole('dialog')).toContainText('A5012C devine C5012C')
  await hold(page, 'Ține apăsat ca să scrii', 2900)
  // Then
  await expect(row).toContainText('la 10 km/h', { timeout: 15_000 })
  await expect(page.getByRole('row', { name: /2E0A20C5012C A5012C OK/ })).toBeVisible()
})

test('a file for another version can be read but not written', async ({ page }) => {
  // Given
  await demo(page)
  await level(page, 'Expert')
  await open(page, 'Module')
  // When
  await page.getByLabel('Deschide fișier').setInputFiles('tests/fixtures/ecu.xml')
  await page.getByRole('button', { name: 'Citește parametrii afișați' }).click()
  // Then
  await expect(page.getByText('scrierea e blocată')).toBeVisible()
  await expect(page.getByRole('row', { name: /Lumini de zi pornite/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Schimbă' })).toHaveCount(0)
})

test('a parameter becomes a live dashboard sensor, and a wrong file is refused', async ({ page }) => {
  // Given
  await demo(page)
  await open(page, 'Module')
  await page.getByLabel('Deschide fișier').setInputFiles('package.json')
  await expect(page.getByText('nu conține parametri de calculator')).toBeVisible()
  await page.getByLabel('Deschide fișier').setInputFiles('tests/fixtures/ecu.json')
  await page.getByRole('button', { name: 'Citește parametrii afișați' }).click()
  // When
  await page.getByRole('row', { name: /Întârziere lumini/ }).getByRole('button', { name: 'Pune la senzori' }).click()
  await open(page, 'Senzori')
  await page.getByPlaceholder('Caută senzor').fill('Întârziere')
  // Then
  await expect(page.getByRole('row', { name: /Întârziere lumini.*30/ })).toBeVisible()
})
