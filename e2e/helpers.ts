import { expect, type Page } from '@playwright/test'

export async function demo(page: Page, car: 'duster' | 'golf' | 'astra' | 'kona' = 'duster') {
  await page.goto('/')
  await page.getByTestId(`demo-${car}`).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 })
}
/** Moves inside the app, so the connection stays open. */
export async function open(page: Page, name: string) {
  const more = page.getByRole('button', { name: 'Mai mult', exact: true })
  const link = page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name, exact: true })
  if ((await more.isVisible()) && !(await link.isVisible())) await more.click()
  await link.click()
}
export const level = async (page: Page, name: 'Service' | 'Expert') => {
  await open(page, 'Setări')
  await page.getByRole('radio', { name: new RegExp(`^${name}`) }).check({ force: true }).catch(() => {})
  if (name === 'Expert') await page.getByRole('button', { name: 'Pornește nivelul Expert' }).click()
  await expect(page.locator('.strip .level')).toHaveText(name)
}
export async function hold(page: Page, name: string, ms: number) {
  const b = page.getByRole('button', { name })
  await expect(b).toBeEnabled({ timeout: 10_000 })
  await b.hover()
  await page.mouse.down()
  await page.waitForTimeout(ms)
  await page.mouse.up()
}
