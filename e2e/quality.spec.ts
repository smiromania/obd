import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { demo, open } from './helpers'

for (const scheme of ['light', 'dark'] as const) {
  test(`pages have no accessibility violations or sideways scroll, ${scheme}`, async ({ page }) => {
    test.setTimeout(120_000)
    // Given
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await demo(page)
    for (const name of ['Bord', 'Conectare', 'Diagnoză', 'Senzori', 'Module', 'Înregistrări', 'Consolă', 'Setări']) {
      // When
      await open(page, name)
      await expect(page.locator('main .page, main .page-board, main .connect').first()).toBeVisible()
      await page.waitForTimeout(400)
      const r = await new AxeBuilder({ page }).analyze()
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      // Then
      expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes[0].target} ${v.nodes[0].failureSummary}`)).toEqual([])
      expect(wide, name).toBeLessThanOrEqual(0)
    }
  })
}

test('the app opens without a network', async ({ page, context }) => {
  // Given
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  // When
  await context.setOffline(true)
  await page.goto('/bord')
  // Then
  await expect(page.getByTestId('widget').first()).toBeVisible()
})
