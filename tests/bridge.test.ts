import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ADAPTER = 35771
const LOCAL = 35772
let adapter: Server
let bridge: ChildProcess

const dial = (origin: string) => new (WebSocket as unknown as new (u: string, o: object) => WebSocket)(`ws://127.0.0.1:${LOCAL}`, { headers: { origin } })

beforeAll(async () => {
  adapter = createServer((s) => s.on('data', (d) => s.write(`${d.toString().trim()}\r41 0C 0C 80 \r\r>`))).listen(ADAPTER, '127.0.0.1')
  bridge = spawn(process.execPath, ['public/bridge.mjs', '127.0.0.1', String(ADAPTER), String(LOCAL)])
  await new Promise((r) => bridge.stdout!.once('data', r))
})
afterAll(() => {
  bridge.kill()
  adapter.close()
})

describe('wifi bridge', () => {
  it('refuses pages from other sites', async () => {
    // Given
    const ws = dial('https://rau.example')
    // When
    const result = await new Promise((r) => { ws.onopen = () => r('open'); ws.onerror = () => r('refused') })
    // Then
    expect(result).toBe('refused')
  })

  it('carries a request to the adapter and the answer back', async () => {
    // Given
    const ws = dial('https://obd.ionelul.com')
    ws.binaryType = 'arraybuffer'
    let text = ''
    // When
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => ws.send('010C\r')
      ws.onerror = () => reject(new Error('refused'))
      ws.onmessage = (e) => { text += typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data as ArrayBuffer); if (text.includes('>')) resolve() }
    })
    ws.close()
    // Then
    expect(text).toBe('010C\r41 0C 0C 80 \r\r>')
  })
})
