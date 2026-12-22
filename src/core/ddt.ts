import { fromHex, toHex } from './frames'
import { classify } from './guard'
import type { CustomSignal } from './profile'
import { NegativeResponse, type Session, type Target } from './session'
import { ElmError } from './elm'

// Reads ECU definition files made for DDT and ddt4all. The files are the user's own; none ship with the app.

interface DataDef {
  bits: number
  bytes: number
  scaled: boolean
  signed: boolean
  ascii: boolean
  step: number
  offset: number
  divide: number
  digits: number | null
  unit: string
  list: Map<number, string>
}
interface Item { first: number; bit: number; little: boolean }
interface Ident { diag: string; supplier: string; soft: string; version: string }

export interface DdtParam {
  id: string
  name: string
  read: string
  item: Item
  def: DataDef
  /** Service byte and address of the matching write, when the file has one that lines up with the read. */
  write: string | null
}
export interface DdtFile {
  name: string
  target: Target | null
  idents: Ident[]
  params: DdtParam[]
  reads: string[]
}
export type IdentMatch = 'match' | 'mismatch' | 'unknown'

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const text = (v: unknown, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '')
const number = (v: unknown, fallback: number) => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}
const canId = (v: string) => {
  const h = v.replace(/^0x/i, '').toUpperCase()
  if (!/^[0-9A-F]{1,8}$/.test(h) || !parseInt(h, 16)) return null
  return h.length <= 3 ? h.padStart(3, '0') : h.padStart(8, '0')
}

function build(raw: Raw): DdtFile {
  const obd = obj(raw.obd)
  const endian = text(raw.endian)
  const defs = new Map<string, DataDef>()
  for (const [name, v] of Object.entries(obj(raw.data))) {
    const d = obj(v)
    const bits = number(d.bitscount, number(d.bytescount, 1) * 8)
    const format = text(d.format)
    defs.set(name, {
      bits, bytes: Math.ceil(bits / 8), scaled: d.scaled === true, signed: d.signed === true, ascii: d.bytesascii === true,
      step: number(d.step, 1), offset: number(d.offset, 0), divide: number(d.divideby, 1), unit: text(d.unit, 16),
      digits: format.includes('.') ? Math.min(6, format.split('.')[1].length) : null,
      list: new Map(Object.entries(obj(d.lists)).map(([k, t]) => [Number(k), text(t, 120)])),
    })
  }
  const items = (v: unknown) =>
    new Map(Object.entries(obj(v)).map(([name, x]): [string, Item] => {
      const i = obj(x)
      const e = text(i.endian) || endian
      return [name, { first: number(i.firstbyte, 0), bit: number(i.bitoffset, 0), little: e === 'Little' }]
    }))
  const requests = (Array.isArray(raw.requests) ? raw.requests : Object.values(obj(raw.requests))).map((x) => {
    const r = obj(x)
    return { sent: text(r.sentbytes, 1024).replace(/\s/g, '').toUpperCase(), manual: r.manualsend === true, out: items(r.sendbyte_dataitems), back: items(r.receivebyte_dataitems) }
  })
  const params = new Map<string, DdtParam>()
  for (const r of requests) {
    if (r.manual || !/^(21[0-9A-F]{2}|22[0-9A-F]{4})$/.test(r.sent)) continue
    const head = (r.sent.startsWith('22') ? '2E' : '3B') + r.sent.slice(2)
    const writer = classify(head + '00').risk === 'write' ? requests.filter((w) => w.sent.startsWith(head)) : []
    for (const [name, item] of r.back) {
      const def = defs.get(name)
      if (!def || item.first < 1 || item.bit < 0 || item.bit > 7 || def.bits < 1 || def.bits > 2048) continue
      const same = writer.some((w) => {
        const o = w.out.get(name)
        return o && o.first === item.first && o.bit === item.bit && o.little === item.little
      })
      const id = `${r.sent}/${name}`
      params.set(id, { id, name, read: r.sent, item, def, write: same && writable(def, item) ? head : null })
    }
  }
  const tx = canId(text(obd.send_id))
  const rx = canId(text(obd.recv_id))
  const list = [...params.values()].sort((a, b) => a.name.localeCompare(b.name))
  return {
    name: text(raw.ecuname) || 'ECU',
    target: text(obd.protocol) === 'CAN' && tx && rx && tx.length === rx.length ? { tx, rx } : null,
    idents: (Array.isArray(raw.autoidents) ? raw.autoidents : []).map(obj).map((i) => ({ diag: text(i.diagversion), supplier: text(i.supplier), soft: text(i.soft), version: text(i.version) })),
    params: list, reads: [...new Set(list.map((p) => p.read))],
  }
}

const writable = (d: DataDef, i: Item) => !i.little || d.bits + i.bit <= 8 || (i.bit === 0 && d.bits % 8 === 0)

/** Turns the original XML into the shape ddt4all uses for its JSON files. */
function fromXml(source: string): Raw {
  const doc = new DOMParser().parseFromString(source, 'text/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('format')
  const all = (e: Element | Document, tag: string) => [...e.getElementsByTagName('*')].filter((x) => x.localName === tag)
  const target = all(doc, 'Target')[0]
  if (!target) throw new Error('format')
  const hex = (v: string | null | undefined) => (v ? Number(v).toString(16) : '')
  const can = all(target, 'CAN')[0]
  const id = (tag: string) => { const e = can && all(can, tag)[0]; return e ? hex(all(e, 'CANId')[0]?.getAttribute('Value')) : '' }
  const items = (e?: Element) => Object.fromEntries((e ? all(e, 'DataItem') : []).map((x) => [x.getAttribute('Name') ?? '', { firstbyte: x.getAttribute('FirstByte') ?? 0, bitoffset: x.getAttribute('BitOffset') ?? 0, endian: x.getAttribute('Endian') ?? '' }]))
  return {
    ecuname: target.getAttribute('Name'),
    obd: { protocol: can ? 'CAN' : '', send_id: id('SendId'), recv_id: id('ReceiveId') },
    endian: all(doc, 'Requests')[0]?.getAttribute('Endian') ?? '',
    autoidents: all(target, 'AutoIdent').map((a) => ({ diagversion: a.getAttribute('DiagVersion'), supplier: a.getAttribute('Supplier'), soft: a.getAttribute('Soft'), version: a.getAttribute('Version') })),
    data: Object.fromEntries(all(doc, 'Data').filter((d) => d.getAttribute('Name')).map((d) => {
      const bytes = all(d, 'Bytes')[0]
      const bits = all(d, 'Bits')[0]
      const s = bits && all(bits, 'Scaled')[0]
      const count = bits?.getAttribute('count') || (bytes ? Math.floor(number(bytes.getAttribute('count') || 1, 1) * 8) : 8)
      return [d.getAttribute('Name')!, {
        bitscount: count, bytesascii: bytes?.getAttribute('ascii') === '1', signed: !!bits?.getAttribute('signed'), scaled: !!s,
        step: s?.getAttribute('Step') || 1, offset: s?.getAttribute('Offset') || 0, divideby: s?.getAttribute('DivideBy') || 1, format: s?.getAttribute('Format') ?? '', unit: s?.getAttribute('Unit') ?? '',
        lists: Object.fromEntries(all(d, 'Item').map((x) => [x.getAttribute('Value') ?? '', x.getAttribute('Text') ?? ''])),
      }]
    })),
    requests: all(doc, 'Request').map((r) => {
      const sent = all(r, 'Sent')[0]
      return { sentbytes: sent ? all(sent, 'SentBytes')[0]?.textContent ?? '' : '', manualsend: all(r, 'ManuelSend').length > 0, sendbyte_dataitems: items(sent), receivebyte_dataitems: items(all(r, 'Received')[0]) }
    }),
  }
}

export function parseDdt(source: string): DdtFile {
  const s = source.replace(/^\uFEFF/, '').trim()
  let raw: Raw
  if (s.startsWith('{')) raw = obj(JSON.parse(s))
  else if (s.startsWith('<')) raw = fromXml(s)
  else throw new Error('format')
  const file = build(raw)
  if (!file.params.length) throw new Error('empty')
  return file
}

/** Raw number of a value inside a full answer, which includes the service byte. */
function bitsOf(def: DataDef, item: Item, data: number[]): bigint | null {
  const span = Math.ceil((def.bits + item.bit) / 8)
  const part = data.slice(item.first - 1, item.first - 1 + span)
  if (part.length < span) return null
  const whole = part.reduce((n, b) => (n << 8n) | BigInt(b), 0n)
  const mask = (1n << BigInt(def.bits)) - 1n
  if (!item.little) return (whole >> BigInt(span * 8 - item.bit - def.bits)) & mask
  const v = (whole >> BigInt(item.bit)) & mask
  return BigInt('0x' + (toHex(bytesOf(v, def.bytes).reverse()) || '0'))
}
function bytesOf(v: bigint, n: number) {
  return Array.from({ length: n }, (_, i) => Number((v >> BigInt((n - 1 - i) * 8)) & 255n))
}
const signedOf = (d: DataDef, v: bigint) => (d.signed && d.bits <= 32 && v >> BigInt(d.bits - 1) ? Number(v) - 2 ** d.bits : Number(v))

export interface DdtValue { text: string; raw: number | null }
export function decodeDdt(p: DdtParam, data: number[]): DdtValue | null {
  const v = bitsOf(p.def, p.item, data)
  if (v === null) return null
  const d = p.def
  if (d.ascii) return { text: bytesOf(v, d.bytes).map((c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '')).join('').trim(), raw: null }
  if (d.bits > 32) return { text: toHex(bytesOf(v, d.bytes)), raw: null }
  const n = signedOf(d, v)
  if (d.list.has(n)) return { text: d.list.get(n)!, raw: n }
  if (!d.scaled) return { text: toHex(bytesOf(v, d.bytes)), raw: n }
  if (!d.divide) return null
  const r = (n * d.step + d.offset) / d.divide
  return { text: d.digits === null ? String(Number(r.toFixed(6))) : r.toFixed(d.digits), raw: n }
}

/** Raw number for what the user typed or picked, or null when it does not fit exactly in the field. */
export function parseInput(p: DdtParam, input: string): number | null {
  const d = p.def
  if (d.ascii || d.bits > 32) return null
  let n: number
  if (d.list.size) n = /^-?\d+$/.test(input) ? Number(input) : NaN
  else if (d.scaled) {
    const typed = input.trim().replace(',', '.')
    if (!/^-?\d+(\.\d+)?$/.test(typed) || !d.step) return null
    n = Math.round((Number(typed) * d.divide - d.offset) / d.step)
  } else n = /^[0-9A-F]+$/i.test(input.trim()) ? parseInt(input.trim(), 16) : NaN
  const signed = d.signed && (d.scaled || d.list.size > 0)
  const [lo, hi] = signed ? [-(2 ** (d.bits - 1)), 2 ** (d.bits - 1) - 1] : [0, 2 ** d.bits - 1]
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null
}

/** Builds the write from the answer just read, changing only this parameter's bits. */
export function encodeDdt(p: DdtParam, answer: number[], raw: number): string | null {
  const { def, item } = p
  if (!p.write || def.bits > 32) return null
  let v = BigInt(raw < 0 ? raw + 2 ** def.bits : raw)
  const span = Math.ceil((def.bits + item.bit) / 8)
  const at = item.first - 1
  const head = p.write.length / 2
  if (at < head || answer.length < at + span) return null
  if (item.little) v = BigInt('0x' + toHex(bytesOf(v, def.bytes).reverse()))
  const shift = BigInt(item.little ? item.bit : span * 8 - item.bit - def.bits)
  const mask = ((1n << BigInt(def.bits)) - 1n) << shift
  const old = answer.slice(at, at + span).reduce((n, b) => (n << 8n) | BigInt(b), 0n)
  const out = [...fromHex(p.write), ...answer.slice(head)]
  out.splice(at, span, ...bytesOf((old & ~mask) | (v << shift), span))
  const check = decodeDdt(p, out)
  return check?.raw === raw || (check && check.raw === (raw < 0 ? raw : signedOf(def, BigInt(raw)))) ? toHex(out) : null
}

/** Compares the module's own identity with the ones the file was written for. */
export async function matchIdent(s: Session, target: Target, idents: Ident[]): Promise<IdentMatch> {
  if (!idents.length) return 'unknown'
  const get = async (req: string) => {
    try {
      return await s.query(target, req)
    } catch (e) {
      if (e instanceof ElmError && e.code === 'closed') throw e
      return null
    }
  }
  const plain = (b: number[]) => String.fromCharCode(...b).replace(/[\0\xff ]+$/, '')
  let own: Ident | null = null
  const old = await get('2180')
  if (old && old.length >= 20) own = { diag: String(old[7]), supplier: plain(old.slice(8, 11)), soft: toHex(old.slice(16, 18)), version: toHex(old.slice(18, 20)) }
  else {
    const [d, sup, soft, ver] = [await get('22F1A0'), await get('22F18A'), await get('22F194'), await get('22F195')]
    if (d && sup && soft && ver) own = { diag: String(d[3]), supplier: plain(sup.slice(3)), soft: plain(soft.slice(3)), version: plain(ver.slice(3)) }
  }
  if (!own) return 'unknown'
  const starts = (whole: string, part: string) => whole.trim().toUpperCase().startsWith(part.trim().toUpperCase())
  return idents.some((i) => parseInt(i.diag, 16) === parseInt(own.diag, 16) && starts(own.supplier, i.supplier) && starts(own.soft, i.soft) && starts(own.version, i.version)) ? 'match' : 'mismatch'
}

/** A dashboard sensor for a parameter, when its value is a plain number. */
export function ddtSensor(p: DdtParam, t: Target): CustomSignal | null {
  const { def: d, item } = p
  const span = Math.ceil((d.bits + item.bit) / 8)
  const at = item.first - 1 - p.read.length / 2
  if (d.ascii || span > 3 || at < 0 || at + span > 600 || !d.divide || (item.little && span > 1)) return null
  const col = (i: number) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26))
  const whole = Array.from({ length: span }, (_, i) => `${col(at + i)}*${256 ** (span - 1 - i)}`).join('+')
  const shift = item.little ? item.bit : span * 8 - item.bit - d.bits
  const top = 2 ** d.bits
  let f = `(((${whole})>>${shift})&${top - 1})`
  if (d.signed) f = `(((${f}+${top / 2})%${top})-${top / 2})`
  const num = (n: number) => `(${n < 0 ? '0' : ''}${Number(n.toFixed(9))})`
  const ends = (d.signed ? [-top / 2, top / 2 - 1] : [0, top - 1]).map((v) => (d.scaled ? (v * d.step + d.offset) / d.divide : v))
  return {
    id: crypto.randomUUID().slice(0, 8), name: p.name.slice(0, 60), unit: d.scaled ? d.unit : '', min: Math.min(...ends), max: Math.max(...ends),
    tx: t.tx, rx: t.rx, request: p.read, formula: d.scaled ? `(${f}*${num(d.step)}+${num(d.offset)})/${num(d.divide)}` : f,
  }
}

/** Sends one confirmed write and proves it by reading the value back. */
export async function writeVerified(s: Session, target: Target, cmd: string): Promise<string> {
  const read = cmd.startsWith('2E') ? '22' + cmd.slice(2, 6) : '21' + cmd.slice(2, 4)
  const send = async () => {
    s.permit(cmd, target)
    await s.query(target, cmd)
  }
  try {
    await send()
  } catch (e) {
    // Many modules accept writes only in the extended session.
    if (!(e instanceof NegativeResponse) || ![0x7e, 0x7f, 0x80].includes(e.nrc)) throw e
    await s.query(target, '1003').catch((x) => {
      if (x instanceof NegativeResponse) return s.query(target, '10C0')
      throw x
    })
    await send()
  }
  return toHex((await s.query(target, read)).slice(read.length / 2))
}

/** Lists the files of a zip and unpacks one, for the databases ddt4all keeps zipped. */
export function openZip(buf: ArrayBuffer) {
  const v = new DataView(buf)
  let end = buf.byteLength - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('format')
  const files = new Map<string, { at: number; size: number; method: number }>()
  let p = v.getUint32(end + 16, true)
  for (let i = v.getUint16(end + 10, true); i > 0 && p + 46 <= buf.byteLength && v.getUint32(p, true) === 0x02014b50; i--) {
    const n = v.getUint16(p + 28, true)
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, n))
    if (/\.(json|xml)$/i.test(name)) files.set(name, { at: v.getUint32(p + 42, true), size: v.getUint32(p + 20, true), method: v.getUint16(p + 10, true) })
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return {
    names: [...files.keys()].sort(),
    async read(name: string) {
      const f = files.get(name)!
      const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true)
      const body = new Blob([buf.slice(from, from + f.size)])
      if (f.method === 0) return body.text()
      if (f.method !== 8) throw new Error('format')
      return new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    },
  }
}
