import { expect, test } from '@playwright/test'
import { demo, hold, level, open } from './helpers'

test('check explains codes, freeze frame and readiness', async ({ page }) => {
  // Given
  await demo(page)
  await open(page, 'Diagnoză')
  // When
  await page.getByRole('button', { name: 'Verifică mașina' }).click()
  // Then
  await expect(page.getByRole('heading', { name: '3 erori găsite' })).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: /P0401/ }).click()
  await expect(page.locator('.code-info')).toContainText('Cauze')
  await expect(page.getByRole('heading', { name: /Când a apărut/ })).toBeVisible()
  await expect(page.getByText('Martorul de motor e aprins')).toBeVisible()
})

test('clearing is refused in read-only and while driving, then works when parked', async ({ page }) => {
  // Given
  await demo(page)
  await open(page, 'Diagnoză')
  await page.getByRole('button', { name: 'Verifică mașina' }).click()
  await page.getByRole('button', { name: 'Șterge erorile' }).click()
  const clear = page.getByRole('button', { name: 'Ține apăsat ca să ștergi' })
  // When / Then
  await expect(page.getByText('nivelul de siguranță e pe doar citire', { exact: false })).toBeVisible()
  await expect(clear).toBeDisabled()
  await page.getByRole('button', { name: 'Închide' }).click()
  await level(page, 'Service')
  await open(page, 'Diagnoză')
  await page.getByRole('button', { name: 'Șterge erorile' }).click()
  await page.waitForTimeout(800)
  await expect(clear).toBeDisabled()
  await page.getByRole('button', { name: 'Oprește motorul simulat' }).click()
  await hold(page, 'Ține apăsat ca să ștergi', 400)
  await expect(clear).toBeVisible()
  await hold(page, 'Ține apăsat ca să ștergi', 1900)
  await expect(page.getByRole('heading', { name: 'Nicio eroare memorată' })).toBeVisible({ timeout: 60_000 })
})

test('module scan finds codes the engine does not know about', async ({ page }) => {
  test.setTimeout(120_000)
  // Given
  await demo(page)
  await page.getByLabel('Starea mașinii simulate').selectOption('off')
  await open(page, 'Diagnoză')
  // When
  await page.getByRole('button', { name: 'Scanează toate modulele' }).click()
  // Then
  await expect(page.getByRole('row')).toHaveCount(8 + 4, { timeout: 90_000 })
  await expect(page.getByRole('button', { name: /C0035-13/ })).toBeVisible()
})

test('expert write saves the old value, verifies and can restore it', async ({ page }) => {
  test.setTimeout(150_000)
  // Given
  await demo(page)
  await page.getByLabel('Starea mașinii simulate').selectOption('off')
  await open(page, 'Diagnoză')
  await page.getByRole('button', { name: 'Scanează toate modulele' }).click()
  await expect(page.getByRole('button', { name: 'Oprește', exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Oprește', exact: true })).toBeHidden({ timeout: 90_000 })
  await level(page, 'Expert')
  await open(page, 'Module')
  await page.getByRole('button', { name: /^BCM/ }).click()
  await page.getByLabel('De la').fill('0A10')
  await page.getByLabel('Până la').fill('0A11')
  await page.getByRole('button', { name: 'Citește', exact: true }).click()
  // When
  await page.getByRole('row', { name: /0A10/ }).getByRole('button', { name: 'Schimbă' }).click()
  await page.getByLabel('Octeți noi').fill('00')
  await hold(page, 'Ține apăsat ca să scrii', 2900)
  // Then
  await expect(page.getByRole('row', { name: /2E0A1000 01 OK/ })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Pune la loc' }).click()
  await expect(page.getByLabel('Octeți noi')).toHaveValue('01')
})

test('console blocks dangerous commands and answers safe ones', async ({ page }) => {
  // Given
  await demo(page)
  await open(page, 'Consolă')
  const input = page.getByLabel('Comandă', { exact: true })
  // When
  await input.fill('2701')
  // Then
  await expect(page.getByText('Accesul securizat este blocat definitiv.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Trimite' })).toBeDisabled()
  await input.press('Enter')
  await expect(page.locator('.terminal [data-kind]')).toHaveCount(0)
  await input.fill('0902')
  await input.press('Enter')
  await expect(page.locator('.terminal')).toContainText('49 02 01 55 55 31')
})

test('bus monitor lists traffic and live reading resumes after it', async ({ page }) => {
  // Given
  await demo(page)
  await open(page, 'Consolă')
  await page.getByRole('radio', { name: 'Trafic CAN' }).check()
  // When
  await page.getByRole('button', { name: 'Ascultă traficul' }).click()
  await expect(page.getByRole('row', { name: /^186/ })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Oprește ascultarea' }).click()
  await open(page, 'Bord')
  // Then
  await expect(page.getByRole('img', { name: /^Turație: \d+/ }).first()).toBeVisible({ timeout: 10_000 })
})
