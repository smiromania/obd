export type TransportKind = 'serial' | 'bluetooth' | 'ble' | 'bridge' | 'sim'

export interface Transport {
  readonly kind: TransportKind
  readonly label: string
  open(): Promise<void>
  write(text: string): Promise<void>
  close(): Promise<void>
  onData: (text: string) => void
  onClose: (reason?: string) => void
}

const SPP = '00001101-0000-1000-8000-00805f9b34fb'

export const support = {
  serial: () => typeof navigator !== 'undefined' && 'serial' in navigator,
  ble: () => typeof navigator !== 'undefined' && 'bluetooth' in navigator,
  mobile: () => typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent),
}

abstract class Base implements Transport {
  abstract readonly kind: TransportKind
  abstract readonly label: string
  onData: (text: string) => void = () => {}
  onClose: (reason?: string) => void = () => {}
  abstract open(): Promise<void>
  abstract write(text: string): Promise<void>
  abstract close(): Promise<void>
}

/** USB cables and Bluetooth Classic (SPP) adapters, both through Web Serial. */
export class SerialTransport extends Base {
  readonly kind: 'serial' | 'bluetooth'
  readonly label: string
  private reader?: ReadableStreamDefaultReader<Uint8Array>
  private closing = false

  constructor(private port: SerialPort, private baud: number, bluetooth: boolean) {
    super()
    this.kind = bluetooth ? 'bluetooth' : 'serial'
    this.label = bluetooth ? 'Bluetooth SPP' : `USB ${baud}`
  }

  static async pick(bluetooth: boolean, baud: number) {
    const port = await navigator.serial.requestPort(
      bluetooth
        ? { filters: [{ bluetoothServiceClassId: SPP }], allowedBluetoothServiceClassIds: [SPP] }
        : {},
    )
    return new SerialTransport(port, baud, bluetooth)
  }

  clone = () => new SerialTransport(this.port, this.baud, this.kind === 'bluetooth')

  async open() {
    const options = { baudRate: this.baud, bufferSize: 4096 }
    try {
      await this.port.open(options)
    } catch (e) {
      // A cable that was pulled out and put back shows up as a new port with the same USB numbers.
      const id = this.port.getInfo?.() ?? {}
      const again = id.usbVendorId === undefined ? undefined : (await navigator.serial.getPorts()).find((p) => {
        const other = p.getInfo()
        return p !== this.port && other.usbVendorId === id.usbVendorId && other.usbProductId === id.usbProductId
      })
      if (!again) throw e
      await again.open(options)
      this.port = again
    }
    void this.pump()
  }

  private async pump() {
    const decoder = new TextDecoder('latin1')
    let reason: string | undefined
    try {
      while (this.port.readable && !this.closing) {
        this.reader = this.port.readable.getReader()
        try {
          for (;;) {
            const { value, done } = await this.reader.read()
            if (done) break
            if (value) this.onData(decoder.decode(value))
          }
        } finally {
          this.reader.releaseLock()
        }
      }
    } catch (e) {
      reason = String((e as Error).message ?? e)
    }
    if (!this.closing) {
      await this.port.close().catch(() => {})
      this.onClose(reason)
    }
  }

  async write(text: string) {
    if (!this.port.writable) throw new Error('port closed')
    const w = this.port.writable.getWriter()
    try {
      await w.write(new TextEncoder().encode(text))
    } finally {
      w.releaseLock()
    }
  }

  async close() {
    this.closing = true
    await this.reader?.cancel().catch(() => {})
    await new Promise((r) => setTimeout(r, 20))
    await this.port.close().catch(() => {})
  }
}

// Service UUIDs used by common BLE serial chips and OBD adapters.
const BLE_SERVICES: BluetoothServiceUUID[] = [
  0xfff0, 0xffe0, 0x18f0, 0xffe5, 0xae00, 0xae30, 0xabf0, 0xff12, 0xfee7,
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000fff0-0000-1000-8000-00805f9b34fb',
]

export class BleTransport extends Base {
  readonly kind = 'ble' as const
  readonly label: string
  private tx?: BluetoothRemoteGATTCharacteristic
  private rx?: BluetoothRemoteGATTCharacteristic
  private closing = false
  private chain: Promise<void> = Promise.resolve()

  constructor(private device: BluetoothDevice) {
    super()
    this.label = device.name || 'Bluetooth LE'
  }

  static async pick() {
    const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES })
    return new BleTransport(device)
  }

  clone = () => new BleTransport(this.device)

  private onValue = (e: Event) => {
    const v = (e.target as BluetoothRemoteGATTCharacteristic).value
    if (v) this.onData(new TextDecoder('latin1').decode(v))
  }

  private onDrop = () => {
    if (!this.closing) this.onClose('Bluetooth disconnected')
  }

  async open() {
    const gatt = await this.device.gatt!.connect()
    this.device.addEventListener('gattserverdisconnected', this.onDrop)
    // The browser throws when the device has none of the expected services.
    const services = await gatt.getPrimaryServices().catch((e: Error) => {
      if (e.name === 'NotFoundError') return []
      throw e
    })
    for (const s of services) {
      const chars = await s.getCharacteristics().catch(() => [])
      const rx = chars.find((c) => c.properties.notify || c.properties.indicate)
      const writable = chars.filter((c) => c.properties.write || c.properties.writeWithoutResponse)
      const tx = writable.find((c) => c !== rx) ?? writable[0]
      if (rx && tx) {
        this.rx = rx
        this.tx = tx
        break
      }
    }
    if (!this.rx || !this.tx) {
      this.closing = true
      gatt.disconnect()
      throw new Error('NO_SERIAL_SERVICE')
    }
    this.rx.addEventListener('characteristicvaluechanged', this.onValue)
    await this.rx.startNotifications()
  }

  write(text: string) {
    const bytes = new TextEncoder().encode(text)
    const job = async () => {
      for (let i = 0; i < bytes.length; i += 20) {
        const part = bytes.slice(i, i + 20)
        if (this.tx!.properties.writeWithoutResponse) await this.tx!.writeValueWithoutResponse(part)
        else await this.tx!.writeValueWithResponse(part)
      }
    }
    const next = this.chain.then(job)
    this.chain = next.catch(() => {})
    return next
  }

  async close() {
    this.closing = true
    this.rx?.removeEventListener('characteristicvaluechanged', this.onValue)
    this.device.removeEventListener('gattserverdisconnected', this.onDrop)
    this.device.gatt?.disconnect()
  }
}

/** Wi-Fi adapters, through the small local bridge served at /bridge.mjs. */
export class BridgeTransport extends Base {
  readonly kind = 'bridge' as const
  readonly label = 'Wi-Fi'
  private ws?: WebSocket
  private closing = false

  constructor(private url: string) {
    super()
  }

  open() {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.url)
      let opened = false
      this.ws = ws
      ws.binaryType = 'arraybuffer'
      ws.onopen = () => {
        opened = true
        resolve()
      }
      ws.onerror = () => reject(new Error('BRIDGE_UNREACHABLE'))
      ws.onmessage = (e) =>
        this.onData(typeof e.data === 'string' ? e.data : new TextDecoder('latin1').decode(e.data as ArrayBuffer))
      ws.onclose = () => {
        if (!opened) reject(new Error('BRIDGE_UNREACHABLE'))
        else if (!this.closing) this.onClose('bridge closed')
      }
    })
  }

  async write(text: string) {
    if (this.ws?.readyState !== WebSocket.OPEN) throw new Error('port closed')
    this.ws.send(text)
  }

  async close() {
    this.closing = true
    this.ws?.close()
  }
}
