import { ElmError, type LogEntry } from '../core/elm'
import { decodeVin } from '../core/dtc'
import { LiveStore, Poller } from '../core/live'
import { customSignal, METRICS, profileSignals, resolveMetrics, type Profile, type ProfileIndexRow } from '../core/profile'
import { Session } from '../core/session'
import { registerSignals, unregisterSignals } from '../core/signals'
import { SimTransport, type DriveMode } from '../core/sim'
import type { Transport } from '../core/transport'
import { useRuntime, useStore } from './store'
import { stopRecording } from './recorder'

export const live = new LiveStore()
export let session: Session | null = null
export let poller: Poller | null = null
export const log: LogEntry[] = []
const logSubs = new Set<() => void>()
export const onLog = (f: () => void) => {
  logSubs.add(f)
  return () => void logSubs.delete(f)
}

registerSignals(METRICS)

let factory: (() => Transport) | null = null
let attempt = 0

export function connect(make: () => Transport) {
  factory = make
  return start()
}

async function start(): Promise<void> {
  if (!factory) return
  const mine = ++attempt
  const transport = factory()
  const s = new Session(transport)
  const rt = useRuntime.setState
  await session?.close().catch(() => {})
  poller?.stop()
  live.clear()
  session = s
  s.level = useStore.getState().level
  s.car.noEngine = useStore.getState().vehicle.fuel === 'ev'
  s.onLog = (e) => {
    log.push(e)
    if (log.length > 2000) log.splice(0, 500)
    logSubs.forEach((f) => f())
  }
  s.onAudit = (a) => useStore.getState().addAudit(a)
  s.onStep = (step) => rt({ step })
  let up = false
  let gone = false
  s.link.onClose = () => {
    gone = true
    if (session === s && up) void lost()
  }
  rt({ status: 'connecting', step: 'port', error: null, kind: transport.kind, label: transport.label, vin: '', adapter: null, protocol: 0, rate: 0 })
  try {
    await s.connect()
    if (mine !== attempt) return void s.close()
    const vin = await s.readVin()
    if (mine !== attempt) return void s.close()
    if (gone) throw new ElmError('closed')
    up = true
    if (transport instanceof SimTransport) {
      const { car } = transport
      useStore.getState().set({
        vehicle: { ...useStore.getState().vehicle, fuel: car.fuel, displacement: car.fuel === 'diesel' ? 1461 : 1395, redline: Math.round(car.maxRpm * 0.92) || 6000 },
        car: { slug: car.profile ?? null, year: car.year },
      })
    }
    poller = new Poller(s, live)
    poller.onRate = (rate) => rt({ rate })
    poller.start()
    rt({ status: 'ready', step: '', adapter: s.adapter, protocol: s.protocol, vin })
    if (!(transport instanceof SimTransport) && vin) void suggestProfile(vin)
  } catch (e) {
    if (mine !== attempt) return
    await s.close().catch(() => {})
    session = null
    rt({ status: 'idle', step: '', error: describe(e) })
  }
}

function describe(e: unknown) {
  if (e instanceof ElmError) return { code: e.code, detail: e.message }
  const err = e as Error
  if (err.message === 'NO_SERIAL_SERVICE' || err.message === 'BRIDGE_UNREACHABLE') return { code: err.message }
  return { code: err.name === 'NetworkError' || err.name === 'InvalidStateError' ? 'port-busy' : 'unknown', detail: err.message }
}

export function reportPickError(e: unknown) {
  // Closing the browser's device list is a choice, not an error.
  if ((e as Error).name === 'NotFoundError' || (e as Error).name === 'AbortError') return
  useRuntime.setState({ error: describe(e) })
}

async function lost() {
  poller?.stop()
  void stopRecording()
  let mine = attempt
  // A cable knocked loose or a car restart takes a while, so the pauses grow: about a minute in total.
  for (const wait of [1000, 2000, 4000, 8000, 15000, 30000]) {
    useRuntime.setState({ status: 'lost', rate: 0, error: null })
    await new Promise((r) => setTimeout(r, wait))
    if (mine !== attempt) return
    mine++
    await start()
    if (useRuntime.getState().status !== 'idle' || mine !== attempt) return
  }
}

export async function disconnect() {
  attempt++
  factory = null
  poller?.stop()
  await stopRecording()
  const s = session
  session = null
  await s?.close().catch(() => {})
  live.clear()
  useRuntime.setState({ status: 'idle', step: '', error: null, kind: null, label: '', vin: '', adapter: null, protocol: 0, rate: 0 })
}

/** Runs a longer job with live reading paused, so answers never mix. */
export function exclusive<T>(fn: (s: Session) => Promise<T>): Promise<T> {
  if (!session) return Promise.reject(new ElmError('closed'))
  const s = session
  return poller ? poller.hold(() => fn(s)) : fn(s)
}

export let simulator: SimTransport | null = null
export function connectDemo(make: () => SimTransport) {
  return connect(() => (simulator = make()))
}
export function setDriveMode(mode: DriveMode) {
  if (simulator) simulator.mode = mode
}

let indexCache: Promise<ProfileIndexRow[]> | null = null
export function profileIndex() {
  indexCache ??= fetch('/data/profiles.json').then((r) => {
    if (!r.ok) throw new Error(String(r.status))
    return r.json() as Promise<ProfileIndexRow[]>
  })
  indexCache.catch(() => (indexCache = null))
  return indexCache
}

/** Picks a profile by itself only when the VIN's maker has a general one; the model stays the driver's choice. */
async function suggestProfile(vin: string) {
  const { make, year } = decodeVin(vin)
  const st = useStore.getState()
  if (!make) return
  const rows = await profileIndex().catch(() => [] as ProfileIndexRow[])
  const current = rows.find((r) => r[0] === st.car.slug)
  if (current?.[1] === make) return
  const general = rows.find((r) => r[1] === make && !r[2])
  st.set({ car: { slug: general?.[0] ?? null, year } })
}

let loading = 0
export async function loadProfile(slug: string | null, year: number | null) {
  const mine = ++loading
  const bump = (profileState: 'none' | 'loading' | 'ready' | 'error') =>
    useRuntime.setState((r) => ({ profileState, signalsVersion: r.signalsVersion + 1 }))
  const clear = () => {
    unregisterSignals((s) => s.id.startsWith('x:'))
    registerSignals(METRICS)
  }
  if (!slug) {
    clear()
    return bump('none')
  }
  useRuntime.setState({ profileState: 'loading' })
  try {
    const res = await fetch(`/data/profiles/${encodeURIComponent(slug)}.json`)
    if (!res.ok) throw new Error(String(res.status))
    const p = (await res.json()) as Profile
    if (mine !== loading) return
    clear()
    const list = profileSignals(p, year)
    registerSignals(list)
    registerSignals(resolveMetrics(p, list))
    live.unsupported.clear()
    bump('ready')
  } catch {
    if (mine !== loading) return
    clear()
    bump('error')
  }
}

export function loadCustom() {
  unregisterSignals((s) => s.id.startsWith('c:'))
  for (const c of useStore.getState().custom) {
    try {
      registerSignals([customSignal(c)])
    } catch {
      /* an invalid formula only disables that sensor */
    }
  }
  useRuntime.setState((r) => ({ signalsVersion: r.signalsVersion + 1 }))
}

export function boot() {
  const st = useStore.getState()
  live.vehicle = st.vehicle
  void loadProfile(st.car.slug, st.car.year)
  loadCustom()
  useStore.subscribe((s, prev) => {
    live.vehicle = s.vehicle
    if (session) {
      session.level = s.level
      session.car.noEngine = s.vehicle.fuel === 'ev'
    }
    if (s.car.slug !== prev.car.slug || s.car.year !== prev.car.year) void loadProfile(s.car.slug, s.car.year)
    if (s.custom !== prev.custom) loadCustom()
  })
}
