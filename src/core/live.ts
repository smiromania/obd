import { ElmError } from './elm'
import { NegativeResponse, type Session, type Target } from './session'
import { getSignal, leafDeps, type Signal, type Vehicle } from './signals'

export interface Point {
  t: number
  v: number
}

const HISTORY = 900
/** Values older than this are shown as missing instead of frozen. */
export const STALE_MS = 5000

export interface TripState {
  distance: number
  fuel: number
  seconds: number
  cost: number
  hasFuel: boolean
}

const emptyTrip = (): TripState => ({ distance: 0, fuel: 0, seconds: 0, cost: 0, hasFuel: false })

/** Latest values and short history. Widgets subscribe to one signal, so only they re-render. */
export class LiveStore {
  private values = new Map<string, Point>()
  private history = new Map<string, Point[]>()
  private subs = new Map<string, Set<() => void>>()
  private wanted = new Map<string, number>()
  readonly unsupported = new Set<string>()
  vehicle: Vehicle = { fuel: 'petrol', displacement: 1600, redline: 6500, fuelPrice: 1.6, currency: 'EUR' }
  trip = emptyTrip()
  extremes = new Map<string, { min: number; max: number; sum: number; n: number }>()
  readonly listeners = new Set<(id: string, p: Point) => void>()
  private lastSpeed?: Point

  get = (id: string): number | null => {
    const p = this.values.get(id)
    if (!p) return null
    const every = getSignal(id)?.every ?? 0
    return Date.now() - p.t > STALE_MS + every * 2000 ? null : p.v
  }
  points = (id: string) => this.history.get(id) ?? []
  lastTime = (id: string) => this.values.get(id)?.t ?? 0

  subscribe(id: string, cb: () => void) {
    const set = this.subs.get(id) ?? new Set()
    set.add(cb)
    this.subs.set(id, set)
    this.want(id, 1)
    return () => {
      set.delete(cb)
      this.want(id, -1)
    }
  }

  want(id: string, delta: number) {
    const n = (this.wanted.get(id) ?? 0) + delta
    if (n > 0) this.wanted.set(id, n)
    else this.wanted.delete(id)
  }

  activeLeaves(): Signal[] {
    const out = new Map<string, Signal>()
    for (const id of ['speed', 'rpm', ...this.wanted.keys()]) for (const s of leafDeps(id)) out.set(s.id, s)
    return [...out.values()]
  }

  set(id: string, v: number, t = Date.now()) {
    if (!Number.isFinite(v)) return
    const p = { t, v }
    this.values.set(id, p)
    const h = this.history.get(id) ?? []
    h.push(p)
    if (h.length > HISTORY) h.splice(0, h.length - HISTORY)
    this.history.set(id, h)
    const e = this.extremes.get(id)
    if (e) {
      e.min = Math.min(e.min, v)
      e.max = Math.max(e.max, v)
      e.sum += v
      e.n++
    } else this.extremes.set(id, { min: v, max: v, sum: v, n: 1 })
    this.listeners.forEach((f) => f(id, p))
    this.subs.get(id)?.forEach((f) => f())
  }

  /** Recomputes calculated signals and the trip after a round of readings. */
  derive() {
    for (const id of this.wanted.keys()) {
      const s = getSignal(id)
      if (s?.source.kind !== 'calc') continue
      const v = s.source.fn(this.get, this.vehicle)
      if (v !== null) this.set(id, v)
      else this.subs.get(id)?.forEach((f) => f())
    }
    this.updateTrip()
  }

  private updateTrip() {
    const p = this.values.get('speed')
    if (!p || p === this.lastSpeed) return
    const prev = this.lastSpeed
    this.lastSpeed = p
    if (!prev) return
    const dt = (p.t - prev.t) / 1000
    // A long gap means the link dropped; nothing is invented for that time.
    if (dt <= 0 || dt > 5) return
    const t = this.trip
    t.distance += (((p.v + prev.v) / 2) * dt) / 3600
    if ((this.get('rpm') ?? 0) > 0 || p.v > 0) t.seconds += dt
    const calc = getSignal('fuelRate')
    const rate = calc?.source.kind === 'calc' ? calc.source.fn(this.get, this.vehicle) : null
    if (rate !== null) {
      t.fuel += (rate * dt) / 3600
      t.hasFuel = true
    }
    t.cost = t.fuel * this.vehicle.fuelPrice
    const put = (id: string, v: number) => this.wanted.has(id) && this.set(id, v)
    put('accelG', (p.v - prev.v) / 3.6 / dt / 9.80665)
    put('tripDistance', t.distance)
    put('tripTime', t.seconds / 60)
    if (t.seconds > 5) put('tripSpeed', t.distance / (t.seconds / 3600))
    if (t.hasFuel) {
      put('tripFuel', t.fuel)
      put('tripCost', t.cost)
      if (t.distance > 0.3) put('tripAverage', (t.fuel / t.distance) * 100)
    }
  }

  resetTrip() {
    this.trip = emptyTrip()
    this.extremes.clear()
  }

  clear() {
    this.values.clear()
    this.history.clear()
    this.extremes.clear()
    this.unsupported.clear()
    this.lastSpeed = undefined
    this.trip = emptyTrip()
    this.subs.forEach((set) => set.forEach((f) => f()))
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface EcuJob {
  key: string
  target: Target
  request: string
  signals: Signal[]
}

/** Reads what the screen needs, fast values first, slow ones when due. */
export class Poller {
  private running = false
  private paused = 0
  private last = new Map<string, number>()
  private fails = new Map<string, number>()
  private batch = true
  rate = 0
  onRate: (perSecond: number) => void = () => {}

  constructor(private session: Session, private live: LiveStore) {}

  start() {
    if (this.running) return
    this.running = true
    void this.loop()
  }
  stop() {
    this.running = false
  }
  /** Leaves the bus free for a scan or a guarded command. */
  async hold<T>(fn: () => Promise<T>): Promise<T> {
    this.paused++
    try {
      return await fn()
    } finally {
      this.paused--
    }
  }

  private due(key: string, every: number) {
    const backoff = (this.fails.get(key) ?? 0) >= 3 ? 30 : 0
    return Date.now() - (this.last.get(key) ?? 0) >= Math.max(every, backoff) * 1000
  }

  private async loop() {
    let count = 0
    let since = Date.now()
    while (this.running) {
      if (this.paused) {
        await sleep(100)
        since = Date.now()
        count = 0
        continue
      }
      try {
        const n = await this.round()
        count += n
        if (!n) await sleep(60)
      } catch (e) {
        if (e instanceof ElmError && e.code === 'closed') break
        await sleep(250)
      }
      const dt = Date.now() - since
      if (dt >= 1500) {
        this.rate = (count * 1000) / dt
        this.onRate(this.rate)
        count = 0
        since = Date.now()
      }
      await sleep(0)
    }
    this.running = false
  }

  private async round() {
    const leaves = this.live.activeLeaves()
    const pids = new Map<number, Signal[]>()
    const ecu = new Map<string, EcuJob>()
    let voltage = false
    for (const s of leaves) {
      const src = s.source
      if (src.kind === 'pid') {
        if (!this.session.hasPid(src.pid)) {
          this.live.unsupported.add(s.id)
          continue
        }
        if (this.due('p' + src.pid, s.every)) pids.set(src.pid, [...(pids.get(src.pid) ?? []), s])
      } else if (src.kind === 'ecu') {
        const target: Target = { tx: src.tx, rx: src.rx, ext: src.ext }
        const key = `${src.tx}/${src.ext ?? ''}/${src.request}`
        if (!this.due(key, s.every)) continue
        const job = ecu.get(key) ?? { key, target, request: src.request, signals: [] }
        job.signals.push(s)
        ecu.set(key, job)
      } else if (src.kind === 'adapter' && this.due('volt', s.every)) voltage = true
    }

    let n = 0
    const order = [...pids].sort((a, b) => a[1][0].every - b[1][0].every)
    const size = this.batch && this.session.can ? 6 : 1
    for (let i = 0; i < order.length && this.running && !this.paused; i += size) n += await this.readGroup(order.slice(i, i + size))
    // One module request per round keeps speed and rpm fluid.
    const job = [...ecu.values()].sort((a, b) => (this.last.get(a.key) ?? 0) - (this.last.get(b.key) ?? 0))[0]
    if (job && !this.paused) n += await this.readEcu(job)
    if (voltage) {
      this.last.set('volt', Date.now())
      const v = await this.session.readVoltage()
      if (v === null) this.live.unsupported.add('battery')
      else {
        this.live.set('battery', v)
        n++
      }
    }
    this.session.car.speed = this.live.get('speed')
    this.session.car.rpm = this.live.get('rpm')
    this.live.derive()
    return n
  }

  private async readGroup(group: [number, Signal[]][]) {
    const now = Date.now()
    let got = new Map<number, number[]>()
    try {
      got = await this.session.readPids(group.map(([p]) => p))
    } catch (e) {
      if (e instanceof ElmError && e.code === 'closed') throw e
    }
    if (group.length > 1 && got.size < group.length) {
      // Some adapters or cars reject grouped requests, so the missing ones are read one by one.
      if (!got.size) this.batch = false
      for (const g of group) if (!got.has(g[0])) await this.readGroup([g])
    }
    let n = 0
    for (const [pid, signals] of group) {
      const key = 'p' + pid
      this.last.set(key, now)
      const b = got.get(pid)
      if (!b) {
        if (group.length === 1) this.fails.set(key, (this.fails.get(key) ?? 0) + 1)
        continue
      }
      this.fails.delete(key)
      for (const s of signals) if (s.source.kind === 'pid' && b.length >= s.source.len) n += this.store(s, s.source.decode(b))
    }
    return n
  }

  private async readEcu(job: EcuJob) {
    this.last.set(job.key, Date.now())
    try {
      const data = await this.session.query(job.target, job.request)
      const body = data.slice(job.request.length / 2)
      this.fails.delete(job.key)
      let n = 0
      for (const s of job.signals) if (s.source.kind === 'ecu') n += this.store(s, s.source.decode(body))
      return n
    } catch (e) {
      if (e instanceof ElmError && e.code === 'closed') throw e
      const f = (this.fails.get(job.key) ?? 0) + (e instanceof NegativeResponse ? 3 : 1)
      this.fails.set(job.key, f)
      if (f >= 3) job.signals.forEach((s) => this.live.unsupported.add(s.id))
      return 0
    }
  }

  private store(s: Signal, v: number | null) {
    if (v === null || !Number.isFinite(v)) return 0
    this.live.unsupported.delete(s.id)
    this.live.set(s.id, v)
    return 1
  }
}
