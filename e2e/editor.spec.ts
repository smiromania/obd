import { expect, test } from './ro'
import { demo, open } from './helpers'

test('dragging and resizing move a gauge, undo brings it back', async ({ page }) => {
  // Given
  await demo(page)
  const board = page.locator('.board')
  const wide = (await board.boundingBox())!.width
  await page.getByRole('button', { name: 'Editează' }).first().click()
  const w = page.getByTestId('widget').last()
  await expect.poll(async () => (await board.boundingBox())!.width).toBeLessThan(wide)
  await expect.poll(() => w.evaluate((e: HTMLElement) => {
    const [mine, all] = [e.getBoundingClientRect(), e.closest('.board')!.getBoundingClientRect()]
    return mine.right <= all.right && Math.abs(e.offsetLeft - parseFloat(e.style.left)) < 1
  })).toBe(true)
  await w.hover()
  const before = (await w.boundingBox())!
  // When
  await page.mouse.move(before.x + 30, before.y + 20)
  await page.mouse.down()
  await page.mouse.move(before.x - 400, before.y + 20, { steps: 8 })
  await page.mouse.up()
  // Then
  await expect.poll(async () => (await w.boundingBox())!.x).toBeLessThan(before.x - 200)
  await page.getByRole('button', { name: 'Anulează' }).click()
  await expect.poll(async () => Math.round((await w.boundingBox())!.x)).toBe(Math.round(before.x))
  await w.focus()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('widget')).toHaveCount(8)
})

test('skin and own colours apply to the board', async ({ page }) => {
  // Given
  await demo(page)
  await page.getByRole('button', { name: 'Editează' }).first().click()
  // When
  await page.getByRole('button', { name: 'Epocă 1962' }).click()
  await page.getByLabel('Fundal').fill('#334455')
  // Then
  await expect(page.locator('.board')).toHaveCSS('background-color', 'rgb(51, 68, 85)')
  await expect(page.locator('.board')).toHaveAttribute('data-skin', 'retro')
})

test('a drive is recorded, charted and exported', async ({ page }) => {
  // Given
  await demo(page)
  // When
  await page.getByRole('button', { name: 'Înregistrează' }).click()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Oprește înregistrarea' }).click()
  await open(page, 'Înregistrări')
  await page.locator('.history button').first().click()
  // Then
  await expect(page.locator('.tchart')).toHaveCount(4)
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descarcă CSV' }).click()])
  expect(file.suggestedFilename()).toMatch(/\.csv$/)
})

test('an electric car fills battery and tire gauges from its profile', async ({ page }) => {
  // Given
  await demo(page, 'kona')
  // When
  await page.getByRole('button', { name: 'Șabloane' }).click()
  await page.getByTestId('tpl-electric').click()
  // Then
  await expect(page.getByRole('img', { name: /^Încărcare baterie tracțiune: 71\.0 %/ })).toBeVisible({ timeout: 20_000 })
})
