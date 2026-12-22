import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { expect, test } from '@playwright/test'

test('an AI assistant gets codes and a dashboard link that opens in the app', async ({ page, baseURL }) => {
  // Given
  const c = new Client({ name: 'e2e', version: '1' })
  await c.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL)))
  const text = async (name: string, args: Record<string, unknown>) => ((await c.callTool({ name, arguments: args })).content as { text: string }[])[0].text
  // When
  const { tools } = await c.listTools()
  const code = await text('lookup_trouble_code', { codes: ['P0420'] })
  const { url } = JSON.parse(await text('create_dashboard', { name: 'From the assistant', gauges: [{ kind: 'dial', sensors: ['speed'] }] })) as { url: string }
  await c.close()
  await page.goto(url.replace('https://obd.ionelul.com', ''))
  // Then
  expect(tools).toHaveLength(6)
  expect(code).toContain('Catalyst')
  await expect(page.getByRole('dialog')).toContainText('From the assistant')
})

test('the MCP address explains itself in a browser and refuses oversized requests', async ({ page, request }) => {
  // Given / When
  await page.goto('/mcp')
  // Then
  await expect(page).toHaveURL(/\/guide\/mcp$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Use Bord from your AI assistant')
  expect((await request.post('/mcp', { data: 'x'.repeat(70_000), headers: { 'content-type': 'application/json' } })).status()).toBe(413)
  const file = await request.get('/bord-mcp.mjs')
  expect(file.status()).toBe(200)
  expect(await file.text()).toContain('It can never write to it')
})
