import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GuardError } from '../src/core/guard'
import { LiveStore, Poller } from '../src/core/live'
import { Session } from '../src/core/session'
import { SIM_CARS, SimTransport, type DriveMode } from '../src/core/sim'

let session: Session
let sim: SimTransport

async function connect(id: string, mode: DriveMode = 'off') {
  sim = new SimTransport(SIM_CARS.find((c) => c.id === id)!, { latency: 0, mode })
  session = new Session(sim)
  await session.connect()
}

beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 50 }))
afterEach(async () => {
  await session?.close()
  vi.useRealTimers()
})

describe('session', () => {
  it.each([['duster', 6, 'UU1HSDCW5J0123456'], ['golf', 6, 'WVWZZZAUZGW123456'], ['astra', 3, 'W0L0TGF4835123456'], ['kona', 6, 'KMHK381GFMU123456']])(
    'connects to %s and reads the VIN',
    async (id, protocol, vin) => {
      // Given / When
      await connect(id)
      // Then
      expect(session.protocol).toBe(protocol)
      expect(await session.readVin()).toBe(vin)
      expect(session.hasPid(0x0d)).toBe(true)
    },
  )

  it('flags a copied adapter and still reads codes over K-line', async () => {
    // Given
    await connect('astra')
    // When
    const { modules } = await session.readDtcs()
    // Then
    expect(session.adapter.copy).toBe(true)
    expect([...modules.values()].flat().map((d) => d.code)).toEqual(['P0130', 'P0301', 'P1105', 'P0135'])
  })

  it('reads grouped sensors in one request', async () => {
    // Given
    await connect('golf', 'idle')
    // When
    const r = await session.readPids([0x0c, 0x0d, 0x05, 0x42])
    // Then
    expect([...r.keys()].sort()).toEqual([0x05, 0x0c, 0x0d, 0x42].sort())
    expect(r.get(0x0d)).toEqual([0])
  })

  it('finds every module with its codes, including non-standard reply addresses', async () => {
    // Given
    await connect('duster')
    // When
    const found = await session.scanModules(() => {}, new AbortController().signal)
    // Then
    expect(found.map((m) => [m.target.tx, m.target.rx])).toEqual([['740', '760'], ['742', '762'], ['743', '763'], ['744', '764'], ['745', '765'], ['752', '772'], ['7E0', '7E8']])
    expect(found[0].dtcs[0].code).toBe('C0035')
    expect(found[4].dtcs[0].code).toBe('U0140')
    expect(found[5].dtcSupport).toBe('kwp')
    expect(found[0].ident.part).toBe('476608391R')
  }, 60000)

  it('refuses a module scan while the car moves', async () => {
    // Given
    await connect('duster', 'drive')
    vi.setSystemTime(Date.now() + 30000)
    // When
    const run = session.scanModules(() => {}, new AbortController().signal)
    // Then
    await expect(run).rejects.toMatchObject({ verdict: { reason: 'moving' } })
  })
})

describe('guarded commands', () => {
  it('clears codes only with level, permission and engine off', async () => {
    // Given
    await connect('duster', 'idle')
    // When / Then
    await expect(session.clearDtcs()).rejects.toMatchObject({ verdict: { reason: 'needs-service' } })
    session.level = 'service'
    session.permit('04', null)
    await expect(session.clearDtcs()).rejects.toMatchObject({ verdict: { reason: 'engine-on' } })
    expect(sim.sent).not.toContain('04')
    sim.mode = 'off'
    await session.clearDtcs()
    expect((await session.readDtcs()).modules.get('7E8')).toEqual([])
    await expect(session.clearDtcs()).rejects.toBeInstanceOf(GuardError)
  })

  it('backs up the old value before a write and records it', async () => {
    // Given
    await connect('duster')
    session.level = 'expert'
    const audit = vi.fn()
    session.onAudit = audit
    const t = { tx: '745', rx: '765' }
    await session.request(t, '1003')
    // When
    session.permit('2E0A1000', t)
    await session.request(t, '2E0A1000')
    // Then
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ command: '2E0A1000', before: '01', result: 'OK' }))
    session.permit('2E0A100000', t)
    await expect(session.request(t, '2E0A100000')).rejects.toBeInstanceOf(GuardError)
  })

  it('does not accept a permission given for another module', async () => {
    // Given
    await connect('duster')
    session.level = 'expert'
    session.permit('2E0A1000', { tx: '740', rx: '760' })
    // When
    const run = session.request({ tx: '745', rx: '765' }, '2E0A1000')
    // Then
    await expect(run).rejects.toBeInstanceOf(GuardError)
    expect(sim.sent).not.toContain('2E0A1000')
  })
})

describe('live readings', () => {
  it('fills wanted and calculated signals and marks missing ones', async () => {
    // Given
    await connect('duster', 'drive')
    const live = new LiveStore()
    live.vehicle = { fuel: 'diesel', displacement: 1461, redline: 4800, fuelPrice: 7.5, currency: 'RON' }
    const poller = new Poller(session, live)
    for (const id of ['boost', 'power', 'fuelRate', 'o2b1s1', 'battery']) live.subscribe(id, () => {})
    // When
    poller.start()
    await vi.waitFor(() => expect(live.get('power')).not.toBeNull(), 15000)
    await vi.waitFor(() => expect(live.get('battery')).toBeGreaterThan(12), 15000)
    poller.stop()
    // Then
    expect(live.get('fuelRate')).toBeGreaterThan(0)
    expect(live.unsupported.has('o2b1s1')).toBe(true)
  })

  it('shows no value once readings stop', async () => {
    // Given
    const live = new LiveStore()
    live.set('rpm', 900)
    // When
    vi.setSystemTime(Date.now() + 6000)
    // Then
    expect(live.get('rpm')).toBeNull()
  })
})
