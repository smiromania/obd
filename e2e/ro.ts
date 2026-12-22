import { test as base } from '@playwright/test'

/** Runs the app in Romanian, as for someone who chose it before. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      try {
        if (!localStorage.getItem('bord')) localStorage.setItem('bord', JSON.stringify({ state: { lang: 'ro' }, version: 2 }))
      } catch { /* opaque pages have no storage */ }
    })
    await use(page)
  },
})
export { expect } from '@playwright/test'
