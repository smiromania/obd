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
  expect(await (await request.get('/diagnoza')).text()).toContain('noindex')
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://obd.ionelul.com/sitemap.xml')
})

test('the English address opens the app in English', async ({ page }) => {
  // Given / When
  await page.goto('/en')
  // Then
  await expect(page.getByRole('heading', { level: 1, name: 'Connect your car' })).toBeVisible()
})
