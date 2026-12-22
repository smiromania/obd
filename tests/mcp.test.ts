import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { McpServer } from '@modelcontextprotocol/server'
import { build } from 'vite'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { decodeShare } from '../src/gauges/share'
import { addKnowledge } from '../src/mcp/knowledge'
import { engine, MockElm } from './mock/adapter'

const open: { close: () => unknown }[] = []
afterEach(async () => {
  for (const x of open.splice(0)) await x.close()
})
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = await c.callTool({ name, arguments: args })
  const text = (r.content as { text: string }[])[0].text
  return { error: !!r.isError, text, data: r.isError ? null : JSON.parse(text) }
}

describe('reference tools', () => {
  const client = async () => {
    const server = new McpServer({ name: 't', version: '1' })
    addKnowledge(server, async (p) => (fs.existsSync(`public${decodeURIComponent(p)}`) ? JSON.parse(fs.readFileSync(`public${decodeURIComponent(p)}`, 'utf8')) : null))
    const [a, b] = InMemoryTransport.createLinkedPair()
    const c = new Client({ name: 't', version: '1' })
    await server.connect(b)
    await c.connect(a)
    open.push(c)
    return c
  }

  it('explains generic codes and makes no claim about maker codes', async () => {
    // Given
    const c = await client()
    // When
    const { data } = await call(c, 'lookup_trouble_code', { codes: ['p0420', 'P1234', 'junk'] })
    // Then
    expect(data[0]).toMatchObject({ code: 'P0420', title: expect.stringContaining('Catalyst') })
    expect(data[0].causes.length).toBeGreaterThan(0)
    expect(data[1]).toMatchObject({ title: null, note: expect.stringContaining('Maker') })
    expect(data[2].error).toBeTruthy()
  })

  it('finds profiles and lists their sensors, but never leaves the profile list', async () => {
    // Given
    const c = await client()
    // When
    const found = await call(c, 'search_car_profiles', { query: 'dacia duster' })
    const sensors = await call(c, 'list_car_sensors', { profile: found.data.profiles[0].slug })
    const outside = await call(c, 'list_car_sensors', { profile: '../dtc-titles' })
    // Then
    expect(found.data.profiles[0].slug).toBe('Dacia-Duster')
    expect(sensors.data.total).toBeGreaterThan(5)
    expect(outside.error).toBe(true)
  })

  it.each([['0100', 'read', true], ['04', 'clear', false], ['2E0A1000', 'write', false], ['2701', 'forbidden', false], ['3101FF00', 'actuate', false]])('classifies %s as %s', async (command, risk, allowed) => {
    // Given
    const c = await client()
    // When
    const { data } = await call(c, 'check_command_safety', { command })
    // Then
    expect(data).toMatchObject({ risk, allowedWhenParkedWithEngineOff: allowed })
  })

  it('builds a dashboard link the app can open and rejects unknown sensors', async () => {
    // Given
    const c = await client()
    // When
    const ok = await call(c, 'create_dashboard', { name: 'Trip', skin: 'retro', gauges: [{ kind: 'dial', sensors: ['speed'] }, { kind: 'dial', sensors: ['rpm'], max: 5000 }, { kind: 'clock' }] })
    const bad = await call(c, 'create_dashboard', { name: 'Trip', gauges: [{ kind: 'dial', sensors: ['nope'] }] })
    const fewer = await call(c, 'create_dashboard', { name: 'Trip', gauges: [{ kind: 'twin', sensors: ['rpm'] }] })
    // Then
    const board = decodeShare(ok.data.url.split('#d=')[1])!
    expect(board).toMatchObject({ name: 'Trip', skin: 'retro' })
    expect(board.widgets.map((w) => [w.kind, w.signals])).toEqual([['dial', ['speed']], ['dial', ['rpm']], ['clock', []]])
    expect(bad.text).toContain('nope')
    expect(fewer.error).toBe(true)
  })
})

describe('local program', () => {
  const file = 'node_modules/.cache/bord-mcp/bord-mcp.mjs'
  beforeAll(async () => {
    await build({ configFile: 'vite.mcp.config.ts', logLevel: 'error', build: { outDir: 'node_modules/.cache/bord-mcp' } })
  }, 60_000)
  const run = async (...args: string[]) => {
    const c = new Client({ name: 't', version: '1' })
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [file, ...args], stderr: 'pipe' }))
    open.push(c)
    return c
  }

  it('reads the simulated car', async () => {
    // Given
    const c = await run('--demo', 'duster')
    // When
    const info = await call(c, 'get_car_info')
    const live = await call(c, 'read_sensors', { sensors: ['coolant', 'battery', 'nope'] })
    // Then
    expect(info.data).toMatchObject({ simulated: true, brand: 'Dacia', vin: 'UU1HSDCW5J0******' })
    expect(live.data[0].value).toBeGreaterThan(0)
    expect(live.data[1].value).toBeGreaterThan(11)
    expect(live.data[2]).toMatchObject({ value: null })
  }, 60_000)

  const carOverTcp = async () => {
    const cars: MockElm[] = []
    const sockets: net.Socket[] = []
    const server = net.createServer((s) => {
      const elm = new MockElm(6, [engine(6)], { chunk: 5 })
      cars.push(elm)
      sockets.push(s)
      void elm.open()
      elm.onData = (t) => s.write(t, 'latin1')
      s.on('data', (d) => void elm.write(d.toString('latin1')))
      s.on('error', () => {})
      s.on('close', () => void elm.close())
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    open.push({ close: () => { sockets.forEach((s) => s.destroy()); server.close() } })
    return { cars, sockets, port: (server.address() as net.AddressInfo).port }
  }

  it('reads a Wi-Fi adapter, sends only reading requests, and reconnects', async () => {
    // Given
    const { cars, sockets, port } = await carOverTcp()
    const c = await run('--wifi', `127.0.0.1:${port}`)
    // When
    const codes = await call(c, 'read_trouble_codes')
    const speed = await call(c, 'read_sensors', { sensors: ['speed', 'rpm'] })
    sockets[0].destroy()
    await new Promise((r) => setTimeout(r, 200))
    const again = await call(c, 'read_sensors', { sensors: ['speed'] })
    // Then
    expect(codes.data.modules[0].codes.map((x: { code: string }) => x.code)).toEqual(['P0420', 'P0301', 'U0100'])
    expect(speed.data.map((x: { value: number }) => x.value)).toEqual([50, 1726])
    expect(again.data[0].value).toBe(50)
    expect(cars).toHaveLength(2)
    expect(cars.flatMap((e) => e.requests).filter((r) => !/^0[1-3679A]/.test(r))).toEqual([])
  }, 60_000)

  it.skipIf(process.platform === 'win32')('reads an adapter on a serial port', async () => {
    // Given
    const { cars, port } = await carOverTcp()
    const fake = spawn('python3', ['tests/fake-port.py', String(port)])
    open.push({ close: () => fake.kill() })
    const device = String(await new Promise((r) => fake.stdout.once('data', r))).trim()
    const c = await run('--serial', device)
    // When
    const info = await call(c, 'get_car_info')
    const live = await call(c, 'read_sensors', { sensors: ['speed', 'rpm'] })
    // Then
    expect(info.data).toMatchObject({ simulated: false, brand: 'Volkswagen' })
    expect(live.data.map((x: { value: number }) => x.value)).toEqual([50, 1726])
    expect(cars).toHaveLength(1)
  }, 60_000)

  it('offers no tool that writes, and the assistant cannot choose the adapter', async () => {
    // Given
    const c = await run('--demo', 'duster')
    // When
    const { tools } = await c.listTools()
    // Then
    expect(tools).toHaveLength(10)
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true)
    expect(JSON.stringify(tools.map((t) => t.inputSchema.properties))).not.toMatch(/"(host|port|address|wifi|serial)"/)
  })

  it('explains how to start it when no adapter is given', async () => {
    // Given / When
    const p: ChildProcess = spawn(process.execPath, [file])
    let text = ''
    p.stderr!.on('data', (d) => (text += d))
    const code = await new Promise((r) => p.on('close', r))
    // Then
    expect(code).toBe(1)
    expect(text).toContain('--wifi')
  })

  it.skipIf(process.platform === 'win32')('installs from the npm package and starts by its name', async () => {
    // Given
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bord-mcp-'))
    open.push({ close: () => fs.rmSync(dir, { recursive: true, force: true }) })
    execFileSync(process.execPath, ['scripts/build-npm.mjs'])
    const pack = Object.values(JSON.parse(execFileSync('npm', ['pack', './packages/mcp', '--json', '--silent', '--pack-destination', dir], { encoding: 'utf8' })))[0] as { filename: string; files: { path: string }[] }
    execFileSync('npm', ['install', '--prefix', dir, '--no-audit', '--no-fund', '--silent', path.join(dir, pack.filename)])
    // When
    const c = new Client({ name: 't', version: '1' })
    await c.connect(new StdioClientTransport({ command: path.join(dir, 'node_modules/.bin/bord-mcp'), args: ['--demo', 'golf'] }))
    open.push(c)
    const info = await call(c, 'get_car_info')
    // Then
    expect(pack.files.map((f) => f.path).sort()).toEqual(['LICENSE', 'README.md', 'bord-mcp.mjs', 'licenses-mcp.md', 'package.json'])
    expect(c.getServerVersion()?.version).toBe(JSON.parse(fs.readFileSync('packages/mcp/package.json', 'utf8')).version)
    expect(info.data.brand).toBe('Volkswagen')
  }, 60_000)
})
