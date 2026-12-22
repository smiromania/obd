import { compile } from './formula'
import { profileTarget } from './session'
import type { Signal } from './signals'
import { PROFILE_UNITS } from './units'

type Years = number[]
export interface ProfileSignal {
  i: string; n: string; p?: string; b?: number; l: number; m?: number; d?: number; a?: number; s?: number; r?: number
  lo?: number; hi?: number; z?: number; x?: number; u?: string; e?: Record<string, string>; k?: string
}
export interface ProfileCommand {
  h: string; r?: string; x?: string; p?: string; t?: string; q: string; f: number; y?: Years; g?: number; w?: Years; o?: string; c: ProfileSignal[]
}
export interface Profile {
  make: string
  model: string
  ecus: { h: string; x?: string; r?: string; t: string; y?: Years }[]
  commands: ProfileCommand[]
}
export type ProfileIndexRow = [slug: string, make: string, model: string, commands: number, signals: number]

/** Filters read [from, to, ...years]. When from is after to, the gap between them is excluded. */
export function yearMatches(f: Years | undefined, year: number | null) {
  if (!f || !year) return true
  const [from, to, ...years] = f
  if (years.includes(year)) return true
  if (from && to) return from > to ? year <= to || year >= from : year >= from && year <= to
  if (from) return year >= from
  if (to) return year <= to
  return false
}

export function decodeBits(f: ProfileSignal, data: number[]): number | null {
  const start = f.b ?? 0
  const end = start + f.l
  if (end > data.length * 8) return null
  let bytes = data
  if (f.r && f.l > 8) {
    const a = start >> 3
    const n = Math.ceil(f.l / 8)
    bytes = [...data.slice(0, a), ...data.slice(a, a + n).reverse(), ...data.slice(a + n)]
  }
  let raw = 0
  for (let i = start; i < end; i++) raw = raw * 2 + ((bytes[i >> 3] >> (7 - (i % 8))) & 1)
  if (f.s && raw >= 2 ** (f.l - 1)) raw -= 2 ** f.l
  if (f.e) return raw
  let v = (raw * (f.m ?? 1)) / (f.d ?? 1) + (f.a ?? 0)
  const lo = f.lo ?? 0
  const hi = f.hi ?? lo
  if (hi > lo) v = Math.max(lo, Math.min(v, hi))
  if (f.z !== undefined && v <= f.z) return null
  if (f.x !== undefined && v >= f.x) return null
  return v
}

export function profileSignals(p: Profile, year: number | null): Signal[] {
  const out: Signal[] = []
  for (const c of p.commands) {
    if (!yearMatches(c.y, year)) continue
    const target = profileTarget(c)
    // Commands that need another diagnostic session are left out: reading must not change the module's state.
    if (c.o && c.o !== '01' && c.o !== '81') continue
    const unverified = !!c.g || (!!c.w && yearMatches(c.w, year))
    for (const s of c.c) {
      const span = (s.hi ?? 100) - (s.lo ?? 0)
      out.push({
        id: 'x:' + s.i, name: { ro: s.n, en: s.n }, short: s.n.slice(0, 14), unit: PROFILE_UNITS[s.u ?? ''] ?? '',
        min: s.lo ?? 0, max: s.hi ?? 100, digits: s.e || span > 200 ? 0 : span > 20 ? 1 : 2, group: 'profile',
        every: Math.min(10, Math.max(0.3, c.f)), unverified,
        source: { kind: 'ecu', tx: target.tx, rx: target.rx, ext: target.ext, request: c.q, decode: (b) => decodeBits(s, b), labels: s.e },
      })
    }
  }
  return out
}

export interface CustomSignal {
  id: string
  name: string
  unit: string
  min: number
  max: number
  tx: string
  rx: string
  request: string
  formula: string
}

export function customSignal(c: CustomSignal): Signal {
  const fn = compile(c.formula)
  return {
    id: 'c:' + c.id, name: { ro: c.name, en: c.name }, short: c.name.slice(0, 14), unit: c.unit, min: c.min, max: c.max,
    digits: c.max - c.min > 200 ? 0 : 1, group: 'custom', every: 0.5,
    source: { kind: 'ecu', tx: c.tx.toUpperCase(), rx: c.rx.toUpperCase(), request: c.request.toUpperCase(), decode: (b) => { const v = fn(b); return Number.isFinite(v) ? v : null } },
  }
}

export function validateCustom(c: CustomSignal): string | null {
  if (!c.name.trim()) return 'name'
  if (!/^([0-9A-F]{3}|[0-9A-F]{8})$/i.test(c.tx)) return 'tx'
  if (!/^([0-9A-F]{3}|[0-9A-F]{8})$/i.test(c.rx) || c.rx.length !== c.tx.length) return 'rx'
  // Sensors are read-only by design: only the reading services are accepted.
  if (!/^(01[0-9A-F]{2}|21[0-9A-F]{2}|22[0-9A-F]{4})$/i.test(c.request)) return 'request'
  if (!(c.max > c.min)) return 'range'
  try {
    compile(c.formula)
  } catch {
    return 'formula'
  }
  return null
}

function splitCsv(line: string) {
  const out: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      out.push(cell)
      cell = ''
    } else cell += ch
  }
  return [...out, cell].map((s) => s.trim())
}

/** Imports the Torque CSV layout: Name, ShortName, ModeAndPID, Equation, Min, Max, Units, Header. */
export function importTorque(csv: string): { ok: CustomSignal[]; skipped: string[] } {
  const ok: CustomSignal[] = []
  const skipped: string[] = []
  const lines = csv.split(/\r?\n/).filter((l) => l.trim())
  for (const line of lines) {
    const [name, , request = '', formula = '', min, max, unit = '', header = ''] = splitCsv(line)
    if (/^name$/i.test(name)) continue
    const hdr = header.replace(/\s|0x/gi, '').toUpperCase()
    const tx = hdr.length === 6 ? '18' + hdr : hdr || '7E0'
    const rx = tx.length === 8 ? tx.slice(0, 4) + tx.slice(6) + tx.slice(4, 6) : (parseInt(tx, 16) + 8).toString(16).toUpperCase()
    const c: CustomSignal = {
      id: crypto.randomUUID().slice(0, 8), name, unit, min: Number(min) || 0, max: Number(max) || 100, tx, rx,
      request: request.replace(/\s|0x/gi, '').toUpperCase(), formula,
    }
    if (validateCustom(c)) skipped.push(name || line.slice(0, 30))
    else ok.push(c)
  }
  return { ok, skipped }
}
