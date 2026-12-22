import { expect, test } from '@playwright/test'

test('every sitemap page is indexable, unique and linked to its translation', async ({ request }) => {
  // Given
  const xml = await (await request.get('/sitemap.xml')).text()
  const paths = [...xml.matchAll(/<loc>https:\/\/obd\.ionelul\.com(.*?)<\/loc>/g)].map((m) => m[1] || '/')
  const titles = new Set<string>()
  const alternates = new Map<string, string[]>()
  // When
  for (const p of paths) {
    const res = await request.get(p, { maxRedirects: 0 })
    const html = await res.text()
    // Then
    expect(res.status(), p).toBe(200)
    expect(html, p).not.toContain('noindex')
    expect(html, p).toContain(`<link rel="canonical" href="https://obd.ionelul.com${p}"`)
    expect(html.match(/<h1/g), p).toHaveLength(1)
    const title = html.match(/<title>(.*?)<\/title>/)![1]
    expect(titles.has(title), title).toBe(false)
    titles.add(title)
    alternates.set(p, [...html.matchAll(/hreflang="(?:ro|en)" href="https:\/\/obd\.ionelul\.com(.*?)"/g)].map((m) => m[1]))
  }
  for (const [p, list] of alternates) for (const a of list) expect(alternates.get(a), `${p} and ${a}`).toContain(p)
  expect(paths.length).toBeGreaterThan(100)
})

test('unknown addresses answer 404 and app screens stay out of the index', async ({ request }) => {
  // Given / When / Then
  expect((await request.get('/nu-exista')).status()).toBe(404)
  expect(await (await request.get('/diagnosis')).text()).toContain('noindex')
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://obd.ionelul.com/sitemap.xml')
})

test('the app opens in English, in Romanian at /ro, and /en moves to the root', async ({ page }) => {
  // Given / When
  await page.goto('/en')
  // Then
  await expect(page).toHaveURL(/:\d+\/$|\.com\/$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Connect your car' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.goto('/ro')
  await expect(page.getByRole('heading', { level: 1, name: 'Conectează mașina' })).toBeVisible()
})

test('old Romanian and /en addresses lead to the new ones', async ({ request, page }) => {
  // Given
  const moved = { '/bord': '/dashboard', '/diagnoza': '/diagnosis', '/senzori': '/sensors', '/module': '/modules', '/inregistrari': '/recordings', '/consola': '/console', '/setari': '/settings', '/en/codes': '/codes', '/en/codes/p0420': '/codes/p0420', '/en/guide/safety': '/guide/safety', '/coduri': '/ro/coduri', '/ghid/siguranta': '/ro/ghid/siguranta' }
  for (const [from, to] of Object.entries(moved)) {
    // When
    const res = await request.get(from, { maxRedirects: 0 })
    // Then
    expect(res.status(), from).toBe(301)
    expect(new URL(res.headers().location, 'http://x').pathname, from).toBe(to)
    expect((await request.get(to, { maxRedirects: 0 })).status(), to).toBe(200)
  }
  await page.goto('/bord#d=x')
  await expect(page).toHaveURL(/\/dashboard#d=x$/)
})

test('dashboards made from templates follow the language, renamed ones keep their name', async ({ page }) => {
  // Given
  await page.addInitScript(() => {
    const board = (id: string, name: string, template: string) => ({ id, name, template, skin: 'petrol', custom: {}, widgets: [] })
    if (!localStorage.getItem('bord')) localStorage.setItem('bord', JSON.stringify({ state: { lang: 'ro', dashboards: [board('a', 'Zi de zi', 'zi-de-zi'), board('b', 'Duba mea', 'sport')], active: 'a' }, version: 1 }))
  })
  // When
  await page.goto('/dashboard')
  // Then
  const names = page.getByRole('combobox').first().locator('option')
  await expect(names).toHaveText(['Everyday', 'Duba mea'])
  await page.getByRole('button', { name: 'Română' }).click()
  await expect(names).toHaveText(['Zi de zi', 'Duba mea'])
})

test('fuel cost is in euro in English and in lei in Romanian, until the driver sets a price', async ({ page }) => {
  // Given
  await page.goto('/settings')
  const price = page.getByRole('spinbutton', { name: /^(Fuel price|Preț combustibil), (€|lei)\/L$/ })
  // When / Then
  await expect(page.getByLabel('Fuel price, €/L')).toHaveValue('1.6')
  await page.getByRole('button', { name: 'Română' }).click()
  await expect(page.getByLabel('Preț combustibil, lei/L')).toHaveValue('7.5')
  await price.fill('8.2')
  await price.blur()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByLabel('Fuel price, lei/L')).toHaveValue('8.2')
  await page.getByLabel('Currency').selectOption('EUR')
  await expect(page.getByLabel('Fuel price, €/L')).toHaveValue('8.2')
})

test('a price saved in lei before currencies existed stays in lei', async ({ page }) => {
  // Given
  await page.addInitScript(() => localStorage.setItem('bord', JSON.stringify({ state: { lang: 'en', vehicle: { fuel: 'diesel', displacement: 1461, redline: 4800, fuelPrice: 7.9 } }, version: 2 })))
  // When
  await page.goto('/settings')
  // Then
  await expect(page.getByLabel('Fuel price, lei/L')).toHaveValue('7.9')
})
