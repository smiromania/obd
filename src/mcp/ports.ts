import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import tty from 'node:tty'
import type { Transport } from '../core/transport'

abstract class NodeTransport implements Transport {
  abstract readonly kind: 'bridge' | 'serial'
  abstract readonly label: string
  onData: (t: string) => void = () => {}
  onClose: (r?: string) => void = () => {}
  protected closing = false
  protected ended = false
  protected end = (why?: string) => {
    if (this.closing || this.ended) return
    this.ended = true
    this.onClose(why)
  }
  abstract open(): Promise<void>
  abstract write(t: string): Promise<void>
  abstract close(): Promise<void>
}

/** Wi-Fi adapters talk plain TCP. */
export class TcpTransport extends NodeTransport {
  readonly kind = 'bridge'
  readonly label: string
  private socket?: net.Socket
  constructor(private host: string, private port: number) {
    super()
    this.label = `${host}:${port}`
  }
  open() {
    return new Promise<void>((resolve, reject) => {
      const s = (this.socket = net.connect({ host: this.host, port: this.port }))
      s.setNoDelay(true)
      const timer = setTimeout(() => s.destroy(new Error(`No answer from ${this.label}`)), 8000)
      s.once('connect', () => { clearTimeout(timer); resolve() })
      s.on('error', (e) => { clearTimeout(timer); reject(e); this.end(e.message) })
      s.on('close', () => this.end('adapter closed'))
      s.on('data', (d) => this.onData(d.toString('latin1')))
    })
  }
  async write(t: string) {
    if (!this.socket?.writable) throw new Error('closed')
    this.socket.write(t, 'latin1')
  }
  async close() {
    this.closing = true
    this.socket?.destroy()
  }
}

/** USB and paired Bluetooth adapters on macOS and Linux, where a port is a file. */
export class TtyTransport extends NodeTransport {
  readonly kind = 'serial'
  readonly label: string
  private input?: tty.ReadStream
  private fd = -1
  constructor(private path: string, private baud: number) {
    super()
    this.label = path
  }
  async open() {
    this.fd = fs.openSync(this.path, fs.constants.O_RDWR | fs.constants.O_NOCTTY | fs.constants.O_NONBLOCK)
    const set = spawnSync('stty', [String(this.baud), 'raw', '-echo', 'clocal'], { stdio: [this.fd, 'ignore', 'pipe'] })
    if (set.status !== 0) {
      fs.closeSync(this.fd)
      throw new Error(`Port ${this.path} could not be set up: ${set.stderr}`)
    }
    this.input = new tty.ReadStream(this.fd)
    this.input.on('data', (d) => this.onData(d.toString('latin1')))
    this.input.on('error', (e) => this.end(e.message))
    this.input.on('close', () => this.end('port closed'))
  }
  async write(t: string) {
    if (!this.input || this.input.destroyed) throw new Error('closed')
    fs.writeSync(this.fd, t, null, 'latin1')
  }
  async close() {
    this.closing = true
    this.input?.destroy()
  }
}
