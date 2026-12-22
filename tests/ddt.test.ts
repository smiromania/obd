import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import ecu from './fixtures/ecu.json'
import vectors from './fixtures/ddt-vectors.json'
import { ddtSensor, decodeDdt, encodeDdt, matchIdent, openZip, parseDdt, parseInput, writeVerified, type DdtParam } from '../src/core/ddt'
import { fromHex, toHex } from '../src/core/frames'
import { customSignal, validateCustom } from '../src/core/profile'
import { Session, type AuditEntry } from '../src/core/session'
import { SIM_CARS, SimTransport } from '../src/core/sim'

type Vector = { data: object; item: object; bytes: string; value: string; set?: number; written?: string }
const slack = (v: Vector) => { const f = (v.data as { format?: string }).format; return f ? 10 ** -f.split('.')[1].length + 1e-9 : 1e-5 }
const single = (v: Vector): DdtParam =>
  parseDdt(JSON.stringify({ obd: {}, data: { p: v.data }, requests: [{ sentbytes: '221234', receivebyte_dataitems: { p: v.item } }, { sentbytes: '2E1234', sendbyte_dataitems: { p: v.item } }] })).params[0]

describe('ddt4all files', () => {
  it('decodes 600 random values the same way as ddt4all', () => {
    // Given
    const list = vectors as Vector[]
    // When
    const wrong = list.filter((v) => {
      const mine = decodeDdt(single(v), fromHex(v.bytes))!.text
      const numeric = 'scaled' in v.data
      return numeric ? Math.abs(Number(mine) - Number(v.value)) > slack(v) : mine.toUpperCase() !== v.value.toUpperCase()
    })
    // Then
    expect(list).toHaveLength(600)
    expect(wrong).toEqual([])
  })

  it('writes the same bytes as ddt4all and never touches other bits', () => {
    // Given
    const list = (vectors as Vector[]).filter((v) => v.set !== undefined)
    // When
    const wrong = list.filter((v) => encodeDdt(single(v), fromHex(v.bytes), v.set!) !== v.written)
    // Then
    expect(list.length).toBeGreaterThan(100)
    expect(wrong).toEqual([])
  })

  it('every writable value survives a round trip', () => {
    // Given / When / Then
    for (const v of vectors as Vector[]) {
      const p = single(v)
      const now = decodeDdt(p, fromHex(v.bytes))!.raw!
      if (p.write) expect(encodeDdt(p, fromHex(v.bytes), now)).toBe('2E' + v.bytes.slice(2))
    }
  })

  it('offers a write only when it lines up with a read, and never for the VIN', () => {
    // Given / When
    const f = parseDdt(JSON.stringify(ecu))
    // Then
    expect(f.target).toEqual({ tx: '745', rx: '765' })
    expect(f.params.map((p) => [p.name, p.write])).toEqual([['Întârziere lumini', null], ['Lumini de zi', '2E0A20'], ['Mod închidere', '2E0A20']])
  })

  it('refuses values that do not fit', () => {
    // Given
    const p = parseDdt(JSON.stringify(ecu)).params.find((x) => x.name === 'Mod închidere')!
    // When / Then
    expect(parseInput(p, '3')).toBe(3)
    expect(parseInput(p, '4')).toBeNull()
    expect(parseInput(p, '-1')).toBeNull()
    expect(parseInput(p, '')).toBeNull()
  })

  it('a dashboard sensor shows the same number as the parameter', () => {
    // Given
    let checked = 0
    for (const v of vectors as Vector[]) {
      const p = single(v)
      const c = ddtSensor(p, { tx: '745', rx: '765' })
      if (!c || !('scaled' in v.data)) continue
      // When
      const s = customSignal(c)
      const got = s.source.kind === 'ecu' ? s.source.decode(fromHex(v.bytes).slice(3)) : null
      // Then
      expect(validateCustom(c)).toBeNull()
      expect(Math.abs(got! - Number(v.value))).toBeLessThanOrEqual(slack(v))
      checked++
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('unpacks one ECU from a zip', async () => {
    // Given
    const name = Buffer.from('BCM.json')
    const body = deflateRawSync(Buffer.from(JSON.stringify(ecu)))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(name.length, 26)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(8, 10)
    dir.writeUInt32LE(body.length, 20)
    dir.writeUInt16LE(name.length, 28)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(1, 10)
    end.writeUInt32LE(30 + name.length + body.length, 16)
    // When
    const zip = openZip(Uint8Array.from(Buffer.concat([local, name, body, dir, name, end])).buffer)
    // Then
    expect(zip.names).toEqual(['BCM.json'])
    expect(parseDdt(await zip.read('BCM.json')).name).toBe('BCM simulat')
  })
})

describe('writing a named parameter', () => {
  const start = async () => {
    const sim = new SimTransport(SIM_CARS.find((c) => c.id === 'duster')!, { latency: 0, mode: 'off' })
    const s = new Session(sim)
    const audit: AuditEntry[] = []
    s.onAudit = (a) => audit.push(a)
    await s.connect()
    s.level = 'expert'
    return { s, sim, audit }
  }
  const file = parseDdt(JSON.stringify(ecu))
  const p = file.params.find((x) => x.name === 'Mod închidere')!

  it('changes only its bits, opens the extended session when asked, and logs the old bytes', async () => {
    // Given
    const { s, sim, audit } = await start()
    const before = await s.query(file.target!, p.read)
    // When
    const back = await writeVerified(s, file.target!, encodeDdt(p, before, 2)!)
    // Then
    expect(toHex(before.slice(3))).toBe('A5012C')
    expect(back).toBe('C5012C')
    expect(sim.sent).toContain('1003')
    expect(audit.at(-1)).toMatchObject({ before: 'A5012C', result: 'OK' })
  })

  it('recognises a file made for another version', async () => {
    // Given
    const { s } = await start()
    // When / Then
    expect(await matchIdent(s, file.target!, file.idents)).toBe('match')
    expect(await matchIdent(s, file.target!, [{ ...file.idents[0], version: '0999' }])).toBe('mismatch')
    expect(await matchIdent(s, file.target!, [])).toBe('unknown')
  })
})
