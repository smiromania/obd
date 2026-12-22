import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LiveStore, Poller } from '../src/core/live'
import { profileSignals, type Profile } from '../src/core/profile'
import { Session, type Target } from '../src/core/session'
import { engine, MockElm, type Ecu, type Quirks } from './mock/adapter'

const PROTOCOLS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const QUIRKS: Record<string, Quirks> = {
  'ELM327 v2.1': {},
  'OBDLink STN': { id: 'ELM327 v1.4b', stn: 'STN2120 v5.6.19' },
  'v1.5 copy without newer commands': { id: 'ELM327 v1.5', unsupported: /^(AL|FC|CEA|CRA\d?X|TP|AT)/ },
  'copy with no receive filter shortcut': { id: 'ELM327 v1.4', unsupported: /^(CRA.|FC|AL)/ },
  'BLE in 20-byte pieces': { chunk: 20 },
  'one byte at a time': { chunk: 1 },
  'echo cannot be turned off': { echo: 'stuck' },
  'spaces and line feeds stay on': { spaces: 'stuck', lineFeeds: 'stuck' },
  'null bytes in the stream': { nulls: true },
  'lower-case hex': { lowercase: true },
  'no voltage reading': { noVoltage: true },
  'automatic search fails': { autoSearchFails: true },
}
const start = async (protocol: number, q: Quirks = {}, more: Ecu[] = []) => {
  const elm = new MockElm(protocol, [engine(protocol), ...more], q)
  const s = new Session(elm)
  await s.connect()
  return { elm, s }
}

describe.each(PROTOCOLS)('protocol %i', (protocol) => {
  it.each(Object.entries(QUIRKS))('works through: %s', async (_, q) => {
    // Given
    const { s } = await start(protocol, q)
    // When
    const live = await s.readPids(protocol >= 6 ? [0x0c, 0x0d, 0x05] : [0x0c])
    const { modules, failed } = await s.readDtcs()
    // Then
    expect(s.protocol).toBe(protocol)
    expect(live.get(0x0c)).toEqual([0x1a, 0xf8])
    expect([...modules.values()].flat().map((d) => d.code)).toEqual(['P0420', 'P0301', 'U0100'])
    expect(failed).toEqual(protocol >= 6 ? [] : ['0A'])
    expect(await s.readVin()).toBe('WVWZZZ1KZAW000001')
    expect(await s.readReadiness()).not.toBeNull()
  }, 20_000)
})

describe('faults on the road', () => {
  it('recovers when prompts get lost, without shifting answers', async () => {
    // Given
    const { s } = await start(6, { losePrompt: 9 })
    let good = 0
    // When
    for (let i = 0; i < 12; i++) {
      const pid = [0x0c, 0x0d, 0x05][i % 3]
      const r = await s.readPids([pid]).catch(() => null)
      if (!r?.get(pid)) continue
      // Then
      expect(r.get(pid)).toEqual({ 0x0c: [0x1a, 0xf8], 0x0d: [0x32], 0x05: [0x7b] }[pid])
      good++
    }
    expect(good).toBeGreaterThanOrEqual(9)
  }, 60_000)

  it('never shows a VIN from a message with a missing frame', async () => {
    // Given
    const { s } = await start(6, { loseFrame: 1 })
    // When / Then
    expect(await s.readVin()).toBe('')
  })

  it('keeps going through bus errors', async () => {
    // Given
    const { s } = await start(6, { busError: 4 })
    const live = new LiveStore()
    const p = new Poller(s, live)
    // When
    let ok = 0
    for (let i = 0; i < 20; i++) if ((await s.readPids([0x0d]).catch(() => new Map())).get(0x0d)) ok++
    p.stop()
    // Then
    expect(ok).toBeGreaterThanOrEqual(14)
  })

  it('says when the ignition is off instead of hanging', async () => {
    // Given / When / Then
    await expect(start(6, { ignition: 'off' })).rejects.toMatchObject({ code: 'no-vehicle' })
  })

  it.each([1, 3, 8, 15, 25, 40])('rejects everything cleanly when the link drops at command %i', async (n) => {
    // Given
    const run = async () => {
      const { s } = await start(6, { dropAfter: n })
      for (let i = 0; i < 60; i++) await s.readPids([0x0c])
    }
    // When / Then
    await expect(run()).rejects.toMatchObject({ code: 'closed' })
  })

  it('reads long answers from a module outside the standard range, with its own flow control', async () => {
    // Given
    const long = '62F190' + 'AB'.repeat(60)
    const { s } = await start(6, {}, [{ tx: '745', rx: '765', answer: (r) => (r === '22F190' ? long : null) }])
    // When
    const data = await s.query({ tx: '745', rx: '765' }, '22F190')
    // Then
    expect(data).toHaveLength(63)
  })

  it('an older copy without address shortcuts still reaches other modules', async () => {
    // Given
    const { s } = await start(6, { unsupported: /^(CRA.|FC|AL|CEA)/ }, [{ tx: '745', rx: '765', answer: (r) => (r === '220A10' ? '620A1001' : null) }])
    // When / Then
    expect(await s.query({ tx: '745', rx: '765' }, '220A10')).toEqual([0x62, 0x0a, 0x10, 1])
    expect((await s.readPids([0x0d])).get(0x0d)).toEqual([0x32])
  })

  it('stays correct over 5000 requests on a fragmented link', async () => {
    // Given
    const { s } = await start(6, { chunk: 3, busError: 97 })
    let bad = 0
    let ok = 0
    // When
    for (let i = 0; i < 5000; i++) {
      const v = (await s.readPids(i % 2 ? [0x0c] : [0x0d]).catch(() => new Map<number, number[]>())).get(i % 2 ? 0x0c : 0x0d)
      if (!v) continue
      if (v.join() === (i % 2 ? '26,248' : '50')) ok++
      else bad++
    }
    // Then
    expect(bad).toBe(0)
    expect(ok).toBeGreaterThan(4900)
  }, 60_000)

  it('answers from two engines at once stay apart', async () => {
    // Given
    const second: Ecu = { ...engine(6, 'WVWZZZ1KZAW000001', ['0700']), tx: '7E1', rx: '7E9' }
    const { s } = await start(6, { chunk: 7 }, [second])
    // When
    const { modules } = await s.readDtcs()
    // Then
    expect([...modules].map(([k, l]) => [k, l.map((d) => d.code)])).toEqual([['7E8', ['P0420', 'P0301', 'U0100']], ['7E9', ['P0700']]])
  })

  it('with random garbage it fails or reports nothing, and never writes to the car', async () => {
    // Given
    let seed = 42
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n
    for (let round = 0; round < 60; round++) {
      const e: Ecu = { ...engine(6), answer: (r) => (r === '0100' ? '4100FFFFFFFF' : Array.from({ length: rnd(40) }, () => rnd(256).toString(16).toUpperCase().padStart(2, '0')).join('') || null) }
      const elm = new MockElm(6, [e], { chunk: 1 + rnd(30) })
      const s = new Session(elm)
      // When
      await s.connect().then(async () => { await s.readDtcs(); await s.readVin(); await s.readReadiness(); await s.readFreezeFrame(); await s.readMonitorTests() })
      // Then
      expect(elm.requests.filter((r) => !/^(0[1-3679A]|3E)/.test(r))).toEqual([])
    }
  }, 60_000)
})

describe('vehicle profiles', () => {
  /** Straight reading of the bit fields, apart from the app's decoder. */
  const expected = (hex: string, at: number, len: number) => BigInt('0x' + hex) >> BigInt(hex.length * 4 - at - len) & ((1n << BigInt(len)) - 1n)

  /** A request to a group is answered by one real module with its own address. */
  const physical = (t: Target) => {
    if (t.tx === '7DF') return { tx: (parseInt(t.rx, 16) - 8).toString(16).toUpperCase(), group: t.tx }
    if (!t.tx.startsWith('18DB')) return {}
    const at = t.rx.endsWith('XX') ? '1D' : t.rx.slice(6)
    return { tx: `18DA${at}F1`, rx: `18DAF1${at}`, group: t.tx }
  }

  it('every request of all 709 profiles reaches its module and is decoded', async () => {
    // Given
    const files = fs.readdirSync('public/data/profiles').filter((f) => f.endsWith('.json'))
    const wrong: string[] = []
    let requests = 0
    let signals = 0
    for (const f of files) {
      const p = JSON.parse(fs.readFileSync(`public/data/profiles/${f}`, 'utf8')) as Profile
      const jobs = new Map<string, { t: Target; q: string; list: ReturnType<typeof profileSignals> }>()
      for (const x of profileSignals(p, null)) {
        if (x.source.kind !== 'ecu') continue
        const t = { tx: x.source.tx, rx: x.source.rx, ext: x.source.ext }
        const key = `${t.tx}/${t.rx}/${t.ext}/${x.source.request}`
        jobs.set(key, { t, q: x.source.request, list: [...(jobs.get(key)?.list ?? []), x] })
      }
      for (const protocol of [6, 7]) {
        const mine = [...jobs.values()].filter((j) => j.t.tx.length === (protocol === 6 ? 3 : 8))
        if (!mine.length) continue
        const body = (q: string) => Array.from({ length: 48 }, (_, i) => ((i * 37 + q.charCodeAt(q.length - 1)) & 255).toString(16).toUpperCase().padStart(2, '0')).join('')
        const ecus = [...new Map(mine.map((j) => [`${j.t.tx}/${j.t.rx}/${j.t.ext}`, j.t])).values()].map((t): Ecu => ({ ...t, ...physical(t), answer: (q) => (parseInt(q.slice(0, 2), 16) + 64).toString(16).toUpperCase() + q.slice(2) + body(q) }))
        const { s } = await start(protocol, {}, ecus)
        for (const j of mine) {
          requests++
          // When
          const data = await s.query(j.t, j.q).catch((e: Error) => e)
          if (data instanceof Error) {
            wrong.push(`${f} ${j.t.tx}/${j.t.rx}/${j.t.ext ?? ''} ${j.q}: ${data.message}`)
            continue
          }
          for (const x of j.list) {
            if (x.source.kind !== 'ecu') continue
            const v = x.source.decode(data.slice(j.q.length / 2))
            if (v !== null && !Number.isFinite(v)) wrong.push(`${f} ${x.id}: ${v}`)
            signals++
          }
        }
        // Then
        for (const c of p.commands) for (const g of c.c) {
          if (g.r || g.s || g.e || g.m || g.d || g.a || g.l > 30 || (g.b ?? 0) + g.l > 384 || g.z !== undefined || g.x !== undefined || (g.hi ?? 0) < 2 ** g.l - 1) continue
          const sig = profileSignals({ ...p, commands: [{ ...c, o: undefined, c: [g] }] }, null)[0]
          if (sig?.source.kind !== 'ecu') continue
          const b = body(c.q)
          const got = sig.source.decode((b.match(/../g) ?? []).map((h) => parseInt(h, 16)))
          if (got !== Number(expected(b, g.b ?? 0, g.l))) wrong.push(`${f} ${g.i}: ${got}`)
        }
      }
    }
    console.log(`${files.length} profiles, ${requests} requests, ${signals} signals, ${wrong.length} wrong`)
    expect(wrong.slice(0, 30)).toEqual([])
    expect(files).toHaveLength(709)
  }, 600_000)
})
