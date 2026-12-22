import { expect, test } from './ro'
import { demo, open } from './helpers'

test('demo car connects and shows live values', async ({ page }) => {
  // Given / When
  await demo(page)
  // Then
  await expect(page.getByRole('img', { name: /^Viteză: \d+ km\/h/ }).first()).toBeVisible()
  await expect(page.locator('.strip')).toContainText('Dacia Duster')
})

test('adapter page flags a clone and can disconnect', async ({ page }) => {
  // Given
  await demo(page, 'astra')
  // When
  await open(page, 'Conectare')
  // Then
  await expect(page.getByText('ISO 9141-2')).toBeVisible()
  await expect(page.getByText('adaptorul e o copie')).toBeVisible()
  await page.getByRole('button', { name: 'Deconectează' }).click()
  await expect(page.getByRole('heading', { name: 'Conectează mașina' })).toBeVisible()
})

test('serial adapter is driven through Web Serial after the rules are accepted', async ({ page }) => {
  // Given
  await page.addInitScript(() => {
    const written: string[] = []
    Object.assign(window, { written })
    const answers: Record<string, string> = { ATZ: 'ELM327 v1.5', ATI: 'ELM327 v1.5', ATRV: '12.6V', ATDPN: 'A6', '0100': '7E8064100001800 00'.replace(' ', ''), '010C': '7E804410C0C80', '0902': 'NO DATA' }
    const port = {
      readable: null as ReadableStream | null, writable: null as WritableStream | null,
      async open() {
        let push: (s: string) => void
        this.readable = new ReadableStream({ start: (c) => void (push = (s) => c.enqueue(new TextEncoder().encode(s))) })
        this.writable = new WritableStream({ write: (b) => {
          const cmd = new TextDecoder().decode(b).trim()
          written.push(cmd)
          setTimeout(() => push(`${answers[cmd] ?? (cmd.startsWith('AT') ? 'OK' : 'NO DATA')}\r\r>`), 5)
        } })
      },
      async close() {},
    }
    Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, getPorts: async () => [] } })
  })
  await page.goto('/')
  // When
  await page.getByRole('button', { name: /Cablu USB/ }).click()
  await expect(page.getByRole('dialog')).toContainText('doar citire')
  await page.getByRole('button', { name: 'Am înțeles, conectează' }).click()
  // Then
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 })
  const written = await page.evaluate(() => (window as unknown as { written: string[] }).written)
  expect(written[0]).toBe('ATZ')
  expect(written.every((c) => /^(AT|STI|0[1-9A])/.test(c) && c !== '04')).toBe(true)
})

test('an adapter without a car gives a useful message', async ({ page }) => {
  // Given
  await page.addInitScript(() => {
    const port = {
      readable: null as ReadableStream | null, writable: null as WritableStream | null,
      async open() {
        let push: (s: string) => void
        this.readable = new ReadableStream({ start: (c) => void (push = (s) => c.enqueue(new TextEncoder().encode(s))) })
        this.writable = new WritableStream({ write: (b) => {
          const cmd = new TextDecoder().decode(b).trim()
          setTimeout(() => push(`${cmd === 'ATZ' ? 'ELM327 v2.1' : cmd.startsWith('AT') ? 'OK' : 'UNABLE TO CONNECT'}\r\r>`), 5)
        } })
      },
      async close() {},
    }
    Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, getPorts: async () => [] } })
    localStorage.setItem('bord', JSON.stringify({ state: { accepted: true, lang: 'ro' }, version: 2 }))
  })
  await page.goto('/')
  // When
  await page.getByRole('button', { name: /Cablu USB/ }).click()
  // Then
  await expect(page.getByRole('alert')).toContainText('mașina nu răspunde', { timeout: 20_000 })
})

test('an insecure address moves to https', async ({ page }) => {
  // Given
  await page.route('http://obd.test/**', async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace('http://obd.test', new URL(test.info().project.use.baseURL!).origin) }) }))
  const moved = page.waitForRequest('https://obd.test/ro')
  await page.route('https://obd.test/**', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }))
  // When
  await page.goto('http://obd.test/ro').catch(() => {})
  // Then
  await moved
  await expect(page).toHaveURL('https://obd.test/ro')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})
