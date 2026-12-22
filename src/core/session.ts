import { checkBusLines, ElmError, ElmLink, type LogEntry } from './elm'
import { fromHex, is29, isCan, parseLines, toHex, type Message } from './frames'
import { assess, classify, GuardError, normalize, type CarState, type Permit, type SafetyLevel, type Verdict } from './guard'
import { dtcFromBytes, parseKwpDtcs, parseObdDtcs, parseReadiness, parseText, parseUdsDtcs, type Dtc, type Readiness } from './dtc'
import { getSignal, PID_LEN } from './signals'
import type { Transport } from './transport'

export interface Target {
  tx: string
  rx: string
  /** Extended address byte, used by BMW, MINI and some Toyota modules. */
  ext?: string
}

export interface AdapterInfo {
  id: string
  stn: boolean
  voltage: boolean
  flowControl: boolean
  extended: boolean
  longMessages: boolean
  /** Version 1.5 was never released by Elm Electronics, so it marks a copy. */
  copy: boolean
  latency: number
}

export interface ModuleInfo {
  target: Target
  name?: string
  ident: Record<string, string>
  dtcs: Dtc[]
  dtcSupport: 'uds' | 'kwp' | 'none'
}

export interface FreezeFrame {
  code: string
  values: { id: string; value: number }[]
}

export interface MonitorTest {
  mid: number
  tid: number
  value: number
  min: number
  max: number
  pass: boolean
}

export interface AuditEntry {
  t: number
  command: string
  target: string
  risk: string
  result: string
  before?: string
}

export const PROTOCOLS: Record<number, string> = {
  1: 'SAE J1850 PWM', 2: 'SAE J1850 VPW', 3: 'ISO 9141-2', 4: 'ISO 14230-4 KWP (5 baud)', 5: 'ISO 14230-4 KWP (fast)',
  6: 'CAN 11 bit, 500 kbit/s', 7: 'CAN 29 bit, 500 kbit/s', 8: 'CAN 11 bit, 250 kbit/s', 9: 'CAN 29 bit, 250 kbit/s', 10: 'SAE J1939',
}

export class NegativeResponse extends Error {
  constructor(public nrc: number, public service: number) {
    super(`NRC ${nrc.toString(16).toUpperCase().padStart(2, '0')}`)
  }
}

export const NRC: Record<number, { ro: string; en: string }> = {
  0x10: { ro: 'respins de modul', en: 'rejected by the module' },
  0x11: { ro: 'serviciu neacceptat', en: 'service not supported' },
  0x12: { ro: 'funcție neacceptată', en: 'function not supported' },
  0x13: { ro: 'lungime greșită', en: 'wrong length' },
  0x21: { ro: 'modul ocupat, încearcă din nou', en: 'module busy, try again' },
  0x22: { ro: 'condiții neîndeplinite', en: 'conditions not met' },
  0x31: { ro: 'în afara domeniului', en: 'out of range' },
  0x33: { ro: 'acces protejat', en: 'access is protected' },
  0x7e: { ro: 'funcție indisponibilă în sesiunea curentă', en: 'function not available in this session' },
  0x7f: { ro: 'serviciu indisponibil în sesiunea curentă', en: 'service not available in this session' },
}

export const targetKey = (t: Target | null) => (t ? `${t.tx}${t.ext ? '/' + t.ext : ''}` : 'OBD')

export class Session {
  readonly link: ElmLink
  protocol = 0
  adapter!: AdapterInfo
  /** PIDs each module answers to, by response address. */
  supported = new Map<string, Set<number>>()
  engine = ''
  level: SafetyLevel = 'read'
  car: CarState = { speed: null, rpm: null, voltage: null }
  onAudit: (e: AuditEntry) => void = () => {}
  onStep: (step: string) => void = () => {}
  private target = ''
  private permits: Permit[] = []
  private busy: Promise<unknown> = Promise.resolve()

  constructor(private transport: Transport) {
    this.link = new ElmLink(transport)
  }

  get can() {
    return isCan(this.protocol)
  }
  get kind() {
    return this.transport.kind
  }
  get label() {
    return this.transport.label
  }
  set onLog(f: (e: LogEntry) => void) {
    this.link.onLog = f
  }

  /** Keeps header changes and their request together, so parallel callers never mix targets. */
  private lock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.busy.then(fn, fn)
    this.busy = run.catch(() => {})
    return run
  }

  private at(cmd: string, timeout = 2000) {
    const v = assess(cmd, this.level, this.car)
    if (!v.allow) return Promise.reject(new GuardError(v, cmd))
    return this.link.send(cmd, timeout)
  }

  private async atOk(cmd: string) {
    try {
      const r = (await this.at(cmd)).join('').toUpperCase()
      return !r.includes('?') && !r.includes('ERR')
    } catch (e) {
      if (e instanceof ElmError && e.code === 'closed') throw e
      return false
    }
  }

  async connect() {
    this.onStep('port')
    await this.link.open()
    this.onStep('adapter')
    await this.initAdapter()
    this.onStep('vehicle')
    await this.findProtocol()
    this.onStep('sensors')
    await this.discover()
  }

  private async initAdapter() {
    let id = ''
    for (let attempt = 0; attempt < 3 && !id; attempt++) {
      const lines = await this.at(attempt ? 'ATWS' : 'ATZ', 4000).catch((e) => {
        if (e instanceof ElmError && e.code === 'closed') throw e
        return [] as string[]
      })
      id = lines.find((l) => /ELM|OBD|STN|V\d/i.test(l)) ?? ''
    }
    await this.atOk('ATE0')
    if (!id) id = (await this.at('ATI').catch(() => [] as string[])).find((l) => /[A-Z]{3}/i.test(l) && !l.includes('?')) ?? ''
    if (!id) throw new ElmError('no-adapter')
    for (const c of ['ATL0', 'ATS0', 'ATH1', 'ATCAF1', 'ATAT1']) await this.atOk(c)
    const longMessages = await this.atOk('ATAL')
    const sti = await this.link.send('STI', 1000).catch(() => ['?'])
    const stn = /STN/i.test(sti.join(''))
    const start = performance.now()
    const voltage = await this.readVoltage()
    const latency = Math.round(performance.now() - start)
    this.adapter = {
      id: stn ? sti[0] : id, stn, voltage: voltage !== null, flowControl: false, extended: false, longMessages,
      copy: /v?1\.5/i.test(id) && !stn, latency,
    }
  }

  async readVoltage() {
    try {
      const m = (await this.at('ATRV', 1500)).join(' ').match(/(\d{1,2}\.\d)/)
      const v = m ? Number(m[1]) : null
      this.car.voltage = v !== null && v > 5 && v < 32 ? v : null
    } catch (e) {
      if (e instanceof ElmError && e.code === 'closed') throw e
      this.car.voltage = null
    }
    return this.car.voltage
  }

  private async findProtocol() {
    const attempt = async (setup: string, timeout: number) => {
      await this.atOk(setup)
      const lines = checkBusLines(await this.at('0100', timeout))
      const dpn = (await this.at('ATDPN')).join('').replace(/^A/i, '').trim()
      const n = parseInt(dpn.slice(-1), 16)
      if (!n) throw new ElmError('no-vehicle')
      this.protocol = n
      const msgs = parseLines(lines, n)
      if (!msgs.some((m) => m.data[0] === 0x41)) throw new ElmError('no-vehicle')
    }
    let last: unknown
    // Some copies fail at automatic search but work when the protocol is set by hand.
    for (const [setup, timeout] of [['ATSP0', 15000], ['ATTP6', 4000], ['ATTP8', 4000], ['ATTP7', 4000], ['ATTP9', 4000], ['ATTP5', 6000], ['ATTP4', 9000], ['ATTP3', 9000], ['ATTP1', 4000], ['ATTP2', 4000]] as const) {
      try {
        await attempt(setup, timeout)
        if (this.can) {
          this.adapter.flowControl = await this.atOk(is29(this.protocol) ? 'ATFCSH18DA10F1' : 'ATFCSH7E0')
          this.adapter.extended = (await this.atOk('ATCEA12')) && (await this.atOk('ATCEA'))
        }
        this.target = ''
        return
      } catch (e) {
        if (e instanceof ElmError && e.code === 'closed') throw e
        last = e
      }
    }
    throw last instanceof ElmError && last.code === 'timeout' ? last : new ElmError('no-vehicle')
  }

  private async discover() {
    for (let base = 0; base < 0xe0; base += 0x20) {
      let more = false
      const msgs = await this.request(null, '01' + toHex([base])).catch((e) => {
        if (e instanceof ElmError && e.code === 'closed') throw e
        return [] as Message[]
      })
      for (const m of msgs) {
        if (m.data[0] !== 0x41 || m.data[1] !== base || m.data.length < 6) continue
        const set = this.supported.get(m.src) ?? new Set<number>()
        for (let i = 0; i < 32; i++) if (m.data[2 + (i >> 3)] & (0x80 >> i % 8)) set.add(base + i + 1)
        if (m.data[5] & 1) more = true
        this.supported.set(m.src, set)
      }
      if (!more) break
    }
    this.engine = [...this.supported].sort((a, b) => b[1].size - a[1].size)[0]?.[0] ?? ''
  }

  hasPid(pid: number) {
    return [...this.supported.values()].some((s) => s.has(pid))
  }

  private async select(t: Target | null) {
    const key = targetKey(t) + (t?.rx ?? '')
    if (this.target === key || !this.can) return
    this.target = ''
    const wide = is29(this.protocol)
    if (!t) {
      await this.atOk('ATCEA')
      if (wide) await this.atOk('ATCP18')
      await this.at(wide ? 'ATSHDB33F1' : 'ATSH7DF')
      await this.atOk('ATFCSM0')
      await this.atOk('ATCRA')
      await this.atOk('ATAR')
    } else {
      if (wide !== t.tx.length > 3) throw new ElmError('unsupported', 'address size')
      if (wide) {
        await this.atOk('ATCP' + t.tx.slice(0, 2))
        await this.at('ATSH' + t.tx.slice(2))
      } else await this.at('ATSH' + t.tx)
      if (t.ext) {
        if (!(await this.atOk('ATCEA' + t.ext))) throw new ElmError('unsupported', 'extended address')
      } else if (this.adapter.extended) await this.atOk('ATCEA')
      // A question to several modules leaves flow control to the adapter, which replies to whichever one answers.
      if (t.tx === '7DF' || t.tx.startsWith('18DB')) await this.atOk('ATFCSM0')
      else if (this.adapter.flowControl) {
        await this.atOk('ATFCSH' + t.tx)
        await this.atOk('ATFCSD' + (t.ext ?? '') + '300000')
        await this.atOk('ATFCSM1')
      }
      if (!(await this.atOk('ATCRA' + t.rx))) {
        // Older copies only know the filter and mask pair.
        const filter = await this.atOk('ATCF' + t.rx.replaceAll('X', '0'))
        if (!filter || !(await this.atOk('ATCM' + (wide ? '1' : '7') + t.rx.slice(1).replace(/[^X]/g, 'F').replaceAll('X', '0')))) throw new ElmError('unsupported', 'receive filter')
      }
    }
    this.target = key
  }

  check(cmd: string): Verdict {
    return assess(cmd, this.level, this.car)
  }

  /** Creates a single-use permission after the driver confirmed one exact command. */
  permit(cmd: string, target: Target | null) {
    this.permits = this.permits.filter((p) => p.expires > Date.now())
    this.permits.push({ command: normalize(cmd), target: targetKey(target), expires: Date.now() + 30_000 })
  }

  private async refreshCar() {
    const read = async (pid: string) => {
      const m = (await this.raw(null, pid).catch(() => [] as Message[])).find((x) => x.data[0] === 0x41)
      return m ? m.data.slice(2) : null
    }
    const s = await read('010D')
    const r = await read('010C')
    this.car.speed = s ? s[0] : null
    this.car.rpm = r ? (r[0] * 256 + r[1]) / 4 : null
    await this.readVoltage()
  }

  /** Sends one diagnostic request and returns complete messages. All requests pass the guard here. */
  request(target: Target | null, cmd: string, timeout = 5000): Promise<Message[]> {
    return this.lock(async () => {
      const text = normalize(cmd)
      const { risk } = classify(text)
      const guarded = risk !== 'read' && risk !== 'session' && risk !== 'forbidden'
      let before: string | undefined
      if (guarded) {
        const early = assess(text, this.level, { speed: 0, rpm: 0, voltage: 14 })
        if (!early.allow) throw new GuardError(early, text)
        // The car may have started moving since the dialog opened, so state is read again right here.
        await this.refreshCar()
      }
      const verdict = assess(text, this.level, this.car)
      if (!verdict.allow) throw new GuardError(verdict, text)
      if (verdict.confirm) {
        const i = this.permits.findIndex((p) => p.command === text && p.target === targetKey(target) && p.expires > Date.now())
        if (i < 0) throw new GuardError({ ...verdict, allow: false }, text)
        this.permits.splice(i, 1)
      }
      if (risk === 'write') {
        const read = text.startsWith('2E') ? '22' + text.slice(2, 6) : '21' + text.slice(2, 4)
        const old = await this.raw(target, read)
        const hit = old.find((m) => m.data[0] === parseInt(read.slice(0, 2), 16) + 0x40)
        if (!hit) throw new ElmError('no-data', 'backup')
        before = toHex(hit.data.slice(read.length / 2))
        if (before.length !== text.length - read.length) throw new GuardError({ ...verdict, allow: false, reason: 'malformed' }, text)
      }
      const log = (result: string) => {
        if (guarded) this.onAudit({ t: Date.now(), command: text, target: targetKey(target), risk, result, before })
      }
      try {
        const res = await this.raw(target, text, timeout)
        const neg = res.find((m) => m.data[0] === 0x7f)
        log(neg && res.length === 1 ? `NRC ${toHex([neg.data[2]])}` : 'OK')
        return res
      } catch (e) {
        log((e as Error).message)
        throw e
      }
    })
  }

  private async raw(target: Target | null, cmd: string, timeout = 5000) {
    await this.select(target)
    const lines = checkBusLines(await this.link.send(cmd, timeout))
    const all = parseLines(lines, this.protocol, !!target?.ext)
    // 7F xx 78 means "still working"; the real answer follows it.
    const final = all.filter((m) => !(m.data[0] === 0x7f && m.data[2] === 0x78))
    if (!final.length) throw new ElmError('no-data')
    return final
  }

  /** Request to one module that must answer positively. Returns the bytes after the echoed service. */
  async query(target: Target, cmd: string) {
    const service = parseInt(normalize(cmd).slice(0, 2), 16)
    const res = await this.request(target, cmd)
    const ok = res.find((m) => m.data[0] === service + 0x40)
    if (ok) return ok.data
    const neg = res.find((m) => m.data[0] === 0x7f)
    if (neg) throw new NegativeResponse(neg.data[2], service)
    throw new ElmError('no-data')
  }

  /** Reads up to six standard PIDs at once and returns raw bytes for each. */
  async readPids(pids: number[]): Promise<Map<number, number[]>> {
    const out = new Map<number, number[]>()
    const cmd = '01' + toHex(pids)
    const len = pids.reduce((a, p) => a + 1 + (PID_LEN.get(p) ?? 1), 1)
    // Telling the adapter how many replies to expect removes its waiting time.
    const single = this.can && this.supported.size === 1 && len <= 7
    const msgs = await this.request(null, single ? cmd + '1' : cmd, 3000)
    msgs.sort((a, b) => Number(b.src === this.engine) - Number(a.src === this.engine))
    for (const m of msgs) {
      if (m.data[0] !== 0x41) continue
      let i = 1
      while (i < m.data.length) {
        const pid = m.data[i]
        if (!pids.includes(pid)) break
        const n = pids.length === 1 ? m.data.length - i - 1 : (PID_LEN.get(pid) ?? 1)
        if (i + 1 + n > m.data.length) break
        if (!out.has(pid)) out.set(pid, m.data.slice(i + 1, i + 1 + n))
        i += 1 + n
      }
    }
    return out
  }

  async readVin() {
    const msgs = await this.request(null, '0902', 8000).catch(() => [] as Message[])
    const vin = parseText(msgs, 2, this.can).replace(/[^A-HJ-NPR-Z0-9]/g, '')
    return vin.length >= 17 ? vin.slice(-17) : ''
  }

  async readInfo() {
    const text = async (pid: number) => parseText(await this.request(null, '09' + toHex([pid]), 8000).catch(() => [] as Message[]), pid, this.can)
    return { calibration: await text(4), ecuName: await text(10) }
  }

  async readReadiness(): Promise<Readiness | null> {
    const msgs = await this.request(null, '0101').catch((e) => {
      if (e instanceof ElmError && e.code === 'closed') throw e
      return [] as Message[]
    })
    const m = msgs.filter((x) => x.data[0] === 0x41 && x.data.length >= 6).sort((a, b) => Number(b.src === this.engine) - Number(a.src === this.engine))[0]
    return m ? parseReadiness(m.data.slice(2)) : null
  }

  /** Reads stored, pending and permanent codes. `failed` lists lists the car did not answer. */
  async readDtcs() {
    const modules = new Map<string, Dtc[]>()
    const failed: string[] = []
    for (const svc of ['03', '07', '0A']) {
      try {
        const msgs = await this.request(null, svc, 8000)
        const found = parseObdDtcs(msgs, this.can)
        if (!found.size) failed.push(svc)
        for (const [src, list] of found) modules.set(src, [...(modules.get(src) ?? []), ...list])
      } catch (e) {
        if (e instanceof ElmError && e.code === 'closed') throw e
        // "No data" to 03/07 on older buses means an empty list; anything else is a failed read.
        if (!(e instanceof ElmError && e.code === 'no-data' && !this.can && svc !== '0A')) failed.push(svc)
      }
    }
    return { modules, failed }
  }

  async readFreezeFrame(): Promise<FreezeFrame | null> {
    const get = async (pid: number) => {
      const msgs = await this.request(null, '02' + toHex([pid]) + '00').catch(() => [] as Message[])
      return msgs.find((m) => m.data[0] === 0x42 && m.data[1] === pid)?.data.slice(3) ?? null
    }
    const head = await get(2)
    if (!head || head.length < 2 || (!head[0] && !head[1])) return null
    const values: FreezeFrame['values'] = []
    for (const id of ['rpm', 'speed', 'load', 'coolant', 'iat', 'map', 'maf', 'throttle', 'stft1', 'ltft1', 'timing', 'rail', 'runtime', 'ecuVoltage']) {
      const s = getSignal(id)
      if (s?.source.kind !== 'pid' || !this.hasPid(s.source.pid)) continue
      const b = await get(s.source.pid)
      const v = b && b.length >= s.source.len ? s.source.decode(b) : null
      if (v !== null) values.push({ id, value: v })
    }
    return { code: dtcFromBytes(head[0], head[1]), values }
  }

  /** Mode 06 results, CAN only: older buses use a layout without standard limits. */
  async readMonitorTests(): Promise<MonitorTest[]> {
    if (!this.can) return []
    const out: MonitorTest[] = []
    const mids: number[] = []
    for (let base = 0; base < 0xe0; base += 0x20) {
      const m = (await this.request(null, '06' + toHex([base])).catch(() => [] as Message[])).find((x) => x.data[0] === 0x46)
      if (!m || m.data.length < 6) break
      for (let i = 0; i < 31; i++) if (m.data[2 + (i >> 3)] & (0x80 >> i % 8)) mids.push(base + i + 1)
      if (!(m.data[5] & 1)) break
    }
    for (const mid of mids) {
      const m = (await this.request(null, '06' + toHex([mid])).catch(() => [] as Message[])).find((x) => x.data[0] === 0x46)
      if (!m) continue
      for (let i = 1; i + 8 < m.data.length; i += 9) {
        const d = m.data.slice(i, i + 9)
        // Unit codes from 0x80 up hold signed numbers.
        const num = (a: number, b: number) => (d[2] >= 0x80 && a > 127 ? a * 256 + b - 65536 : a * 256 + b)
        const [value, min, max] = [num(d[3], d[4]), num(d[5], d[6]), num(d[7], d[8])]
        out.push({ mid: d[0], tid: d[1], value, min, max, pass: value >= min && value <= max })
      }
    }
    return out
  }

  static clearCommand(mod: ModuleInfo | null) {
    return !mod ? '04' : mod.dtcSupport === 'kwp' ? '14FF00' : '14FFFFFF'
  }

  async clearDtcs(mod: ModuleInfo | null = null) {
    const res = await this.request(mod?.target ?? null, Session.clearCommand(mod), 8000)
    const neg = res.find((m) => m.data[0] === 0x7f)
    if (neg && !res.some((m) => m.data[0] === (mod ? 0x54 : 0x44))) throw new NegativeResponse(neg.data[2], mod ? 0x14 : 0x04)
  }

  /** Finds modules that answer a harmless "tester present", then reads identity and codes from each. */
  async scanModules(onProgress: (done: number, total: number, found: ModuleInfo[]) => void, signal: AbortSignal): Promise<ModuleInfo[]> {
    if (!this.can) throw new ElmError('unsupported', 'module scan needs CAN')
    await this.lock(() => this.refreshCar())
    if ((this.car.speed ?? 0) > 0) throw new GuardError({ allow: false, confirm: false, risk: 'session', reason: 'moving' }, 'scan')
    const found: ModuleInfo[] = []
    const wide = is29(this.protocol)
    const list = wide
      ? Array.from({ length: 256 }, (_, i) => i).filter((i) => i !== 0xf1).map((i) => `18DA${toHex([i])}F1`)
      : Array.from({ length: 0xf0 }, (_, i) => (0x700 + i).toString(16).toUpperCase()).filter((id) => id !== '7DF')
    const heard = new Set<string>()
    let done = 0
    for (const tx of list) {
      if (signal.aborted) break
      if (!heard.has(tx)) {
        const rx = await this.probe(tx, wide)
        if (rx) {
          heard.add(rx)
          const mod: ModuleInfo = { target: { tx, rx }, ident: {}, dtcs: [], dtcSupport: 'none' }
          await this.identify(mod)
          found.push(mod)
        }
      }
      onProgress(++done, list.length, [...found])
    }
    return found
  }

  private probe(tx: string, wide: boolean) {
    return this.lock(async () => {
      this.target = ''
      if (this.adapter.extended) await this.atOk('ATCEA')
      if (wide) {
        await this.atOk('ATCP18')
        await this.at('ATSH' + tx.slice(2))
        await this.atOk('ATCRA18DAF1' + tx.slice(4, 6))
      } else {
        await this.at('ATSH' + tx)
        if (!(await this.atOk('ATCRA7XX'))) {
          await this.atOk('ATCF700')
          await this.atOk('ATCM700')
        }
      }
      try {
        const msgs = parseLines(checkBusLines(await this.link.send('3E00', 1500)), this.protocol)
        return msgs.find((m) => m.src !== tx && (m.data[0] === 0x7e || (m.data[0] === 0x7f && m.data[1] === 0x3e)))?.src ?? null
      } catch (e) {
        if (e instanceof ElmError && e.code === 'closed') throw e
        return null
      }
    })
  }

  async identify(mod: ModuleInfo) {
    const ascii = (b: number[]) => b.filter((c) => c >= 32 && c < 127).map((c) => String.fromCharCode(c)).join('').trim()
    for (const [key, did] of [['name', 'F197'], ['part', 'F187'], ['software', 'F188'], ['swVersion', 'F189'], ['hardware', 'F191'], ['supplier', 'F18A']]) {
      try {
        const bytes = (await this.query(mod.target, '22' + did)).slice(3)
        const text = ascii(bytes)
        if (bytes.length) mod.ident[key] = text.length >= bytes.length * 0.6 ? text : toHex(bytes)
      } catch (e) {
        if (e instanceof ElmError && e.code === 'closed') throw e
      }
    }
    await this.readModuleDtcs(mod)
  }

  async readModuleDtcs(mod: ModuleInfo) {
    try {
      mod.dtcs = parseUdsDtcs(await this.query(mod.target, '1902FF'))
      mod.dtcSupport = 'uds'
    } catch (e) {
      if (e instanceof ElmError && e.code === 'closed') throw e
      try {
        mod.dtcs = parseKwpDtcs(await this.query(mod.target, '1800FF00'))
        mod.dtcSupport = 'kwp'
      } catch (e2) {
        if (e2 instanceof ElmError && e2.code === 'closed') throw e2
        mod.dtcSupport = 'none'
      }
    }
  }

  /** Listens to bus traffic without acknowledging it. Resolves to a stop function. */
  async sniff(onLine: (line: string) => void) {
    if (!this.can) throw new ElmError('unsupported', 'bus monitor needs CAN')
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    await new Promise<void>((ready) => void this.lock(async () => { ready(); await held }))
    this.target = ''
    await this.atOk('ATCAF0')
    await this.atOk('ATCRA')
    const stop = this.link.monitor('ATMA', onLine)
    return async () => {
      try {
        await stop()
        await this.atOk('ATCAF1')
      } finally {
        release()
      }
    }
  }

  /** Free-form console input. Adapter commands and requests share the same guard. */
  async console(cmd: string, target: Target | null): Promise<string[]> {
    const text = normalize(cmd)
    if (/^(AT|ST)/.test(text)) {
      if (/^(ATMA|STMA|STM)$/.test(text)) throw new GuardError({ allow: false, confirm: false, risk: 'read', reason: 'adapter-config' }, text)
      return this.lock(async () => {
        const lines = await this.at(text)
        // Anything may have changed, so the known-good setup is applied again before the next request.
        this.target = ''
        for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATCAF1']) await this.atOk(c)
        if (/^AT(Z|WS|D|PC|SP|TP)/.test(text)) await this.atOk('ATSP' + this.protocol.toString(16).toUpperCase())
        return lines
      })
    }
    return (await this.request(target, text)).map((m) => `${m.src}  ${toHex(m.data).replace(/(..)(?=.)/g, '$1 ')}`)
  }

  close() {
    return this.link.close()
  }
}

/** Builds the module address used by a vehicle profile entry. */
export function profileTarget(c: { h: string; r?: string; x?: string; p?: string; t?: string }): Target {
  if (c.h.length <= 3) {
    const tx = c.h.toUpperCase()
    // 7DF asks every module; without a given reply address the engine is the one meant.
    const rx = c.r ?? (tx === '7DF' ? '7E8' : c.x && tx === '6F1' ? '6' + c.x : (parseInt(tx, 16) + 8).toString(16))
    return { tx, rx: rx.toUpperCase().padStart(3, '0'), ext: c.x?.toUpperCase() }
  }
  const pri = c.p ?? '18'
  const tst = c.t ?? 'F1'
  const r = c.r ?? ''
  if (pri === '18' && /^DB/i.test(c.h)) return { tx: ('18' + c.h + tst).toUpperCase(), rx: '18DA' + tst + (r.slice(-2) || 'XX').toUpperCase(), ext: c.x?.toUpperCase() }
  const rx = r.length === 8 ? r : r.length === 6 ? pri + r : pri + c.h.slice(0, 2) + tst + (r || c.h.slice(2, 4))
  return { tx: (pri + c.h + tst).toUpperCase(), rx: rx.toUpperCase(), ext: c.x?.toUpperCase() }
}

export { fromHex }
