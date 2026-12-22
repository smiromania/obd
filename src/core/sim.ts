import { fromHex, toHex } from './frames'
import type { Transport } from './transport'

export type DriveMode = 'drive' | 'idle' | 'off'

interface SimModule {
  tx: string
  rx: string
  dids: Record<string, number[]>
  dtcs: number[][]
  kwp?: boolean
  /** Takes writes only in the extended session. */
  locked?: boolean
  session?: number
}
export interface SimCar {
  id: string
  name: string
  detail: { ro: string; en: string }
  profile?: string
  year: number
  fuel: 'petrol' | 'diesel' | 'ev'
  protocol: number
  adapter: string
  basic?: boolean
  vin: string
  maxRpm: number
  pids: number[]
  stored: number[][]
  pending: number[][]
  modules: SimModule[]
}

const txt = (s: string) => [...s].map((c) => c.charCodeAt(0))
const COMMON = [0x01, 0x04, 0x05, 0x0c, 0x0d, 0x0f, 0x10, 0x11, 0x1c, 0x1f, 0x21, 0x2f, 0x30, 0x31, 0x33, 0x42, 0x46, 0x49, 0x4c]

export const SIM_CARS: SimCar[] = [
  {
    id: 'duster', name: 'Dacia Duster 1.5 dCi', detail: { ro: 'Diesel, 2018, șapte module', en: 'Diesel, 2018, seven modules' }, profile: 'Dacia-Duster', year: 2018,
    fuel: 'diesel', protocol: 6, adapter: 'ELM327 v2.1', vin: 'UU1HSDCW5J0123456', maxRpm: 5000,
    pids: [...COMMON, 0x0b, 0x23, 0x2c, 0x2d, 0x5c, 0x5e, 0x61, 0x62, 0x63, 0x78, 0x7a, 0x7c],
    stored: [[0x04, 0x01], [0x24, 0x63]], pending: [[0x02, 0x99]],
    modules: [
      { tx: '7E0', rx: '7E8', dids: { F187: txt('237100552R'), F188: txt('237103772S'), F18A: txt('CONTINENTAL') }, dtcs: [[0x04, 0x01, 0x00, 0x2f], [0x24, 0x63, 0x00, 0x2f]] },
      { tx: '740', rx: '760', dids: { F187: txt('476608391R'), F18A: txt('BOSCH'), F197: txt('ABS ESP') }, dtcs: [[0x40, 0x35, 0x13, 0x08]] },
      { tx: '742', rx: '762', dids: { F187: txt('488106815R'), F197: txt('EPS') }, dtcs: [] },
      { tx: '743', rx: '763', dids: { F187: txt('248107639R'), F197: txt('CLUSTER') }, dtcs: [] },
      { tx: '744', rx: '764', dids: { F187: txt('275100412R'), F197: txt('CLIMATE') }, dtcs: [] },
      { tx: '745', rx: '765', dids: { F187: txt('284B17821R'), F197: txt('BCM'), '0A10': [0x01], '0A11': [0x1e], '0A20': [0xa5, 0x01, 0x2c], F1A0: [8], F18A: txt('SIM'), F194: txt('1001'), F195: txt('0203') }, dtcs: [[0xc1, 0x40, 0x00, 0x08]], locked: true },
      { tx: '752', rx: '772', dids: { F187: txt('985104120R'), F197: txt('AIRBAG') }, dtcs: [], kwp: true },
    ],
  },
  {
    id: 'golf', name: 'Volkswagen Golf 1.4 TSI', detail: { ro: 'Benzină, 2016, profil cu senzori proprii', en: 'Petrol, 2016, profile with extra sensors' }, profile: 'Volkswagen-Golf', year: 2016,
    fuel: 'petrol', protocol: 6, adapter: 'STN1110 v4.0.1', vin: 'WVWZZZAUZGW123456', maxRpm: 6500,
    pids: [...COMMON, 0x06, 0x07, 0x0b, 0x0e, 0x15, 0x23, 0x2e, 0x34, 0x3c, 0x43, 0x44, 0x45, 0x47, 0x4a, 0x5c],
    stored: [[0x04, 0x20]], pending: [],
    modules: [
      { tx: '7E0', rx: '7E8', dids: { F187: txt('04E906016DE'), F189: txt('4821') }, dtcs: [[0x04, 0x20, 0x00, 0x2f]] },
      { tx: '7E1', rx: '7E9', dids: { F187: txt('0CW300048T'), F197: txt('GSG DQ200') }, dtcs: [] },
      { tx: '710', rx: '77A', dids: { F187: txt('5Q0907530L'), F197: txt('GW MQB'), '2A07': [0x28, 0x6e], '2A09': [0, 0, 0x10, 0x68], '2A0B': [58], '2A0C': [87] }, dtcs: [] },
      { tx: '713', rx: '77D', dids: { F187: txt('5Q0614517R'), F197: txt('ESC') }, dtcs: [] },
      { tx: '714', rx: '77E', dids: { F187: txt('5G1920640A'), F197: txt('KOMBI') }, dtcs: [] },
    ],
  },
  {
    id: 'astra', name: 'Opel Astra 1.6 16V', detail: { ro: 'Benzină, 2003, linie K și adaptor clonă', en: 'Petrol, 2003, K-line and a clone adapter' }, year: 2003,
    fuel: 'petrol', protocol: 3, adapter: 'ELM327 v1.5', basic: true, vin: 'W0L0TGF4835123456', maxRpm: 6500,
    pids: [0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x11, 0x14, 0x15, 0x1c],
    stored: [[0x01, 0x30], [0x03, 0x01], [0x11, 0x05], [0x01, 0x35]], pending: [], modules: [],
  },
  {
    id: 'kona', name: 'Hyundai Kona Electric', detail: { ro: 'Electrică, 2021, baterie și anvelope', en: 'Electric, 2021, battery and tires' }, profile: 'Hyundai-Kona', year: 2021,
    fuel: 'ev', protocol: 6, adapter: 'ELM327 v2.2', vin: 'KMHK381GFMU123456', maxRpm: 0,
    pids: [0x01, 0x0d, 0x1c, 0x1f, 0x21, 0x30, 0x31, 0x33, 0x42, 0x46, 0x5b],
    stored: [], pending: [],
    modules: [{ tx: '7E4', rx: '7EC', dids: { F187: txt('36601-0E260'), F197: txt('BMS') }, dtcs: [] },
      { tx: '7A0', rx: '7A8', dids: { F197: txt('TPMS'), C00B: [0xff, 0xff, 0, 0, 180, 74, 0, 0, 181, 75, 0, 0, 178, 73, 0, 0, 151, 73] }, dtcs: [[0x57, 0x04, 0x00, 0x08]] }],
  },
]

/** ELM327-compatible adapter plus a car, at the text level, so demo mode runs the real protocol code. */
export class SimTransport implements Transport {
  readonly kind = 'sim' as const
  readonly label: string
  onData: (t: string) => void = () => {}
  onClose: (r?: string) => void = () => {}
  mode: DriveMode = 'drive'
  readonly car: SimCar
  readonly sent: string[] = []
  private t0 = Date.now()
  private input = ''
  private cfg = { echo: true, spaces: true, headers: false, header: '7DF', cra: '', caf: true }
  private open_ = false
  private monitor?: ReturnType<typeof setInterval>
  private latency: number

  constructor(car: SimCar, opts: { latency?: number; mode?: DriveMode } = {}) {
    // Copied so that clearing codes in one demo does not affect the next.
    this.car = structuredClone(car)
    this.label = car.name
    this.latency = opts.latency ?? 14
    this.mode = opts.mode ?? 'drive'
  }

  async open() {
    this.open_ = true
  }
  async close() {
    this.open_ = false
    clearInterval(this.monitor)
  }
  drop() {
    this.open_ = false
    clearInterval(this.monitor)
    this.onClose('demo')
  }

  async write(text: string) {
    if (!this.open_) throw new Error('closed')
    if (this.monitor) {
      clearInterval(this.monitor)
      this.monitor = undefined
      this.reply(['STOPPED'])
      return
    }
    this.input += text
    let i: number
    while ((i = this.input.indexOf('\r')) >= 0) {
      const cmd = this.input.slice(0, i).replace(/\s/g, '').toUpperCase()
      this.input = this.input.slice(i + 1)
      this.sent.push(cmd)
      const slow = cmd === 'ATZ' ? 200 : cmd.startsWith('AT') ? 2 : this.latency
      const lines = this.exec(cmd)
      const echo = this.cfg.echo && cmd ? [cmd] : []
      if (lines) setTimeout(() => this.open_ && this.reply([...echo, ...lines]), slow)
    }
  }

  private reply(lines: string[]) {
    this.onData(lines.map((l) => l + '\r').join('') + '\r>')
  }

  private exec(cmd: string): string[] | null {
    const c = this.cfg
    if (!cmd) return []
    if (cmd.startsWith('AT')) {
      const a = cmd.slice(2)
      if (a === 'Z' || a === 'WS') {
        this.cfg = { echo: true, spaces: true, headers: false, header: '7DF', cra: '', caf: true }
        return ['', this.car.adapter.startsWith('STN') ? 'ELM327 v1.4b' : this.car.adapter]
      }
      if (a === 'I') return [this.car.adapter.startsWith('STN') ? 'ELM327 v1.4b' : this.car.adapter]
      if (a === 'RV') return [`${(this.mode === 'off' ? 12.4 : 14.1 + Math.sin(Date.now() / 3000) * 0.1).toFixed(1)}V`]
      if (a === 'DPN') return ['A' + this.car.protocol.toString(16).toUpperCase()]
      if (a === 'MA') {
        this.monitor = setInterval(() => this.onData(this.traffic() + '\r'), 12)
        return null
      }
      if (/^E[01]$/.test(a)) c.echo = a === 'E1'
      else if (/^S[01]$/.test(a)) c.spaces = a === 'S1'
      else if (/^H[01]$/.test(a)) c.headers = a === 'H1'
      else if (/^CAF[01]$/.test(a)) c.caf = a === 'CAF1'
      else if (a.startsWith('SH')) c.header = a.slice(2)
      else if (a.startsWith('CRA')) c.cra = a.slice(3)
      else if (this.car.basic && /^(FC|CEA|AL$|CF|CM)/.test(a)) return ['?']
      return ['OK']
    }
    if (cmd === 'STI') return this.car.adapter.startsWith('STN') ? [this.car.adapter] : ['?']
    if (!/^[0-9A-F]+$/.test(cmd)) return ['?']
    const bytes = fromHex(cmd)
    const answers = this.answer(bytes)
    return answers.length ? answers.flatMap(([src, data]) => this.format(src, data)) : ['NO DATA']
  }

  private format(src: string, data: number[]): string[] {
    const sp = (hex: string) => (this.cfg.spaces ? hex.replace(/(..)(?=.)/g, '$1 ') : hex)
    if (this.car.protocol < 6) {
      const head = [0x48, 0x6b, 0x10]
      const lines: number[][] = []
      if (data[0] === 0x49) for (let i = 3, n = 1; i < data.length; i += 4) lines.push([data[0], data[1], n++, ...data.slice(i, i + 4)])
      else if (data[0] === 0x43) for (let i = 1; i < data.length; i += 6) lines.push([0x43, ...data.slice(i, i + 6)])
      else lines.push(data)
      return lines.map((l) => {
        const all = [...head, ...l]
        return sp(toHex([...all, all.reduce((x, y) => (x + y) & 255, 0)]))
      })
    }
    const frames: number[][] = []
    const pad = (f: number[]) => [...f, ...Array(8 - f.length).fill(0xaa)]
    if (data.length <= 7) frames.push(pad([data.length, ...data]))
    else {
      frames.push([0x10 | (data.length >> 8), data.length & 255, ...data.slice(0, 6)])
      for (let i = 6, n = 1; i < data.length; i += 7, n = (n + 1) & 15) frames.push(pad([0x20 | n, ...data.slice(i, i + 7)]))
    }
    return frames.map((f) => (this.cfg.spaces ? `${src} ${sp(toHex(f))}` : src + toHex(f)))
  }

  private traffic() {
    const s = this.state()
    const rnd = () => Math.floor(Math.random() * 256)
    const list: [string, number[]][] = [
      ['0C6', [0x80, rnd(), 0x7f, 0xff, 0, 0, 0, rnd()]],
      ['186', [Math.round(s.rpm * 8) >> 8, Math.round(s.rpm * 8) & 255, 0, 0, Math.round(s.throttle * 2.5), 0, 0, 0]],
      ['354', [Math.round(s.speed * 100) >> 8, Math.round(s.speed * 100) & 255, 0, 0, 0, 0, 0, 0]],
      ['5DA', [s.coolant + 40, 0, 0xff, 0, 0, 0, 0, 0]],
    ]
    const [id, d] = list[Math.floor(Math.random() * list.length)]
    return id + toHex(d)
  }

  /** A repeating drive: idle, pull away, town, open road, braking. */
  state() {
    const t = (Date.now() - this.t0) / 1000
    if (this.mode === 'off') return { t, speed: 0, rpm: 0, throttle: 0, load: 0, coolant: 84, boost: 0, accel: 0 }
    const KEYS: [number, number][] = [[0, 0], [6, 0], [15, 52], [28, 50], [40, 92], [58, 96], [70, 131], [86, 128], [100, 60], [108, 34], [118, 0], [124, 0]]
    const at = (x: number) => {
      const m = ((x % 124) + 124) % 124
      const i = KEYS.findIndex(([k]) => k > m)
      const [a, b] = [KEYS[i - 1], KEYS[i]]
      const f = (m - a[0]) / (b[0] - a[0])
      return a[1] + (b[1] - a[1]) * (f * f * (3 - 2 * f))
    }
    const idle = this.mode === 'idle'
    const speed = idle ? 0 : at(t + 4)
    const accel = idle ? 0 : (at(t + 4.5) - at(t + 3.5)) / 3.6
    const gears = [3.7, 2.05, 1.36, 1.03, 0.84, 0.72]
    const top = this.car.maxRpm * (accel > 0.6 ? 0.62 : 0.4)
    const wheel = (speed / 3.6 / 1.98) * 60 * 3.6
    const g = gears.find((r) => wheel * r < top) ?? gears[5]
    const wob = Math.sin(t * 7) * 8 + Math.sin(t * 2.3) * 11
    const rpm = this.car.maxRpm ? Math.max(this.car.fuel === 'diesel' ? 800 : 740, wheel * g) + wob : 0
    const load = Math.max(12, Math.min(98, 24 + accel * 34 + speed * 0.16 + wob * 0.1))
    return { t, speed, rpm, accel, load, throttle: Math.max(3, Math.min(100, load - 12)), coolant: Math.round(Math.min(91, 58 + t * 0.4) + Math.sin(t / 20) * 2), boost: Math.max(0, (load - 38) * 1.9) }
  }

  private pid(p: number): number[] | null {
    if (!this.car.pids.includes(p)) return null
    const s = this.state()
    const w = (v: number) => {
      const n = Math.max(0, Math.min(65535, Math.round(v)))
      return [n >> 8, n & 255]
    }
    const pc = (v: number) => [Math.max(0, Math.min(255, Math.round(v * 2.55)))]
    const on = this.mode !== 'off'
    const map = 100 + (this.car.fuel === 'diesel' || this.car.id === 'golf' ? s.boost : 0) - (this.car.fuel === 'petrol' ? Math.max(0, 62 - s.load) : 0)
    const maf = (s.rpm * this.disp() * map * 0.85) / (120 * 8.314 * 308) * 28.97 / 1000
    switch (p) {
      case 0x01: return [(this.car.stored.length ? 0x80 : 0) | this.car.stored.length, this.car.fuel === 'diesel' ? 0x0f : 0x07, this.car.fuel === 'diesel' ? 0xeb : 0x65, this.car.stored.length ? (this.car.fuel === 'diesel' ? 0x40 : 0x01) : 0]
      case 0x03: return [2, 0]
      case 0x04: return pc(on ? s.load : 0)
      case 0x05: return [s.coolant + 40]
      case 0x06: return [128 + Math.round(Math.sin(s.t * 1.7) * 5)]
      case 0x07: return [128 + (this.car.id === 'astra' ? 22 : 4)]
      case 0x0b: return [Math.round(on ? Math.max(28, Math.min(254, map)) : 100)]
      case 0x0c: return w(s.rpm * 4)
      case 0x0d: return [Math.round(s.speed)]
      case 0x0e: return [Math.round((12 + s.load * 0.2 + 64) * 2)]
      case 0x0f: return [Math.round(26 + s.load * 0.12 + 40)]
      case 0x10: return w(on ? maf * 100 : 0)
      case 0x11: return pc(s.throttle)
      case 0x14: return [Math.round((0.45 + Math.sin(s.t * 6) * 0.38) * 200), 128]
      case 0x15: return [Math.round((this.car.id === 'golf' ? 0.45 + Math.sin(s.t * 5) * 0.3 : 0.68) * 200), 255]
      case 0x1c: return [6]
      case 0x1f: return w(on ? s.t : 0)
      case 0x21: return w(this.car.stored.length ? 212 : 0)
      case 0x23: return w((280 + s.load * 13) * (this.car.fuel === 'diesel' ? 10 : 1))
      case 0x2c: return pc(Math.max(0, 40 - s.load * 0.5))
      case 0x2d: return [132]
      case 0x2e: return pc(on ? 18 : 0)
      case 0x2f: return pc(63)
      case 0x30: return [this.car.stored.length ? 41 : 0]
      case 0x31: return w(this.car.stored.length ? 1874 : 0)
      case 0x33: return [100]
      case 0x34: return [...w((1 + Math.sin(s.t * 3) * 0.03) * 32768), 0x80, 0]
      case 0x3c: return w((420 + s.load * 3 + 40) * 10)
      case 0x42: return w(on ? 14080 : 12400)
      case 0x43: return w(s.load * 2.2)
      case 0x44: return w(32768)
      case 0x45: case 0x47: case 0x49: case 0x4a: case 0x4c: return pc(s.throttle)
      case 0x46: return [14 + 40]
      case 0x5b: return pc(71)
      case 0x5c: return [Math.round(Math.min(98, 50 + s.t * 0.35)) + 40]
      case 0x5e: return w(on ? (0.7 + (s.rpm * s.load) / 21000) * 20 : 0)
      case 0x61: case 0x62: return [Math.round(on ? s.load * 0.95 : 0) + 125]
      case 0x63: return w(260)
      case 0x78: return [0x07, ...w((210 + s.load * 3.6 + 40) * 10), ...w((190 + s.load * 3 + 40) * 10), ...w((170 + s.load * 2.6 + 40) * 10), 0, 0]
      case 0x7a: return [0x01, ...w((on ? 1.2 + s.load * 0.06 : 0) * 100), 0, 0, 0, 0]
      case 0x7c: return [0x01, ...w((180 + s.load * 2.8 + 40) * 10), 0, 0, 0, 0, 0, 0]
    }
    return null
  }
  private disp() {
    return this.car.fuel === 'diesel' ? 1461 : this.car.id === 'golf' ? 1395 : 1598
  }

  private mask(base: number, list: number[]) {
    const b = [0, 0, 0, 0]
    for (const p of list) if (p > base && p <= base + 32) b[(p - base - 1) >> 3] |= 0x80 >> (p - base - 1) % 8
    if (list.some((p) => p > base + 32)) b[3] |= 1
    return b
  }

  private answer(req: number[]): [string, number[]][] {
    const functional = this.cfg.header === '7DF' || this.car.protocol < 6
    const mod = this.car.modules.find((m) => m.tx === this.cfg.header)
    const cra = this.cfg.cra
    const heard = (rx: string) => !cra || cra === rx || (cra === '7XX' && rx[0] === '7')
    if (!functional && !mod) return []
    if (mod && !heard(mod.rx)) return []
    const src = this.car.id === 'kona' ? '7EC' : '7E8'
    if (!functional && mod!.rx !== src) return this.uds(mod!, req).map((d) => [mod!.rx, d])
    const [svc, p] = req
    const one = (d: number[] | null): [string, number[]][] => (d ? [[src, d]] : [])
    const list = (h: number, codes: number[][]) => {
      const flat = codes.flat()
      if (this.car.protocol >= 6) return one([h, codes.length, ...flat])
      return codes.length ? one([h, ...flat, ...Array((6 - (flat.length % 6)) % 6).fill(0)]) : []
    }
    if (svc === 0x01) {
      if (p % 0x20 === 0 && req.length === 2) return one([0x41, p, ...this.mask(p, this.car.pids)])
      if (this.car.protocol < 6 && req.length > 2) return []
      const out = [0x41]
      for (const x of req.slice(1)) {
        const v = this.pid(x)
        if (v) out.push(x, ...v)
      }
      return out.length > 1 ? one(out) : []
    }
    if (svc === 0x02) {
      if (!this.car.stored.length) return p === 2 ? one([0x42, 2, 0, 0, 0]) : []
      if (p === 2) return one([0x42, 2, 0, ...this.car.stored[0]])
      const fixed: Record<number, number[]> = { 0x0c: [0x1f, 0x40], 0x0d: [67], 0x05: [128], 0x04: [118], 0x0f: [71], 0x11: [66] }
      return this.car.pids.includes(p) && fixed[p] ? one([0x42, p, 0, ...fixed[p]]) : []
    }
    if (svc === 0x03) return list(0x43, this.car.stored)
    if (svc === 0x07) return list(0x47, this.car.pending)
    if (svc === 0x0a) return this.car.protocol >= 6 ? list(0x4a, this.car.stored.slice(0, 1)) : []
    if (svc === 0x04) {
      if (this.mode !== 'off') return one([0x7f, 0x04, 0x22])
      this.car.stored = []
      this.car.pending = []
      this.car.modules.filter((m) => m.rx === src).forEach((m) => (m.dtcs = []))
      return one([0x44])
    }
    if (svc === 0x06 && this.car.protocol >= 6 && this.car.fuel !== 'ev') {
      const mids = [0x01, 0x21, 0xa2]
      if (p % 0x20 === 0) return one([0x46, p, ...this.mask(p, mids)])
      const bad = this.car.id === 'golf'
      if (p === 0x01) return one([0x46, 1, 1, 0x0a, 0x0e, 0x10, 0, 0, 0x1f, 0x40])
      if (p === 0x21) return one([0x46, 0x21, 0x80, 0x20, bad ? 0x01 : 0x03, bad ? 0x10 : 0x80, 0x02, 0, 0xff, 0xff])
      if (p === 0xa2) return one([0x46, 0xa2, 0x0b, 0x24, 0, 0, 0, 0, 0, 0x64, 0xa2, 0x0c, 0x24, 0, 1, 0, 0, 0, 0x64])
      return []
    }
    if (svc === 0x09) {
      if (p === 2) return one([0x49, 2, 1, ...(this.car.protocol < 6 ? [0, 0, 0] : []), ...txt(this.car.vin)])
      if (this.car.protocol < 6) return []
      if (p === 4) return one([0x49, 4, 1, ...txt('SIM-CAL-000001'), 0, 0])
      if (p === 10) return one([0x49, 10, 1, ...txt('ECM-EngineControl')])
      return []
    }
    const own = this.car.modules.find((m) => m.rx === src)
    return own ? this.uds(own, req).map((d) => [src, d]) : []
  }

  private uds(m: SimModule, req: number[]): number[][] {
    const [svc, sub] = req
    const no = (nrc: number) => [[0x7f, svc, nrc]]
    const did = toHex(req.slice(1, 3))
    switch (svc) {
      case 0x3e: return [[0x7e, 0]]
      case 0x10: m.session = sub
        return [[0x50, sub, 0, 0x32, 1, 0xf4]]
      case 0x22: {
        if (m.tx === '7E4' && did === '0101') return [[0x62, 1, 1, ...this.bms()]]
        return m.dids[did] ? [[0x62, ...req.slice(1, 3), ...m.dids[did]]] : no(0x31)
      }
      case 0x19:
        if (m.kwp) return no(0x11)
        // Answers "still working" first, as slow modules do.
        return sub === 2 ? [[0x7f, 0x19, 0x78], [0x59, 2, 0xff, ...m.dtcs.flat()]] : no(0x12)
      case 0x18: return m.kwp ? [[0x58, m.dtcs.length, ...m.dtcs.flatMap((d) => [d[0], d[1], 0x20])]] : no(0x11)
      case 0x14:
        m.dtcs = []
        return [[0x54]]
      case 0x2e:
        if (!m.dids[did] || did.startsWith('F1')) return no(0x31)
        // Like most body modules, this one only takes writes in the extended session.
        if (m.locked && m.session !== 3) return no(0x7f)
        m.dids[did] = req.slice(3)
        return [[0x6e, ...req.slice(1, 3)]]
      case 0x31: case 0x2f: case 0x11: return no(0x33)
    }
    return no(0x11)
  }

  private bms() {
    const s = this.state()
    const amps = Math.round((this.mode === 'off' ? 1 : s.accel * 60 + s.speed * 0.4) * 10)
    const a = amps < 0 ? amps + 65536 : amps
    const out = Array(59).fill(0)
    out.splice(0, 20, 0xff, 0xf7, 0xe7, 0xff, 142, 0x44, 0x5c, 0x44, 0x5c, 3, a >> 8, a & 255, 0x0e, 0x2e, 24, 22, 23, 23, 24, 22)
    return out
  }
}
