import type { Transport } from '../../src/core/transport'

// A stand-in for an ELM327 on a real bus, written from the ELM327 datasheet and ISO 15765-2, 14230-2, 9141-2 and SAE J1850.
// It shares no code with the app or its demo cars, so a mistake in one does not hide in the other.

export interface Ecu {
  /** Physical request id and response id: 11 or 29 bit on CAN, one-byte address on older buses. */
  tx: string
  rx: string
  ext?: string
  functional?: boolean
  /** Shared address this module also listens to. */
  group?: string
  answer: (request: string) => string | string[] | null
}
export interface Quirks {
  id?: string
  stn?: string
  /** Bytes per chunk, as BLE notifications split answers. */
  chunk?: number
  echo?: 'stuck'
  lineFeeds?: 'stuck'
  spaces?: 'stuck'
  nulls?: boolean
  unsupported?: RegExp
  autoSearchFails?: boolean
  /** Swallows the prompt of every n-th answer. */
  losePrompt?: number
  /** Drops one consecutive frame of every n-th long answer. */
  loseFrame?: number
  dropAfter?: number
  ignition?: 'off'
  noVoltage?: boolean
  slowFirst?: boolean
  delay?: number
  busError?: number
  lowercase?: boolean
}

const bytes = (h: string) => h.match(/../g) ?? []
const hex = (n: number, w = 2) => n.toString(16).toUpperCase().padStart(w, '0')

export class MockElm implements Transport {
  readonly kind = 'serial' as const
  readonly label = 'mock'
  onData: (t: string) => void = () => {}
  onClose: (r?: string) => void = () => {}
  readonly sent: string[] = []
  readonly requests: string[] = []
  opened = false
  private s = this.fresh()
  private n = 0
  private long = 0
  private locked = 0
  private answers = 0

  constructor(readonly protocol: number, private ecus: Ecu[], private q: Quirks = {}) {}

  private fresh() {
    return { echo: true, lf: true, spaces: true, headers: false, caf: true, sh: '', cp: '18', cra: '', cf: '', cm: '', cea: '', fcm: 0, fch: '', fcd: '', long: false, sp: 0 }
  }
  async open() {
    this.opened = true
  }
  async close() {
    this.opened = false
  }
  async write(text: string) {
    if (!this.opened) throw new Error('closed')
    for (const part of text.split('\r').slice(0, -1)) {
      const cmd = part.replace(/\s/g, '').toUpperCase()
      if (!cmd) {
        this.out([], '', 0)
        continue
      }
      this.sent.push(cmd)
      if (this.q.dropAfter && ++this.n >= this.q.dropAfter) {
        this.opened = false
        setTimeout(() => this.onClose('gone'), 0)
        return
      }
      this.out(this.run(cmd), cmd, this.q.delay ?? 0)
    }
  }

  private out(lines: string[], cmd: string, delay: number) {
    const s = this.s
    const eol = s.lf || this.q.lineFeeds ? '\r\n' : '\r'
    const echo = (s.echo || this.q.echo) && cmd ? cmd + '\r' : ''
    const lost = cmd && !cmd.startsWith('AT') && this.q.losePrompt && ++this.answers % this.q.losePrompt === 0
    let text = echo + lines.map((l) => l + eol).join('') + eol + (lost ? '' : '>')
    if (this.q.lowercase) text = text.toLowerCase()
    if (this.q.nulls) text = '\0' + text.replaceAll('\r', '\r\0')
    const size = this.q.chunk ?? text.length
    const parts = text.match(new RegExp(`[\\s\\S]{1,${Math.max(1, size)}}`, 'g')) ?? []
    const push = () => { for (const p of parts) if (this.opened) this.onData(p) }
    if (delay) setTimeout(push, delay)
    else setImmediate(push)
  }

  private run(cmd: string): string[] {
    const q = this.q
    if (cmd === 'STI') return [q.stn ?? '?']
    if (cmd.startsWith('ST')) return ['?']
    if (cmd.startsWith('AT')) return this.at(cmd.slice(2))
    return this.obd(cmd)
  }

  private at(a: string): string[] {
    const s = this.s
    if (this.q.unsupported?.test(a)) return ['?']
    const m = (re: RegExp) => a.match(re)
    let r: RegExpMatchArray | null
    if (a === 'Z' || a === 'WS' || a === 'D') {
      this.s = { ...this.fresh(), sp: a === 'D' ? s.sp : 0 }
      if (a !== 'D') this.locked = 0
      return a === 'D' ? ['OK'] : ['', this.q.id ?? 'ELM327 v2.1']
    }
    if (a === 'I') return [this.q.id ?? 'ELM327 v2.1']
    if (a === 'RV') return this.q.noVoltage ? ['?'] : ['12.6V']
    if (a === 'DPN') return [(s.sp ? '' : 'A') + hex(this.locked || s.sp, 1)]
    if ((r = m(/^E([01])$/))) s.echo = r[1] === '1'
    else if ((r = m(/^L([01])$/))) s.lf = r[1] === '1'
    else if ((r = m(/^S([01])$/))) s.spaces = r[1] === '1'
    else if ((r = m(/^H([01])$/))) s.headers = r[1] === '1'
    else if ((r = m(/^CAF([01])$/))) s.caf = r[1] === '1'
    else if (a === 'AL' || a === 'NL') s.long = a === 'AL'
    else if ((r = m(/^(?:SP|TP)A?([0-9A-C])$/))) {
      s.sp = parseInt(r[1], 16)
      this.locked = 0
    } else if ((r = m(/^SH([0-9A-F]{3}|[0-9A-F]{6}|[0-9A-F]{8})$/))) s.sh = r[1]
    else if ((r = m(/^CP([0-9A-F]{2})$/))) s.cp = r[1]
    else if ((r = m(/^CRA([0-9A-FX]{3}|[0-9A-FX]{8})?$/))) {
      s.cra = r[1] ?? ''
      s.cf = s.cm = ''
    } else if ((r = m(/^CF([0-9A-F]{3}|[0-9A-F]{8})$/))) s.cf = r[1]
    else if ((r = m(/^CM([0-9A-F]{3}|[0-9A-F]{8})$/))) s.cm = r[1]
    else if ((r = m(/^CEA([0-9A-F]{2})?$/))) s.cea = r[1] ?? ''
    else if ((r = m(/^FCSM([012])$/))) {
      if (r[1] === '1' && (!s.fch || !s.fcd)) return ['?']
      s.fcm = Number(r[1])
    } else if ((r = m(/^FCSH([0-9A-F]{3}|[0-9A-F]{8}|[0-9A-F]{6})$/))) s.fch = r[1].length === 6 ? s.cp + r[1] : r[1]
    else if ((r = m(/^FCSD((?:[0-9A-F]{2}){1,5})$/))) s.fcd = r[1]
    else if (!/^(AT[012]|AR|M0|ST[0-9A-F]{2}|PC)$/.test(a)) return ['?']
    return ['OK']
  }

  private obd(raw: string): string[] {
    if (!/^[0-9A-F]+$/.test(raw)) return ['?']
    const cmd = raw.length % 2 ? raw.slice(0, -1) : raw
    const limit = raw.length % 2 ? parseInt(raw.slice(-1), 16) : 99
    const s = this.s
    this.requests.push(cmd)
    const pre: string[] = []
    if (!this.locked) {
      if (this.q.ignition === 'off') return ['SEARCHING...', 'UNABLE TO CONNECT']
      if (s.sp && s.sp !== this.protocol) return [s.sp >= 6 ? 'CAN ERROR' : s.sp >= 3 ? 'BUS INIT: ...ERROR' : 'NO DATA']
      if (!s.sp && this.q.autoSearchFails) return ['SEARCHING...', 'UNABLE TO CONNECT']
      this.locked = this.protocol
      if (!s.sp) pre.push('SEARCHING...')
      else if (this.protocol >= 3 && this.protocol <= 5) pre.push('BUS INIT: ...OK')
    }
    if (this.q.busError && this.requests.length % this.q.busError === 0) return ['<RX ERROR']
    const lines = this.protocol >= 6 ? this.canBus(cmd) : this.oldBus(cmd)
    const some = lines.slice(0, limit)
    return [...pre, ...(some.length ? some : ['NO DATA'])]
  }

  private text(parts: string[]) {
    return parts.join(this.s.spaces || this.q.spaces ? ' ' : '')
  }

  private canBus(cmd: string): string[] {
    const s = this.s
    const wide = this.protocol === 7 || this.protocol === 9
    const size = bytes(cmd).length + (s.cea ? 1 : 0)
    // Without long messages a single frame holds at most seven bytes.
    if (size > 7 && !s.long) return ['?']
    const id = !s.sh ? (wide ? '18DB33F1' : '7DF') : wide ? (s.sh.length === 8 ? s.sh : s.cp + s.sh.padStart(6, '0')) : s.sh.slice(-3)
    const all = id === '7DF' || /^18DB33/.test(id)
    const out: string[] = []
    for (const e of this.ecus) {
      if ((all && !s.cra && !s.cm ? !e.functional : ![e.tx, e.group, ...(e.functional && all ? [id] : [])].includes(id)) || (e.ext ?? '') !== s.cea) continue
      if (!this.hears(e, id, wide)) continue
      const a = e.answer(cmd)
      for (const data of a === null ? [] : Array.isArray(a) ? a : [a]) out.push(...this.frames(e, data, wide))
    }
    return out
  }

  private hears(e: Ecu, id: string, wide: boolean) {
    const s = this.s
    const like = (f: string) => [...f].every((c, i) => c === 'X' || c === e.rx[i])
    if (s.cra) return s.cra.length === e.rx.length && like(s.cra)
    if (s.cm) return (parseInt(e.rx, 16) & parseInt(s.cm, 16)) >>> 0 === (parseInt(s.cf, 16) & parseInt(s.cm, 16)) >>> 0
    if (wide) return /^18DAF1/.test(e.rx)
    return id === '7DF' ? /^7E[89A-F]$/.test(e.rx) : /^7E[0-7]$/.test(id) ? parseInt(e.rx, 16) === parseInt(id, 16) + 8 : /^7E[89A-F]$/.test(e.rx)
  }

  private frames(e: Ecu, data: string, wide: boolean): string[] {
    const s = this.s
    const b = bytes(data)
    const room = e.ext ? 6 : 7
    const head = e.ext ? ['F1'] : []
    const pad = (f: string[]) => [...f, ...Array<string>(Math.max(0, 8 - f.length)).fill('AA')]
    const id = s.headers ? (wide && s.spaces ? bytes(e.rx) : [e.rx]) : []
    if (b.length <= room) return [this.text([...id, ...pad([...head, hex(b.length), ...b])])]
    const list = [pad([...head, '1' + hex(b.length, 3)[0], hex(b.length, 3).slice(1), ...b.slice(0, room - 1)])]
    // The car sends the rest only after a flow control frame that reaches the module that is talking.
    const usual = wide ? '18DA' + e.rx.slice(6, 8) + 'F1' : hex(parseInt(e.rx, 16) - 8, 3)
    const goes = s.fcm === 1 ? s.fch : wide || /^7E[89A-F]$/.test(e.rx) ? usual : s.sh
    const okData = e.ext ? s.fcm === 1 && s.fcd.startsWith(e.ext) && s.fcd.slice(2, 4) === '30' : s.fcm !== 1 || s.fcd.startsWith('30')
    if (goes === e.tx && okData) {
      const step = room
      for (let i = room - 1, n = 1; i < b.length; i += step, n++) list.push(pad([...head, hex(0x20 | n % 16), ...b.slice(i, i + step)]))
      if (this.q.loseFrame && ++this.long % this.q.loseFrame === 0 && list.length > 2) list.splice(1, 1)
    }
    return list.map((f) => this.text([...id, ...f]))
  }

  private oldBus(cmd: string): string[] {
    const p = this.protocol
    const out: string[] = []
    for (const e of this.ecus) {
      if (!e.functional) continue
      const a = e.answer(cmd)
      for (const data of a === null ? [] : Array.isArray(a) ? a : [a]) {
        const b = bytes(data)
        const head = p <= 2 ? [p === 1 ? '41' : '48', '6B', e.rx] : p === 3 ? ['48', '6B', e.rx] : [hex(0x80 | b.length), 'F1', e.rx]
        const whole = [...head, ...b]
        const sum = p <= 2 ? crc(whole) : hex(whole.reduce((n, x) => (n + parseInt(x, 16)) & 255, 0))
        out.push(this.text(this.s.headers ? [...whole, sum] : b))
      }
    }
    return out
  }
}

/** J1850 CRC-8. */
function crc(list: string[]) {
  let c = 0xff
  for (const x of list) {
    c ^= parseInt(x, 16)
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x1d) & 255 : (c << 1) & 255
  }
  return hex(c ^ 0xff)
}

const ascii = (s: string) => [...s].map((c) => hex(c.charCodeAt(0))).join('')

/** An engine computer that answers the legislated services, in the layout its protocol uses. */
export function engine(protocol: number, vin = 'WVWZZZ1KZAW000001', codes = ['0420', '0301', 'C100']): Ecu {
  const can = protocol >= 6
  const wide = protocol === 7 || protocol === 9
  const values: Record<number, string> = { 0x01: '83076500', 0x04: '66', 0x05: '7B', 0x0c: '1AF8', 0x0d: '32', 0x0f: '3C', 0x11: '33', 0x1c: '06', 0x21: '0010', 0x2f: 'A0', 0x42: '3778' }
  const pids = Object.keys(values).map(Number)
  const mask = (base: number) => {
    let n = 0n
    for (const p of pids) if (p > base && p <= base + 32) n |= 1n << BigInt(32 - (p - base))
    if (pids.some((p) => p > base + 32)) n |= 1n
    return n.toString(16).toUpperCase().padStart(8, '0')
  }
  let stored = codes
  const list = (svc: string, l: string[]) => {
    if (can) return svc + hex(l.length) + l.join('')
    const out: string[] = []
    for (let i = 0; i < Math.max(1, l.length); i += 3) out.push(svc + l.slice(i, i + 3).join('').padEnd(12, '0'))
    return out
  }
  return {
    tx: wide ? '18DA10F1' : '7E0', rx: can ? (wide ? '18DAF110' : '7E8') : protocol === 4 || protocol === 5 ? '11' : '10', functional: true,
    answer(r) {
      const svc = r.slice(0, 2)
      if (svc === '01') {
        const asked = bytes(r.slice(2)).map((x) => parseInt(x, 16))
        if (!can && asked.length > 1) return null
        const parts = asked.map((p) => (p % 32 === 0 ? hex(p) + mask(p) : values[p] ? hex(p) + values[p] : '')).filter(Boolean)
        return parts.length ? '41' + parts.join('') : null
      }
      if (svc === '03') return list('43', stored)
      if (svc === '07') return list('47', [])
      if (svc === '0A') return can ? list('4A', []) : null
      if (svc === '04') { stored = []; return '44' }
      if (r.startsWith('02')) return r.slice(2, 4) === '02' ? '420200' + (stored[0] ?? '0000') : values[parseInt(r.slice(2, 4), 16)] ? '42' + r.slice(2, 4) + '00' + values[parseInt(r.slice(2, 4), 16)] : null
      if (r === '0902') {
        if (can) return '490201' + ascii(vin)
        const v = '000000' + ascii(vin)
        return [1, 2, 3, 4, 5].map((n) => '4902' + hex(n) + v.slice((n - 1) * 8, n * 8))
      }
      return can && svc !== '06' && svc !== '09' ? '7F' + svc + '11' : null
    },
  }
}
