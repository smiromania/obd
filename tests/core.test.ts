import { describe, expect, it } from 'vitest'
import { compile } from '../src/core/formula'
import { parseLines, toHex } from '../src/core/frames'
import { assess, classify, type CarState, type SafetyLevel } from '../src/core/guard'
import { decodeVin, dtcFromBytes, parseKwpDtcs, parseObdDtcs, parseUdsDtcs } from '../src/core/dtc'
import { decodeBits, importTorque, validateCustom, yearMatches } from '../src/core/profile'
import { getSignal } from '../src/core/signals'
import { profileTarget } from '../src/core/session'
import { convertRange } from '../src/core/units'

const parked: CarState = { speed: 0, rpm: 0, voltage: 12.6 }

describe('frames', () => {
  it('reassembles interleaved multi-frame answers from two modules', () => {
    // Given
    const lines = ['7E8100A49020131323334', '7E9100849040141424344', '7E82135363738AAAAAA', '7E92145464748AAAAAA']
    // When
    const m = parseLines(lines, 6)
    // Then
    expect(m.map((x) => [x.src, toHex(x.data)])).toEqual([['7E8', '49020131323334353637'], ['7E9', '4904014142434445']])
  })

  it('drops a message with a lost frame instead of returning wrong bytes', () => {
    // Given
    const lines = ['7E8101449020131323334', '7E82135363738393A3B', '7E8233C3D3E3F404142']
    // When
    const m = parseLines(lines, 6)
    // Then
    expect(m).toEqual([])
  })

  it('reads 29-bit, extended-address and K-line layouts', () => {
    // Given / When / Then
    expect(parseLines(['18DAF11003410D32'], 7)).toEqual([{ src: '18DAF110', data: [0x41, 0x0d, 0x32] }])
    expect(parseLines(['612F103621234'], 6, true)).toEqual([{ src: '612', data: [0x62, 0x12, 0x34] }])
    expect(parseLines(['486B10410D3243'], 3)).toEqual([{ src: '10', data: [0x41, 0x0d, 0x32] }])
    expect(parseLines(['83F110410D3204'], 5)).toEqual([{ src: '10', data: [0x41, 0x0d, 0x32] }])
    expect(parseLines(['83F110410D3205'], 5)).toEqual([])
  })
})

describe('guard', () => {
  it.each([
    ['2701', 'security'], ['3400', 'programming'], ['1002', 'programming'], ['3D00', 'programming'], ['2800', 'comms'],
    ['8502', 'comms'], ['2EF190414243', 'vin'], ['ATPP0CSV23', 'adapter-config'], ['ATBRD10', 'adapter-config'],
    ['AT@3ABC', 'adapter-config'], ['STSBR115200', 'adapter-config'], ['BA00', 'unknown-service'], ['HELLO', 'malformed'], ['2E0A10011', 'malformed'],
  ])('never sends %s, even in expert mode on a parked car', (cmd, reason) => {
    // Given
    const level: SafetyLevel = 'expert'
    // When
    const v = assess(cmd, level, parked)
    // Then
    expect(v).toMatchObject({ allow: false, reason })
  })

  it('keeps every state-changing service behind a level and a confirmation', () => {
    // Given / When / Then
    expect(assess('04', 'read', parked)).toMatchObject({ allow: false, reason: 'needs-service' })
    expect(assess('04', 'service', parked)).toMatchObject({ allow: true, confirm: true })
    expect(assess('2E0A1001', 'service', parked)).toMatchObject({ allow: false, reason: 'needs-expert' })
    expect(assess('2E0A1001', 'expert', parked)).toMatchObject({ allow: true, confirm: true })
  })

  it.each([
    [{ speed: 4 }, 'moving'], [{ speed: null }, 'state-unknown'], [{ rpm: 800 }, 'engine-on'], [{ rpm: null }, 'state-unknown'],
    [{ voltage: 11.6 }, 'low-voltage'], [{ voltage: null }, 'voltage-unknown'],
  ] as const)('refuses writing when car state is %o', (patch, reason) => {
    // Given
    const car = { ...parked, ...patch }
    // When
    const v = assess('2E0A1001', 'expert', car)
    // Then
    expect(v).toMatchObject({ allow: false, reason })
  })

  it('allows only known reading services by default, over the whole service range', () => {
    // Given
    const services = Array.from({ length: 256 }, (_, i) => i)
    // When
    const open = services.filter((s) => assess(toHex([s, 0x00, 0x00]), 'read', parked).allow)
    // Then
    expect(open.map((s) => toHex([s]))).toEqual(['01', '02', '03', '05', '06', '07', '09', '0A', '12', '13', '17', '18', '19', '1A', '20', '21', '22', '3E'])
    expect(classify('ATSH7E0').risk).toBe('read')
  })
})

describe('trouble codes', () => {
  it('decodes OBD, UDS and KWP lists', () => {
    // Given / When / Then
    expect(dtcFromBytes(0xc1, 0x40)).toBe('U0140')
    expect(parseObdDtcs([{ src: '7E8', data: [0x43, 2, 0x04, 0x20, 0x24, 0x63] }], true).get('7E8')?.map((d) => d.code)).toEqual(['P0420', 'P2463'])
    expect(parseObdDtcs([{ src: '10', data: [0x43, 1, 0x30, 0, 0, 0, 0] }], false).get('10')?.map((d) => d.code)).toEqual(['P0130'])
    expect(parseUdsDtcs([0x59, 2, 0xff, 0x40, 0x35, 0x13, 0x08, 0x04, 0x01, 0, 0x50])).toEqual([{ code: 'C0035', kind: 'stored', ftb: '13', status: 8 }])
    expect(parseKwpDtcs([0x58, 1, 0x90, 0x01, 0x20])[0].code).toBe('B1001')
  })

  it('reads the maker from a VIN', () => {
    // Given / When / Then
    expect(decodeVin('UU1HSDCW5J0123456')).toEqual({ make: 'Dacia', year: 2018 })
    expect(decodeVin('WVWZZZAUZGW123456')).toEqual({ make: 'Volkswagen', year: 2016 })
  })
})

describe('sensors', () => {
  it('converts standard readings', () => {
    // Given
    const read = (id: string, b: number[]) => {
      const s = getSignal(id)!.source
      return s.kind === 'pid' ? s.decode(b) : null
    }
    // When / Then
    expect(read('rpm', [0x1a, 0xf8])).toBe(1726)
    expect(read('coolant', [0x7b])).toBe(83)
    expect(read('ecuVoltage', [0x37, 0x00])).toBeCloseTo(14.08)
    expect(read('boostAct', [0x01, 0, 0, 0x10, 0])).toBeNull()
  })

  it('decodes profile fields with offset, sign, byte order and null limits', () => {
    // Given / When / Then
    expect(decodeBits({ i: '', n: '', l: 16, d: 1000, a: 4, lo: 4, hi: 69 }, [0x28, 0x6e])).toBeCloseTo(14.35)
    expect(decodeBits({ i: '', n: '', l: 16, s: 1, lo: -500, hi: 500 }, [0xff, 0x9c])).toBe(-100)
    expect(decodeBits({ i: '', n: '', l: 16, r: 1, hi: 65535 }, [0x34, 0x12])).toBe(0x1234)
    expect(decodeBits({ i: '', n: '', l: 8, hi: 255, x: 255 }, [0xff])).toBeNull()
    expect(decodeBits({ i: '', n: '', b: 8, l: 16 }, [1, 2])).toBeNull()
  })

  it('applies model year filters', () => {
    // Given / When / Then
    expect(yearMatches([2027, 2020], 2016)).toBe(true)
    expect(yearMatches([2027, 2020], 2023)).toBe(false)
    expect(yearMatches([0, 2011, 2013], 2013)).toBe(true)
    expect(yearMatches([2015, 0], 2014)).toBe(false)
  })

  it('builds module addresses', () => {
    // Given / When / Then
    expect(profileTarget({ h: '710', r: '77A' })).toEqual({ tx: '710', rx: '77A', ext: undefined })
    expect(profileTarget({ h: '6F1', x: '12' })).toEqual({ tx: '6F1', rx: '612', ext: '12' })
    expect(profileTarget({ h: 'DA10' })).toEqual({ tx: '18DA10F1', rx: '18DAF110', ext: undefined })
  })
})

describe('formulas', () => {
  it('evaluates bytes with precedence and functions', () => {
    // Given / When / Then
    expect(compile('((A*256)+B)/4')([0x1a, 0xf8])).toBe(1726)
    expect(compile('signed(A) - 2 * -B')([0xff, 3])).toBe(5)
    expect(compile('bit(A,3)+(B&0x0)'.replace('0x0', '0'))([8, 9])).toBe(1)
  })

  it.each(['', 'A+', 'alert(1)', 'A;B', 'constructor(1)', '(A'])('rejects %s', (f) => {
    // Given / When / Then
    expect(() => compile(f)).toThrow()
  })

  it('imports a Torque list and refuses requests that are not reads', () => {
    // Given
    const csv = 'Name,ShortName,ModeAndPID,Equation,Min Value,Max Value,Units,Header\n"Boost, target",BT,0x221234,((A*256)+B)/100,0,3,bar,7E0\nBad,B,2E1234,A,0,1,,7E0\nOil,O,2210,A-40,0,150,C,DA10F1'
    // When
    const r = importTorque(csv)
    // Then
    expect(r.ok).toHaveLength(1)
    expect(r.ok[0]).toMatchObject({ name: 'Boost, target', request: '221234', tx: '7E0', rx: '7E8' })
    expect(r.skipped).toEqual(['Bad', 'Oil'])
    expect(validateCustom({ ...r.ok[0], request: '2E123401' })).toBe('request')
  })
})

it('keeps imperial scales on round numbers', () => {
  // Given / When / Then
  expect(convertRange(0, 240, 'km/h', 'imperial')).toEqual([0, 160])
})
