import { expect, test } from '@playwright/test'
import { hw, plug, type Rig } from './hardware'

const speed = /^Vehicle speed: 50 km\/h/
const READ_ONLY = /^(AT|STI|0[1-3679A]|3E|22|1902|1800|21)/
const CLONE = { id: 'ELM327 v1.5', unsupported: /^(AL|FC|CEA|TP|AT)/, chunk: 20 }

const BLE: [string, Rig][] = [
  ['FFF0, two characteristics', { protocol: 6, service: 0xfff0, quirks: { chunk: 20 } }],
  ['FFE0, one shared characteristic, no write reply', { protocol: 6, service: 0xffe0, shared: true, noResponse: true, quirks: CLONE }],
  ['18F0 on a 29 bit car', { protocol: 7, service: 0x18f0, quirks: { chunk: 20 } }],
  ['Nordic UART on KWP2000', { protocol: 5, service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e', noResponse: true, quirks: { chunk: 20 } }],
  ['Microchip on ISO 9141-2', { protocol: 3, service: '49535343-fe7d-4ae5-8fa9-9fafd205e455', quirks: { chunk: 20 } }],
  ['Vgate iCar on J1850', { protocol: 1, service: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', shared: true, quirks: { chunk: 20 } }],
]
for (const [name, rig] of BLE) {
  test(`Bluetooth LE adapter: ${name}`, async ({ page }) => {
    // Given
    await plug(page, rig)
    await page.goto('/')
    // When
    await page.getByRole('button', { name: /Bluetooth LE/ }).click()
    // Then
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 })
    await expect(page.getByRole('img', { name: speed }).first()).toBeVisible()
    await page.getByRole('link', { name: 'Diagnosis' }).click()
    await page.getByRole('button', { name: /check|read/i }).first().click()
    await expect(page.getByText('P0420').first()).toBeVisible({ timeout: 30_000 })
    const { sent, biggest } = await hw(page, (h) => ({ sent: h.sent, biggest: h.biggest }))
    expect(biggest).toBeLessThanOrEqual(20)
    expect(sent.filter((c) => !READ_ONLY.test(c))).toEqual([])
  })
}

test('Bluetooth Classic asks only for serial-port devices', async ({ page }) => {
  // Given
  await plug(page, { protocol: 6, quirks: CLONE })
  await page.goto('/')
  // When
  await page.getByRole('button', { name: /Bluetooth Classic/ }).click()
  // Then
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 })
  expect(JSON.stringify(await hw(page, (h) => h.filters))).toContain('00001101-0000-1000-8000-00805f9b34fb')
})

test('USB cable opens at the chosen speed', async ({ page }) => {
  // Given
  await plug(page, { protocol: 8, usb: true })
  await page.goto('/')
  // When
  await page.getByLabel('Port speed').selectOption('115200')
  await page.getByRole('button', { name: /USB cable/ }).click()
  // Then
  await expect(page.getByRole('img', { name: speed }).first()).toBeVisible({ timeout: 30_000 })
  expect(await hw(page, (h) => h.bauds)).toEqual([115200])
})

for (const way of ['Bluetooth LE', 'USB cable']) {
  test(`${way}: a lost link comes back by itself, also after failed attempts`, async ({ page }) => {
    // Given
    await plug(page, { protocol: 6, usb: true, quirks: { chunk: 20 } })
    await page.goto('/')
    await page.getByRole('button', { name: new RegExp(way) }).click()
    await expect(page.getByRole('img', { name: speed }).first()).toBeVisible({ timeout: 30_000 })
    // When
    await hw(page, (h) => { h.away = true; h.pull() })
    await expect(page.locator('.strip')).not.toHaveAttribute('data-status', 'ready')
    await page.waitForTimeout(4500)
    await hw(page, (h) => { h.away = false })
    // Then
    await expect(page.locator('.strip')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 })
    await expect(page.getByRole('img', { name: speed }).first()).toBeVisible()
    expect(await hw(page, (h) => h.opens)).toBe(2)
  })
}

test('disconnecting while the link is lost stops the retries', async ({ page }) => {
  // Given
  await plug(page, { protocol: 6 })
  await page.goto('/')
  await page.getByRole('button', { name: /USB cable/ }).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 })
  await page.getByRole('link', { name: 'Connect' }).click()
  // When
  await hw(page, (h) => { h.away = true; h.pull() })
  await page.getByRole('button', { name: 'Cancel' }).click()
  await hw(page, (h) => { h.away = false })
  await page.waitForTimeout(4000)
  // Then
  await expect(page.getByRole('heading', { name: 'Connect your car' })).toBeVisible()
  expect(await hw(page, (h) => h.opens)).toBe(1)
})

const FAIL: [string, Rig, RegExp, string][] = [
  ['port in use', { protocol: 6, busy: true }, /USB cable/, 'port is busy'],
  ['link drops while connecting', { protocol: 6, quirks: { dropAfter: 6 } }, /USB cable/, 'link closed while connecting'],
  ['ignition off', { protocol: 6, quirks: { ignition: 'off' } }, /Bluetooth LE/, 'car does not answer'],
  ['headphones instead of an adapter', { protocol: 6, service: 0x180f }, /Bluetooth LE/, 'does not look like an OBD adapter'],
]
for (const [name, rig, button, message] of FAIL) {
  test(`explains the failure: ${name}`, async ({ page }) => {
    // Given
    await plug(page, rig)
    await page.goto('/')
    // When
    await page.getByRole('button', { name: button }).click()
    // Then
    await expect(page.getByRole('alert')).toContainText(message, { timeout: 30_000 })
    await page.waitForTimeout(2500)
    expect(await hw(page, (h) => h.opens)).toBeLessThanOrEqual(1)
  })
}

test('closing the device list is not an error', async ({ page }) => {
  // Given
  await plug(page, { protocol: 6, cancel: true })
  await page.goto('/')
  // When
  await page.getByRole('button', { name: /Bluetooth LE/ }).click()
  await page.getByRole('button', { name: /USB cable/ }).click()
  // Then
  await expect(page.getByRole('button', { name: /USB cable/ })).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
