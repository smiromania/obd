import fs from 'node:fs'
import type { Page } from '@playwright/test'
import ts from 'typescript'
import type { Quirks } from '../tests/mock/adapter'

export interface Rig {
  protocol: number
  quirks?: Quirks
  /** GATT service offered by the BLE adapter. */
  service?: string | number
  /** One characteristic for both directions, as HM-10 modules have. */
  shared?: boolean
  noResponse?: boolean
  busy?: boolean
  cancel?: boolean
  usb?: boolean
}

/** Puts a mock adapter with a car behind the browser's own Web Serial and Web Bluetooth. */
export async function plug(page: Page, rig: Rig) {
  const mock = ts.transpileModule(fs.readFileSync('tests/mock/adapter.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText.replace(/^export /gm, '')
  const quirks = Object.entries(rig.quirks ?? {}).map(([k, v]) => `${k}: ${v instanceof RegExp ? String(v) : JSON.stringify(v)}`).join(', ')
  await page.addInitScript({ content: `(() => {
    if (!isSecureContext) return
    const setImmediate = (f) => setTimeout(f, 0)
    ${mock}
    const rig = ${JSON.stringify({ ...rig, quirks: undefined })}
    const quirks = { ${quirks} }
    const hw = window.hw = { sent: [], opens: 0, bauds: [], filters: [], biggest: 0, away: false, pull() {} }
    const make = () => {
      const elm = new MockElm(rig.protocol, [engine(rig.protocol)], quirks)
      const write = elm.write.bind(elm)
      elm.write = (t) => { hw.sent.push(...t.split('\\r').filter(Boolean)); return write(t) }
      return elm
    }
    const octets = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0))

    const newPort = () => {
      let elm
      const port = {
        readable: null, writable: null, gone: false,
        getInfo: () => rig.usb ? { usbVendorId: 0x1a86, usbProductId: 0x7523 } : {},
        async open({ baudRate }) {
          if (rig.busy) throw new DOMException('Failed to open serial port.', 'NetworkError')
          if (hw.away || port.gone) throw new DOMException('The device has been lost.', 'NetworkError')
          if (port.readable) throw new DOMException('already open', 'InvalidStateError')
          hw.opens++
          hw.bauds.push(baudRate)
          elm = make()
          await elm.open()
          let ctl
          port.readable = new ReadableStream({ start: (c) => void (ctl = c), cancel() { port.readable = null } })
          port.writable = new WritableStream({ write: (b) => elm.write(new TextDecoder().decode(b)) })
          elm.onData = (t) => { try { ctl.enqueue(octets(t)) } catch { /* cancelled */ } }
          hw.pull = () => { port.gone = !!rig.usb; elm.close(); port.readable = null; ctl.error(new DOMException('The device has been lost.', 'NetworkError')) }
          elm.onClose = hw.pull
        },
        async close() { port.readable = port.writable = null; await elm?.close() },
      }
      return port
    }
    let port = newPort()
    Object.defineProperty(navigator, 'serial', { value: {
      requestPort: async (o) => { hw.filters.push(o); if (rig.cancel) throw new DOMException('No port selected by the user.', 'NotFoundError'); return port },
      getPorts: async () => { if (port.gone && !hw.away) port = newPort(); return [port] },
    } })

    const uuid = (u) => typeof u === 'number' ? u.toString(16).padStart(8, '0') + '-0000-1000-8000-00805f9b34fb' : u
    const device = new EventTarget()
    let elm
    let allowed = []
    const characteristic = (props) => Object.assign(new EventTarget(), {
      properties: { notify: false, indicate: false, write: false, writeWithoutResponse: false, ...props }, value: null,
      async startNotifications() { this.on = true; return this },
      async take(b) {
        if (!device.gatt.connected) throw new DOMException('GATT Server is disconnected.', 'NetworkError')
        if (this.writing) throw new DOMException('GATT operation already in progress.', 'NetworkError')
        this.writing = true
        await new Promise((r) => setTimeout(r, 0))
        this.writing = false
        hw.biggest = Math.max(hw.biggest, b.length)
        this.line = (this.line ?? '') + new TextDecoder().decode(b)
        if (this.line.endsWith('\\r')) { const l = this.line; this.line = ''; await elm.write(l) }
      },
      writeValueWithResponse(b) { return this.properties.write ? this.take(b) : Promise.reject(new DOMException('not permitted', 'NotSupportedError')) },
      writeValueWithoutResponse(b) { return this.properties.writeWithoutResponse ? this.take(b) : Promise.reject(new DOMException('not permitted', 'NotSupportedError')) },
    })
    const w = rig.noResponse ? { writeWithoutResponse: true } : { write: true }
    const both = characteristic({ notify: true, ...w })
    const rx = rig.shared ? both : characteristic({ notify: true })
    const tx = rig.shared ? both : characteristic(w)
    Object.assign(device, { name: 'V-LINK', id: 'x', gatt: {
      connected: false,
      async connect() {
        if (hw.away) throw new DOMException('Bluetooth Device is no longer in range.', 'NetworkError')
        this.connected = true
        hw.opens++
        elm = make()
        await elm.open()
        elm.onData = (t) => { if (rx.on) { rx.value = new DataView(octets(t).buffer); rx.dispatchEvent(new Event('characteristicvaluechanged')) } }
        hw.pull = () => { elm.close(); this.connected = false; rx.on = false; device.dispatchEvent(new Event('gattserverdisconnected')) }
        elm.onClose = hw.pull
        return this
      },
      disconnect() { if (this.connected) hw.pull() },
      async getPrimaryServices() {
        // The browser hides every service that was not asked for up front.
        const all = [{ uuid: uuid(0x180a), getCharacteristics: async () => [characteristic({})] }, { uuid: uuid(rig.service ?? 0xfff0), getCharacteristics: async () => [rx, ...(tx === rx ? [] : [tx])] }]
        const seen = all.filter((s) => allowed.includes(s.uuid))
        if (!seen.length) throw new DOMException('No Services found in device.', 'NotFoundError')
        return seen
      },
    } })
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async (o) => { allowed = (o.optionalServices ?? []).map(uuid); if (rig.cancel) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'); return device } } })
    try { localStorage.getItem('bord') ?? localStorage.setItem('bord', JSON.stringify({ state: { accepted: true, lang: 'en' }, version: 2 })) } catch { /* no storage */ }
  })()` })
}

export interface Hw { sent: string[]; opens: number; bauds: number[]; filters: unknown[]; biggest: number; away: boolean; pull: () => void }
export const hw = <T>(page: Page, f: (h: Hw) => T) => page.evaluate(`(${f.toString()})(window.hw)`) as Promise<T>
