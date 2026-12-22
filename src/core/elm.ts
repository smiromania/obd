import type { Transport } from './transport'

export class ElmError extends Error {
  constructor(public code: 'timeout' | 'closed' | 'no-data' | 'bus' | 'unsupported' | 'no-vehicle' | 'no-adapter' | 'overflow', detail = '') {
    super(detail ? `${code}: ${detail}` : code)
  }
}

export interface LogEntry {
  t: number
  dir: 'tx' | 'rx' | 'note'
  text: string
}

interface Job {
  cmd: string
  timeout: number
  resolve: (lines: string[]) => void
  reject: (e: Error) => void
}

/** Serialises commands to an ELM327-compatible adapter. One command in flight, ended by the '>' prompt. */
export class ElmLink {
  private buffer = ''
  private queue: Job[] = []
  private current?: Job
  private timer?: ReturnType<typeof setTimeout>
  private resync = false
  private closed = false
  private lineSink?: (line: string) => void
  onLog: (e: LogEntry) => void = () => {}
  onClose: (reason?: string) => void = () => {}

  constructor(private transport: Transport) {
    transport.onData = (t) => this.receive(t)
    transport.onClose = (r) => this.shutdown(r)
  }

  open() {
    return this.transport.open()
  }

  async close() {
    this.shutdown(undefined, true)
    await this.transport.close()
  }

  private shutdown(reason?: string, silent = false) {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.timer)
    const jobs = [this.current, ...this.queue].filter(Boolean) as Job[]
    this.current = undefined
    this.queue = []
    jobs.forEach((j) => j.reject(new ElmError('closed')))
    if (!silent) this.onClose(reason)
  }

  send(cmd: string, timeout = 3000): Promise<string[]> {
    if (this.closed) return Promise.reject(new ElmError('closed'))
    return new Promise((resolve, reject) => {
      this.queue.push({ cmd, timeout, resolve, reject })
      this.next()
    })
  }

  /** Streams lines (bus monitor) until stop() is called. */
  monitor(cmd: string, onLine: (line: string) => void) {
    this.lineSink = onLine
    const done = this.send(cmd, 24 * 3600e3).finally(() => (this.lineSink = undefined))
    done.catch(() => {})
    return async () => {
      await this.transport.write('\r')
      await done.catch(() => {})
    }
  }

  private next() {
    if (this.current || this.resync || !this.queue.length || this.closed) return
    const job = (this.current = this.queue.shift()!)
    this.buffer = ''
    this.onLog({ t: Date.now(), dir: 'tx', text: job.cmd })
    this.timer = setTimeout(() => this.expire(job), job.timeout)
    this.transport.write(job.cmd + '\r').catch(() => {
      if (this.current === job) this.shutdown('write failed')
    })
  }

  private expire(job: Job) {
    if (this.current !== job) return
    this.current = undefined
    this.resync = true
    this.onLog({ t: Date.now(), dir: 'note', text: 'timeout' })
    job.reject(new ElmError('timeout', job.cmd))
    // A bare CR interrupts the adapter; late output is discarded until its prompt arrives.
    this.transport.write('\r').catch(() => {})
    this.timer = setTimeout(() => this.release(), 700)
  }

  private release() {
    clearTimeout(this.timer)
    this.resync = false
    this.buffer = ''
    this.next()
  }

  private receive(text: string) {
    this.buffer += text.replaceAll('\0', '')
    if (this.resync) {
      // The late answer and the interrupt can each bring a prompt, so wait for silence after the last one.
      if (this.buffer.includes('>')) {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => this.release(), 120)
      }
      return
    }
    if (!this.current) {
      this.buffer = ''
      return
    }
    if (this.lineSink) {
      const parts = this.buffer.split(/[\r\n]+/)
      this.buffer = parts.pop() ?? ''
      parts.filter(Boolean).forEach((l) => this.lineSink?.(l.trim()))
    }
    const end = this.buffer.indexOf('>')
    if (end < 0) return
    const job = this.current
    const lines = this.buffer
      .slice(0, end)
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter((l) => l && l.replace(/\s/g, '').toUpperCase() !== job.cmd.replace(/\s/g, '').toUpperCase())
    this.buffer = ''
    clearTimeout(this.timer)
    this.current = undefined
    this.onLog({ t: Date.now(), dir: 'rx', text: lines.join(' | ') || 'OK' })
    job.resolve(lines)
    this.next()
  }
}

export function checkBusLines(lines: string[]): string[] {
  const clean = lines
    .map((l) => l.replace(/^SEARCHING\.*/i, '').replace(/^BUS INIT: ?\.*(OK)?/i, '').trim())
    .filter(Boolean)
  const text = clean.join(' ').toUpperCase()
  const hasHex = clean.some((l) => /^[0-9A-F\s]{4,}$/i.test(l))
  if (/UNABLE TO CONNECT/.test(text)) throw new ElmError('no-vehicle')
  if (/BUFFER FULL/.test(text)) throw new ElmError('overflow')
  if (!hasHex) {
    if (/NO DATA/.test(text) || !text) throw new ElmError('no-data')
    if (text === '?') throw new ElmError('unsupported')
    throw new ElmError('bus', text.slice(0, 60))
  }
  return clean.filter((l) => /^[0-9A-F\s]+$/i.test(l))
}
