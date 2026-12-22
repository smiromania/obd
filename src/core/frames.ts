export interface Message {
  src: string
  data: number[]
}

export const toHex = (bytes: number[]) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')
export const fromHex = (hex: string) => {
  const clean = hex.replace(/\s/g, '')
  const out: number[] = []
  for (let i = 0; i + 1 < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16))
  return out
}

export const isCan = (protocol: number) => protocol >= 6
export const is29 = (protocol: number) => protocol === 7 || protocol === 9 || protocol === 10

/** Turns adapter lines (headers on, spaces off) into complete messages, one list entry per message. */
export function parseLines(lines: string[], protocol: number, extended = false): Message[] {
  const hexLines = lines.map((l) => l.replace(/\s/g, '').toUpperCase()).filter((l) => /^[0-9A-F]{4,}$/.test(l))
  return isCan(protocol) ? parseCan(hexLines, is29(protocol) ? 8 : 3, extended) : parseLegacy(hexLines)
}

function parseCan(lines: string[], idLen: number, extended: boolean): Message[] {
  const out: Message[] = []
  const open = new Map<string, { len: number; data: number[]; next: number; slot: Message }>()
  for (const line of lines) {
    if (line.length < idLen + 2 || (line.length - idLen) % 2) continue
    const src = line.slice(0, idLen)
    let bytes = fromHex(line.slice(idLen))
    if (extended) bytes = bytes.slice(1)
    if (!bytes.length) continue
    const type = bytes[0] >> 4
    if (type === 0) {
      const n = bytes[0] & 0x0f
      if (n && bytes.length > n) out.push({ src, data: bytes.slice(1, 1 + n) })
    } else if (type === 1 && bytes.length > 2) {
      const len = ((bytes[0] & 0x0f) << 8) | bytes[1]
      const slot: Message = { src, data: [] }
      out.push(slot)
      open.set(src, { len, data: bytes.slice(2), next: 1, slot })
    } else if (type === 2) {
      const m = open.get(src)
      if (!m) continue
      if ((bytes[0] & 0x0f) !== m.next) {
        // A lost frame makes the rest unreliable, so the whole message is dropped.
        open.delete(src)
        continue
      }
      m.next = (m.next + 1) & 0x0f
      m.data.push(...bytes.slice(1))
      if (m.data.length >= m.len) {
        m.slot.data = m.data.slice(0, m.len)
        open.delete(src)
      }
    }
  }
  return out.filter((m) => m.data.length)
}

function parseLegacy(lines: string[]): Message[] {
  const out: Message[] = []
  for (const line of lines) {
    if (line.length % 2) continue
    const b = fromHex(line)
    if (b.length < 5) continue
    const sum = b.slice(0, -1).reduce((a, x) => (a + x) & 0xff, 0)
    const kwp = (b[0] & 0xc0) === 0x80 || (b[0] & 0xc0) === 0xc0
    if (kwp && sum !== b[b.length - 1]) continue
    const head = kwp && (b[0] & 0x3f) === 0 ? 4 : 3
    out.push({ src: b[2].toString(16).toUpperCase().padStart(2, '0'), data: b.slice(head, -1) })
  }
  return out
}
