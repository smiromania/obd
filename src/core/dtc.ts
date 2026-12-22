import type { Message } from './frames'
import { toHex } from './frames'

export type DtcKind = 'stored' | 'pending' | 'permanent'
export interface Dtc {
  code: string
  kind: DtcKind
  /** Failure type byte from UDS modules, for example 13 = open circuit. */
  ftb?: string
  status?: number
}

export function dtcFromBytes(a: number, b: number) {
  return 'PCBU'[a >> 6] + ((a >> 4) & 3).toString() + (a & 15).toString(16).toUpperCase() + b.toString(16).toUpperCase().padStart(2, '0')
}

const KIND: Record<number, DtcKind> = { 0x43: 'stored', 0x47: 'pending', 0x4a: 'permanent' }

export function parseObdDtcs(messages: Message[], can: boolean): Map<string, Dtc[]> {
  const out = new Map<string, Dtc[]>()
  for (const m of messages) {
    const kind = KIND[m.data[0]]
    if (!kind) continue
    const list = out.get(m.src) ?? []
    const body = m.data.slice(can ? 2 : 1)
    const limit = can ? m.data[1] * 2 : body.length
    for (let i = 0; i + 1 < body.length && i < limit; i += 2) {
      if (!body[i] && !body[i + 1]) continue
      const code = dtcFromBytes(body[i], body[i + 1])
      if (!list.some((d) => d.code === code)) list.push({ code, kind })
    }
    out.set(m.src, list)
  }
  return out
}

/** Response to 19 02 FF: status mask, then code (2), failure type (1), status (1). */
export function parseUdsDtcs(data: number[]): Dtc[] {
  if (data[0] !== 0x59) return []
  const out: Dtc[] = []
  for (let i = 3; i + 3 < data.length; i += 4) {
    const status = data[i + 3]
    // Bits 4 and 6 only say the test has not run, which is not a fault.
    if (!(status & 0x0d) || (!data[i] && !data[i + 1])) continue
    out.push({ code: dtcFromBytes(data[i], data[i + 1]), kind: status & 0x08 ? 'stored' : 'pending', ftb: toHex([data[i + 2]]), status })
  }
  return out
}

/** Response to KWP2000 18 00 FF 00 (also 17): count, then code (2), status (1). */
export function parseKwpDtcs(data: number[]): Dtc[] {
  if (data[0] !== 0x58 && data[0] !== 0x57) return []
  const out: Dtc[] = []
  for (let i = 2; i + 2 < data.length; i += 3) {
    if (!data[i] && !data[i + 1]) continue
    out.push({ code: dtcFromBytes(data[i], data[i + 1]), kind: data[i + 2] & 0x20 ? 'stored' : 'pending', status: data[i + 2] })
  }
  return out
}

export interface Monitor {
  id: string
  name: { ro: string; en: string }
  supported: boolean
  ready: boolean
}
export interface Readiness {
  mil: boolean
  count: number
  diesel: boolean
  monitors: Monitor[]
}

const COMMON: [string, string, string][] = [
  ['misfire', 'Rateuri de aprindere', 'Misfire'],
  ['fuel', 'Sistem de alimentare', 'Fuel system'],
  ['components', 'Componente electrice', 'Components'],
]
const SPARK: [string, string, string][] = [
  ['catalyst', 'Catalizator', 'Catalyst'], ['heatedCat', 'Catalizator încălzit', 'Heated catalyst'],
  ['evap', 'Vapori combustibil (EVAP)', 'Evaporative system'], ['air', 'Aer secundar', 'Secondary air'],
  ['gpf', 'Filtru particule benzină', 'Gasoline particulate filter'], ['o2', 'Sonde lambda', 'Oxygen sensors'],
  ['o2heater', 'Încălzire sonde lambda', 'Oxygen sensor heaters'], ['egr', 'EGR / VVT', 'EGR / VVT'],
]
const DIESEL: [string, string, string][] = [
  ['nmhc', 'Catalizator NMHC', 'NMHC catalyst'], ['nox', 'NOx / SCR', 'NOx / SCR'], ['r2', '', ''],
  ['boost', 'Presiune turbo', 'Boost pressure'], ['r4', '', ''], ['egs', 'Senzor gaze evacuare', 'Exhaust gas sensor'],
  ['pm', 'Filtru de particule', 'Particulate filter'], ['egr', 'EGR / VVT', 'EGR / VVT'],
]

export function parseReadiness(b: number[]): Readiness {
  const diesel = !!(b[1] & 0x08)
  const monitors: Monitor[] = COMMON.map(([id, ro, en], i) => ({
    id, name: { ro, en }, supported: !!(b[1] & (1 << i)), ready: !(b[1] & (1 << (i + 4))),
  }))
  ;(diesel ? DIESEL : SPARK).forEach(([id, ro, en], i) => {
    if (ro) monitors.push({ id, name: { ro, en }, supported: !!(b[2] & (1 << i)), ready: !(b[3] & (1 << i)) })
  })
  return { mil: !!(b[0] & 0x80), count: b[0] & 0x7f, diesel, monitors }
}

const YEARS = 'ABCDEFGHJKLMNPRSTVWXY123456789'
const WMI: [RegExp, string][] = [
  [/^UU1/, 'Dacia'], [/^(VF1|VF2|X7L|VNV|8A1|93Y|MEE)/, 'Renault'], [/^(WVW|WV1|WV2|3VW|1VW|WVG|9BW|LSV)/, 'Volkswagen'],
  [/^(WAU|TRU|WA1)/, 'Audi'], [/^TMB/, 'Škoda'], [/^(VSS)/, 'Seat'], [/^(WBA|WBS|WBY|5UX|4US|WBX)/, 'BMW'], [/^WMW/, 'MINI'],
  [/^(WDB|WDD|WDC|WDF|W1K|W1N|4JG|WEB)/, 'Mercedes-Benz'], [/^WME/, 'Smart'], [/^(W0L|W0V|VXK|VXE)/, 'Opel / Vauxhall'],
  [/^(WF0|1FA|1FT|1FM|NM0|3FA|SFA|MAJ|2FM)/, 'Ford'], [/^(VF3|VR3|8AD)/, 'Peugeot'], [/^(VF7|VR7)/, 'Citroën'], [/^VR1/, 'DS'],
  [/^(ZFA|ZFC|3C3)/, 'Fiat'], [/^ZAR/, 'Alfa Romeo'], [/^(JT|SB1|4T|5T|2T|VNK|NMT|7MU)/, 'Toyota'], [/^(JTH|JTJ|2T2)/, 'Lexus'],
  [/^(JHM|SHH|SHS|1HG|2HG|5J6|19X|JHL)/, 'Honda'], [/^(JN|SJN|1N4|1N6|3N1|5N1|VSK|VWA)/, 'Nissan'],
  [/^(KMH|TMA|NLH|5NP|KM8|MAL)/, 'Hyundai'], [/^(KNA|KND|U5Y|U6Y|5XY|KNE)/, 'Kia'], [/^(JMZ|JM1|JM3|3MZ)/, 'Mazda'],
  [/^(JMB|JA3|JA4|XMC|MMC)/, 'Mitsubishi'], [/^(JF|4S3|4S4)/, 'Subaru'], [/^(JS|TSM|MA3)/, 'Suzuki'], [/^(YV1|YV4|LYV|7JR)/, 'Volvo'],
  [/^(SAL)/, 'Land Rover'], [/^(SAJ|SAD)/, 'Jaguar'], [/^(WP0|WP1)/, 'Porsche'], [/^(1G1|KL1|3GN|2G1|1GC)/, 'Chevrolet'],
  [/^(1C4|1J4|1J8|ZAC)/, 'Jeep'], [/^(SDP|LSJ)/, 'MG'], [/^(LRW|5YJ|7SA|XP7)/, 'Tesla'], [/^VSS.*CUP/, 'Cupra'], [/^LGX/, 'BYD'], [/^LPS|^YSM/, 'Polestar'],
]

export function decodeVin(vin: string) {
  const make = WMI.find(([re]) => re.test(vin))?.[1] ?? null
  // Position 10 repeats every 30 years and many European makers leave it blank, so this is only a hint.
  const idx = YEARS.indexOf(vin[9])
  const now = new Date().getFullYear()
  let year = idx < 0 ? null : 1980 + idx
  while (year && year + 30 <= now + 1) year += 30
  return { make, year }
}

export function parseText(messages: Message[], pid: number, can: boolean): string {
  const list = messages.filter((m) => m.data[0] === 0x49 && m.data[1] === pid)
  if (!list.length) return ''
  const src = list[0].src
  const bytes = can ? list[0].data.slice(3) : list.filter((m) => m.src === src).sort((a, b) => a.data[2] - b.data[2]).flatMap((m) => m.data.slice(3))
  return bytes.filter((c) => c >= 32 && c < 127).map((c) => String.fromCharCode(c)).join('').trim()
}
