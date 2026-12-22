export type SafetyLevel = 'read' | 'service' | 'expert'
export type Risk = 'read' | 'session' | 'clear' | 'write' | 'actuate' | 'forbidden'

export type Reason =
  | 'ok'
  | 'needs-service'
  | 'needs-expert'
  | 'needs-confirm'
  | 'moving'
  | 'engine-on'
  | 'state-unknown'
  | 'low-voltage'
  | 'voltage-unknown'
  | 'programming'
  | 'security'
  | 'vin'
  | 'comms'
  | 'unknown-service'
  | 'adapter-config'
  | 'malformed'

export interface CarState {
  speed: number | null
  rpm: number | null
  voltage: number | null
  /** Electric cars do not report engine speed. */
  noEngine?: boolean
}

export interface Verdict {
  allow: boolean
  confirm: boolean
  risk: Risk
  reason: Reason
}

const READ = new Set([0x01, 0x02, 0x03, 0x05, 0x06, 0x07, 0x09, 0x0a, 0x12, 0x13, 0x17, 0x18, 0x19, 0x1a, 0x21, 0x22, 0x3e])
const PROGRAMMING = new Set([0x23, 0x2c, 0x2d, 0x34, 0x35, 0x36, 0x37, 0x38, 0x3d])
const COMMS = new Set([0x28, 0x29, 0x83, 0x84, 0x85, 0x86, 0x87])

// Adapter commands that only shape requests. Anything persistent (PP, BRD, SD, @3, LP) is left out.
const AT_OK =
  /^AT(Z|WS|D|I|@1|@2|RV|IGN|E[01]|L[01]|S[01]|H[01]|M0|R[01]|AL|NL|AT[012]|ST[0-9A-F]{2}|SP[0-9A-C]|SPA[0-9A-C]|TP[0-9A-C]|TPA[0-9A-C]|DPN?|PC|AR|SH[0-9A-F]{3,8}|CP[0-9A-F]{2}|CRA[0-9A-FX]{0,8}|CF[0-9A-F]{3,8}|CM[0-9A-F]{3,8}|CEA([0-9A-F]{2})?|CAF[01]|CFC[01]|FCSM[012]|FCSH[0-9A-F]{3,8}|FCSD[0-9A-F]{2,10}|CS|CSM1|MA|KW[01]?|BD|TA[0-9A-F]{2}|D[01])$/
const ST_OK = /^ST(I|DI|IX|MFR|SN|PRS|PR|MA|M|VR)$/

export const normalize = (cmd: string) => cmd.replace(/\s/g, '').toUpperCase()

const verdict = (allow: boolean, risk: Risk, reason: Reason, confirm = false): Verdict => ({ allow, risk, reason, confirm })

export function classify(raw: string): { risk: Risk; reason: Reason } {
  const cmd = normalize(raw)
  if (!cmd) return { risk: 'read', reason: 'ok' }
  if (cmd.startsWith('AT')) return AT_OK.test(cmd) ? { risk: 'read', reason: 'ok' } : { risk: 'forbidden', reason: 'adapter-config' }
  if (cmd.startsWith('ST')) return ST_OK.test(cmd) ? { risk: 'read', reason: 'ok' } : { risk: 'forbidden', reason: 'adapter-config' }
  if (!/^[0-9A-F]+$/.test(cmd) || cmd.length < 2) return { risk: 'forbidden', reason: 'malformed' }
  const service = parseInt(cmd.slice(0, 2), 16)
  const sub = cmd.length >= 4 ? parseInt(cmd.slice(2, 4), 16) : -1
  if (READ.has(service)) return { risk: 'read', reason: 'ok' }
  // The adapter reads an odd trailing digit as a response count, which must never hide in a write.
  if (cmd.length % 2) return { risk: 'forbidden', reason: 'malformed' }
  if (service === 0x04 || service === 0x14) return { risk: 'clear', reason: 'ok' }
  if (service === 0x10) {
    if (sub === 0x01 || sub === 0x81) return { risk: 'read', reason: 'ok' }
    if (sub === 0x03 || sub === 0xc0) return { risk: 'session', reason: 'ok' }
    return { risk: 'forbidden', reason: 'programming' }
  }
  if (service === 0x20) return { risk: 'read', reason: 'ok' }
  if (service === 0x27) return { risk: 'forbidden', reason: 'security' }
  if (PROGRAMMING.has(service)) return { risk: 'forbidden', reason: 'programming' }
  if (COMMS.has(service)) return { risk: 'forbidden', reason: 'comms' }
  if (service === 0x2e || service === 0x3b) {
    const vin = service === 0x2e ? cmd.slice(2, 6) === 'F190' : sub === 0x90
    return vin ? { risk: 'forbidden', reason: 'vin' } : { risk: 'write', reason: 'ok' }
  }
  if ([0x08, 0x11, 0x2f, 0x30, 0x31].includes(service)) return { risk: 'actuate', reason: 'ok' }
  return { risk: 'forbidden', reason: 'unknown-service' }
}

export const MIN_WRITE_VOLTAGE = 12

/** Decides if a command may leave the app. Every byte sent to the adapter goes through here. */
export function assess(raw: string, level: SafetyLevel, car: CarState): Verdict {
  const { risk, reason } = classify(raw)
  if (risk === 'forbidden') return verdict(false, risk, reason)
  if (risk === 'read') return verdict(true, risk, 'ok')
  if (level === 'read') return verdict(false, risk, risk === 'write' || risk === 'actuate' ? 'needs-expert' : 'needs-service')
  if (risk === 'session') return verdict(true, risk, 'ok')
  if (risk !== 'clear' && level !== 'expert') return verdict(false, risk, 'needs-expert')

  if (car.speed === null) return verdict(false, risk, 'state-unknown')
  if (car.speed > 0) return verdict(false, risk, 'moving')
  if (car.rpm === null && !car.noEngine) return verdict(false, risk, 'state-unknown')
  if ((car.rpm ?? 0) > 0) return verdict(false, risk, 'engine-on')
  if (risk !== 'clear') {
    if (car.voltage === null) return verdict(false, risk, 'voltage-unknown')
    if (car.voltage < MIN_WRITE_VOLTAGE) return verdict(false, risk, 'low-voltage')
  }
  return verdict(true, risk, 'needs-confirm', true)
}

export class GuardError extends Error {
  constructor(public verdict: Verdict, public command: string) {
    super(`blocked: ${verdict.reason}`)
  }
}

export interface Permit {
  command: string
  target: string
  expires: number
}
