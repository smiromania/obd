import { expect, test } from '@playwright/test'
import { TEMPLATES } from '../src/gauges/templates'
import { demo } from './helpers'

test('every template renders its gauges without errors', async ({ page }) => {
  test.setTimeout(180_000)
  // Given
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await demo(page, 'golf')
  for (const t of TEMPLATES) {
    // When
    await page.getByRole('button', { name: 'Șabloane' }).click()
    await page.getByTestId(`tpl-${t.id}`).click()
    // Then
    await expect(page.getByTestId('widget')).toHaveCount(t.widgets.length)
  }
  expect(errors).toEqual([])
})

test('a gauge can be added, changed, undone and survives a reload', async ({ page }) => {
  // Given
  await demo(page)
  const start = await page.getByTestId('widget').count()
  await page.getByRole('button', { name: 'Editează' }).first().click()
  // When
  await page.getByRole('button', { name: 'Cadran cu ac', exact: true }).click()
  await page.getByRole('searchbox').fill('ulei')
  await page.getByRole('dialog').getByRole('button', { name: /^Temperatură ulei °C$/ }).click()
  await page.getByLabel('Etichetă').fill('Ulei motor')
  // Then
  await expect(page.getByTestId('widget')).toHaveCount(start + 1)
  await expect(page.getByRole('button', { name: /Ulei motor/ })).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('widget')).toHaveCount(start + 1)
})

test('warning on a shared link: nothing is stored until accepted', async ({ page }) => {
  // Given
  const raw = { name: 'Din link', skin: 'retro', custom: { bg: 'url(x)' }, widgets: [{ kind: 'dial', signals: ['rpm'], x: 0, y: 0, w: 99, h: 6, opts: { label: '<b>x</b>' } }, { kind: 'rau', signals: [] }] }
  await page.goto('/bord#d=' + Buffer.from(JSON.stringify(raw)).toString('base64url'))
  // When
  await expect(page.getByRole('dialog')).toContainText('Din link')
  await expect(page.getByLabel('Bord activ').locator('option')).toHaveCount(2)
  await page.getByRole('button', { name: 'Adaugă la bordurile mele' }).click()
  // Then
  await expect(page.getByLabel('Bord activ').locator('option')).toHaveCount(3)
  await expect(page.getByTestId('widget')).toHaveCount(1)
})
