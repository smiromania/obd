import type { Currency } from './units'
export type Text2 = { ro: string; en: string }
export type Group = 'engine' | 'fuel' | 'air' | 'temp' | 'exhaust' | 'electric' | 'trip' | 'status' | 'profile' | 'custom'

export interface Vehicle {
  fuel: 'petrol' | 'diesel' | 'lpg' | 'hybrid' | 'ev'
  displacement: number
  redline: number
  fuelPrice: number
  currency: Currency
}

export type Source =
  | { kind: 'pid'; pid: number; len: number; decode: (b: number[]) => number | null }
  | { kind: 'calc'; deps: string[]; fn: (get: (id: string) => number | null, v: Vehicle) => number | null }
  | { kind: 'trip' }
  | { kind: 'adapter' }
  | { kind: 'ecu'; tx: string; rx: string; ext?: string; request: string; decode: (b: number[]) => number | null; labels?: Record<string, string> }

export interface Signal {
  id: string
  name: Text2
  short: string
  unit: string
  min: number
  max: number
  digits: number
  group: Group
  /** Seconds between reads. 0 means as fast as the adapter allows. */
  every: number
  warn?: number
  crit?: number
  low?: boolean
  source: Source
  unverified?: boolean
}

type Row = [id: string, pid: number, len: number, ro: string, en: string, short: string, unit: string, min: number, max: number, digits: number, group: Group, every: number, decode: (b: number[]) => number | null, warn?: number, crit?: number, low?: boolean]

const pct = (i = 0) => (b: number[]) => (b[i] * 100) / 255
const trim = (i = 0) => (b: number[]) => (b[i] * 100) / 128 - 100
const temp = (i = 0) => (b: number[]) => b[i] - 40
const w = (b: number[], i = 0) => b[i] * 256 + b[i + 1]
const s16 = (x: number) => (x > 32767 ? x - 65536 : x)
/** Later PIDs carry a support byte; a cleared bit means the value is not measured. */
const bit = (mask: number, f: (b: number[]) => number) => (b: number[]) => (b[0] & mask ? f(b) : null)

const rows: Row[] = [
  ['load', 0x04, 1, 'Sarcină motor', 'Engine load', 'LOAD', '%', 0, 100, 0, 'engine', 0.2, pct()],
  ['coolant', 0x05, 1, 'Temperatură antigel', 'Coolant temperature', 'ECT', '°C', 40, 130, 0, 'temp', 2, temp(), 105, 115],
  ['stft1', 0x06, 1, 'Corecție scurtă B1', 'Short fuel trim B1', 'STFT1', '%', -30, 30, 1, 'fuel', 0.4, trim(), 15, 25],
  ['ltft1', 0x07, 1, 'Corecție lungă B1', 'Long fuel trim B1', 'LTFT1', '%', -30, 30, 1, 'fuel', 1, trim(), 10, 20],
  ['stft2', 0x08, 1, 'Corecție scurtă B2', 'Short fuel trim B2', 'STFT2', '%', -30, 30, 1, 'fuel', 0.4, trim(), 15, 25],
  ['ltft2', 0x09, 1, 'Corecție lungă B2', 'Long fuel trim B2', 'LTFT2', '%', -30, 30, 1, 'fuel', 1, trim(), 10, 20],
  ['fuelPressure', 0x0a, 1, 'Presiune combustibil', 'Fuel pressure', 'FP', 'kPa', 0, 765, 0, 'fuel', 0.5, (b) => b[0] * 3],
  ['map', 0x0b, 1, 'Presiune galerie', 'Manifold pressure', 'MAP', 'kPa', 0, 255, 0, 'air', 0.1, (b) => b[0]],
  ['rpm', 0x0c, 2, 'Turație', 'Engine speed', 'RPM', 'rpm', 0, 8000, 0, 'engine', 0, (b) => w(b) / 4],
  ['speed', 0x0d, 1, 'Viteză', 'Vehicle speed', 'SPD', 'km/h', 0, 240, 0, 'engine', 0, (b) => b[0]],
  ['timing', 0x0e, 1, 'Avans la aprindere', 'Timing advance', 'IGN', '°', -20, 60, 1, 'engine', 0.3, (b) => b[0] / 2 - 64],
  ['iat', 0x0f, 1, 'Temperatură aer admisie', 'Intake air temperature', 'IAT', '°C', -20, 100, 0, 'temp', 2, temp(), 60, 75],
  ['maf', 0x10, 2, 'Debit aer', 'Mass air flow', 'MAF', 'g/s', 0, 250, 1, 'air', 0.1, (b) => w(b) / 100],
  ['throttle', 0x11, 1, 'Poziție clapetă', 'Throttle position', 'TPS', '%', 0, 100, 0, 'engine', 0.1, pct()],
  ['o2b1s1', 0x14, 2, 'Sonda lambda B1S1', 'O2 sensor B1S1', 'O2 11', 'V', 0, 1.2, 2, 'exhaust', 0.1, (b) => b[0] / 200],
  ['o2b1s2', 0x15, 2, 'Sonda lambda B1S2', 'O2 sensor B1S2', 'O2 12', 'V', 0, 1.2, 2, 'exhaust', 0.2, (b) => b[0] / 200],
  ['o2b1s3', 0x16, 2, 'Sonda lambda B1S3', 'O2 sensor B1S3', 'O2 13', 'V', 0, 1.2, 2, 'exhaust', 0.5, (b) => b[0] / 200],
  ['o2b2s1', 0x18, 2, 'Sonda lambda B2S1', 'O2 sensor B2S1', 'O2 21', 'V', 0, 1.2, 2, 'exhaust', 0.1, (b) => b[0] / 200],
  ['o2b2s2', 0x19, 2, 'Sonda lambda B2S2', 'O2 sensor B2S2', 'O2 22', 'V', 0, 1.2, 2, 'exhaust', 0.2, (b) => b[0] / 200],
  ['runtime', 0x1f, 2, 'Timp de la pornire', 'Run time since start', 'RUN', 's', 0, 7200, 0, 'status', 5, (b) => w(b)],
  ['milDistance', 0x21, 2, 'Distanță cu martor aprins', 'Distance with MIL on', 'MILD', 'km', 0, 65535, 0, 'status', 30, (b) => w(b)],
  ['railRel', 0x22, 2, 'Presiune rampă (relativă)', 'Rail pressure (relative)', 'FRPR', 'bar', 0, 60, 1, 'fuel', 0.3, (b) => w(b) * 0.00079],
  ['rail', 0x23, 2, 'Presiune rampă', 'Fuel rail pressure', 'FRP', 'bar', 0, 2000, 0, 'fuel', 0.2, (b) => w(b) / 10],
  ['lambda11w', 0x24, 4, 'Lambda B1S1', 'Lambda B1S1', 'λ11', 'λ', 0.6, 1.6, 3, 'exhaust', 0.1, (b) => w(b) / 32768],
  ['lambda12w', 0x25, 4, 'Lambda B1S2', 'Lambda B1S2', 'λ12', 'λ', 0.6, 1.6, 3, 'exhaust', 0.3, (b) => w(b) / 32768],
  ['egrCmd', 0x2c, 1, 'EGR comandat', 'Commanded EGR', 'EGR', '%', 0, 100, 0, 'exhaust', 0.5, pct()],
  ['egrErr', 0x2d, 1, 'Eroare EGR', 'EGR error', 'EGRE', '%', -100, 100, 0, 'exhaust', 0.5, trim(), 25, 50],
  ['evap', 0x2e, 1, 'Purjare EVAP', 'Evaporative purge', 'EVAP', '%', 0, 100, 0, 'fuel', 1, pct()],
  ['fuelLevel', 0x2f, 1, 'Nivel combustibil', 'Fuel level', 'FUEL', '%', 0, 100, 0, 'fuel', 15, pct(), 15, 8, true],
  ['warmups', 0x30, 1, 'Încălziri de la ștergere', 'Warm-ups since clear', 'WUPS', '', 0, 255, 0, 'status', 30, (b) => b[0]],
  ['clearDistance', 0x31, 2, 'Distanță de la ștergere', 'Distance since clear', 'CLRD', 'km', 0, 65535, 0, 'status', 30, (b) => w(b)],
  ['baro', 0x33, 1, 'Presiune atmosferică', 'Barometric pressure', 'BARO', 'kPa', 50, 110, 0, 'air', 20, (b) => b[0]],
  ['lambda11', 0x34, 4, 'Lambda B1S1 (curent)', 'Lambda B1S1 (current)', 'λ11', 'λ', 0.6, 1.6, 3, 'exhaust', 0.1, (b) => w(b) / 32768],
  ['cat11', 0x3c, 2, 'Temperatură catalizator B1S1', 'Catalyst temperature B1S1', 'CAT11', '°C', 0, 1000, 0, 'temp', 1, (b) => w(b) / 10 - 40, 850, 950],
  ['cat21', 0x3d, 2, 'Temperatură catalizator B2S1', 'Catalyst temperature B2S1', 'CAT21', '°C', 0, 1000, 0, 'temp', 1, (b) => w(b) / 10 - 40, 850, 950],
  ['cat12', 0x3e, 2, 'Temperatură catalizator B1S2', 'Catalyst temperature B1S2', 'CAT12', '°C', 0, 1000, 0, 'temp', 1, (b) => w(b) / 10 - 40, 850, 950],
  ['ecuVoltage', 0x42, 2, 'Tensiune calculator', 'Module voltage', 'VPWR', 'V', 10, 16, 1, 'electric', 2, (b) => w(b) / 1000, 11.8, 11.2, true],
  ['absLoad', 0x43, 2, 'Sarcină absolută', 'Absolute load', 'ALOAD', '%', 0, 250, 0, 'engine', 0.2, (b) => (w(b) * 100) / 255],
  ['lambdaCmd', 0x44, 2, 'Lambda comandat', 'Commanded lambda', 'λ CMD', 'λ', 0.6, 1.6, 3, 'fuel', 0.3, (b) => w(b) / 32768],
  ['relThrottle', 0x45, 1, 'Clapetă relativă', 'Relative throttle', 'RTPS', '%', 0, 100, 0, 'engine', 0.2, pct()],
  ['ambient', 0x46, 1, 'Temperatură exterioară', 'Ambient temperature', 'AAT', '°C', -30, 50, 0, 'temp', 20, temp()],
  ['throttleB', 0x47, 1, 'Clapetă B', 'Throttle B', 'TPSB', '%', 0, 100, 0, 'engine', 0.2, pct()],
  ['pedalD', 0x49, 1, 'Pedală accelerație D', 'Accelerator pedal D', 'APPD', '%', 0, 100, 0, 'engine', 0.1, pct()],
  ['pedalE', 0x4a, 1, 'Pedală accelerație E', 'Accelerator pedal E', 'APPE', '%', 0, 100, 0, 'engine', 0.1, pct()],
  ['throttleCmd', 0x4c, 1, 'Clapetă comandată', 'Commanded throttle', 'TAC', '%', 0, 100, 0, 'engine', 0.2, pct()],
  ['milTime', 0x4d, 2, 'Timp cu martor aprins', 'Time with MIL on', 'MILT', 'min', 0, 65535, 0, 'status', 30, (b) => w(b)],
  ['clearTime', 0x4e, 2, 'Timp de la ștergere', 'Time since clear', 'CLRT', 'min', 0, 65535, 0, 'status', 30, (b) => w(b)],
  ['ethanol', 0x52, 1, 'Procent etanol', 'Ethanol share', 'ETOH', '%', 0, 100, 0, 'fuel', 30, pct()],
  ['railAbs', 0x59, 2, 'Presiune rampă absolută', 'Absolute rail pressure', 'FRPA', 'bar', 0, 2000, 0, 'fuel', 0.2, (b) => w(b) / 10],
  ['pedalRel', 0x5a, 1, 'Pedală relativă', 'Relative pedal', 'RAPP', '%', 0, 100, 0, 'engine', 0.1, pct()],
  ['hybridBattery', 0x5b, 1, 'Baterie de tracțiune', 'Hybrid battery level', 'HEV', '%', 0, 100, 0, 'electric', 5, pct(), 20, 10, true],
  ['oilTemp', 0x5c, 1, 'Temperatură ulei', 'Oil temperature', 'EOT', '°C', 40, 150, 0, 'temp', 2, temp(), 125, 140],
  ['injTiming', 0x5d, 2, 'Avans injecție', 'Injection timing', 'SOI', '°', -40, 40, 1, 'fuel', 0.3, (b) => w(b) / 128 - 210],
  ['fuelRatePid', 0x5e, 2, 'Debit combustibil (ECU)', 'Fuel rate (ECU)', 'FRATE', 'L/h', 0, 40, 1, 'fuel', 0.3, (b) => w(b) / 20],
  ['torqueDemand', 0x61, 1, 'Cuplu cerut', 'Demanded torque', 'TQD', '%', -50, 130, 0, 'engine', 0.2, (b) => b[0] - 125],
  ['torquePct', 0x62, 1, 'Cuplu actual', 'Actual torque', 'TQA', '%', -50, 130, 0, 'engine', 0.1, (b) => b[0] - 125],
  ['torqueRef', 0x63, 2, 'Cuplu de referință', 'Reference torque', 'TQR', 'Nm', 0, 800, 0, 'engine', 60, (b) => w(b)],
  ['coolant2', 0x67, 3, 'Antigel, senzor 2', 'Coolant, sensor 2', 'ECT2', '°C', 0, 130, 0, 'temp', 2, bit(2, (b) => b[2] - 40), 105, 115],
  ['boostCmd', 0x70, 10, 'Presiune turbo cerută', 'Commanded boost', 'BSTC', 'kPa', 0, 400, 0, 'air', 0.2, bit(1, (b) => w(b, 1) / 32)],
  ['boostAct', 0x70, 10, 'Presiune turbo măsurată', 'Measured boost', 'BSTA', 'kPa', 0, 400, 0, 'air', 0.2, bit(2, (b) => w(b, 3) / 32)],
  ['turboRpm', 0x74, 5, 'Turație turbină', 'Turbo speed', 'TURBO', 'rpm', 0, 250000, 0, 'air', 0.3, bit(1, (b) => w(b, 1) * 10)],
  ['egt1', 0x78, 9, 'Gaze evacuare B1S1', 'Exhaust gas B1S1', 'EGT11', '°C', 0, 900, 0, 'temp', 0.5, bit(1, (b) => w(b, 1) / 10 - 40), 750, 850],
  ['egt2', 0x78, 9, 'Gaze evacuare B1S2', 'Exhaust gas B1S2', 'EGT12', '°C', 0, 900, 0, 'temp', 0.5, bit(2, (b) => w(b, 3) / 10 - 40), 750, 850],
  ['egt3', 0x78, 9, 'Gaze evacuare B1S3', 'Exhaust gas B1S3', 'EGT13', '°C', 0, 900, 0, 'temp', 0.5, bit(4, (b) => w(b, 5) / 10 - 40), 750, 850],
  ['dpfDelta', 0x7a, 7, 'Diferență presiune DPF', 'DPF pressure drop', 'DPF ΔP', 'kPa', 0, 50, 1, 'exhaust', 1, bit(1, (b) => s16(w(b, 1)) / 100), 15, 25],
  ['dpfTempIn', 0x7c, 9, 'Temperatură intrare DPF', 'DPF inlet temperature', 'DPF IN', '°C', 0, 900, 0, 'temp', 1, bit(1, (b) => w(b, 1) / 10 - 40), 700, 800],
  ['odometer', 0xa6, 4, 'Kilometraj', 'Odometer', 'ODO', 'km', 0, 999999, 0, 'status', 60, (b) => (b[0] * 16777216 + b[1] * 65536 + b[2] * 256 + b[3]) / 10],
]

const pidSignals: Signal[] = rows.map(([id, pid, len, ro, en, short, unit, min, max, digits, group, every, decode, warn, crit, low]) => ({
  id, name: { ro, en }, short, unit, min, max, digits, group, every, warn, crit, low, source: { kind: 'pid', pid, len, decode },
}))

const AFR: Record<Vehicle['fuel'], [afr: number, density: number]> = {
  petrol: [14.7, 745], diesel: [14.5, 832], lpg: [15.6, 540], hybrid: [14.7, 745], ev: [14.7, 745],
}

/** L/h from the best source available: ECU value, then measured air flow, then an air estimate from pressure. */
export function fuelRate(get: (id: string) => number | null, v: Vehicle): number | null {
  if (v.fuel === 'ev') return null
  const ecu = get('fuelRatePid')
  if (ecu !== null) return ecu
  const rpm = get('rpm')
  if (rpm === 0) return 0
  let air = get('maf')
  if (air === null) {
    const map = get('map')
    const iat = get('iat')
    if (map === null || iat === null || rpm === null) return null
    air = ((map * (v.displacement / 1000)) / (8.314 * (iat + 273.15))) * 28.97 * 0.8 * (rpm / 120)
  }
  const [afr, density] = AFR[v.fuel]
  if (v.fuel === 'diesel') {
    // Diesels run lean, so air flow alone overstates fuel. Load scales it back to an estimate.
    const load = get('load')
    if (load === null) return null
    return ((air / afr) * Math.min(1, 0.12 + (load / 100) * 0.6) * 3600) / density
  }
  const lambda = get('lambdaCmd') ?? 1
  return ((air / (afr * Math.max(0.6, lambda))) * 3600) / density
}

const calc = (id: string, ro: string, en: string, short: string, unit: string, min: number, max: number, digits: number, group: Group, deps: string[], fn: (get: (id: string) => number | null, v: Vehicle) => number | null, extra: Partial<Signal> = {}): Signal => ({
  id, name: { ro, en }, short, unit, min, max, digits, group, every: 0, source: { kind: 'calc', deps, fn }, ...extra,
})

const FUEL_DEPS = ['fuelRatePid', 'maf', 'map', 'iat', 'rpm', 'load', 'lambdaCmd']

const calcSignals: Signal[] = [
  calc('boost', 'Presiune turbo', 'Boost', 'BOOST', 'bar', -1, 2, 2, 'air', ['map', 'baro'], (g) => {
    const m = g('map')
    return m === null ? null : (m - (g('baro') ?? 101)) / 100
  }, { warn: 1.6, crit: 1.8 }),
  calc('fuelRate', 'Consum orar', 'Fuel rate', 'L/H', 'L/h', 0, 30, 1, 'fuel', FUEL_DEPS, fuelRate),
  calc('consumption', 'Consum instantaneu', 'Instant consumption', 'L/100', 'L/100km', 0, 25, 1, 'fuel', [...FUEL_DEPS, 'speed'], (g, v) => {
    const s = g('speed')
    const r = fuelRate(g, v)
    return s === null || r === null || s < 5 ? null : Math.min(99, (r / s) * 100)
  }),
  calc('torque', 'Cuplu motor', 'Engine torque', 'Nm', 'Nm', 0, 500, 0, 'engine', ['torquePct', 'torqueRef'], (g) => {
    const p = g('torquePct')
    const r = g('torqueRef')
    return p === null || r === null ? null : (p * r) / 100
  }),
  calc('power', 'Putere motor', 'Engine power', 'CP', 'CP', 0, 250, 0, 'engine', ['torquePct', 'torqueRef', 'rpm'], (g) => {
    const p = g('torquePct')
    const r = g('torqueRef')
    const n = g('rpm')
    return p === null || r === null || n === null ? null : Math.max(0, (((p * r) / 100) * n) / 7023.5)
  }),
  calc('trimTotal1', 'Corecție totală B1', 'Total fuel trim B1', 'TRIM1', '%', -40, 40, 1, 'fuel', ['stft1', 'ltft1'], (g) => {
    const a = g('stft1')
    const b = g('ltft1')
    return a === null || b === null ? null : a + b
  }, { warn: 15, crit: 25 }),
  calc('afr', 'Raport aer/benzină', 'Air/fuel ratio', 'AFR', ':1', 9, 22, 1, 'exhaust', ['lambda11w', 'lambda11'], (g) => {
    const l = g('lambda11w') ?? g('lambda11')
    return l === null ? null : l * 14.7
  }),
]

const trip = (id: string, ro: string, en: string, short: string, unit: string, min: number, max: number, digits: number): Signal => ({
  id, name: { ro, en }, short, unit, min, max, digits, group: 'trip', every: 0, source: { kind: 'trip' },
})

const tripSignals: Signal[] = [
  trip('tripDistance', 'Distanță parcurs', 'Trip distance', 'TRIP', 'km', 0, 500, 1),
  trip('tripFuel', 'Combustibil parcurs', 'Trip fuel', 'FUEL', 'L', 0, 50, 2),
  trip('tripAverage', 'Consum mediu parcurs', 'Trip average', 'AVG', 'L/100km', 0, 25, 1),
  trip('tripTime', 'Durată parcurs', 'Trip time', 'TIME', 'min', 0, 600, 0),
  trip('tripSpeed', 'Viteză medie', 'Average speed', 'AVS', 'km/h', 0, 200, 0),
  trip('tripCost', 'Cost parcurs', 'Trip cost', 'COST', 'money', 0, 500, 2),
  trip('accelG', 'Accelerație', 'Acceleration', 'G', 'g', -1, 1, 2),
]

const adapterSignals: Signal[] = [
  { id: 'battery', name: { ro: 'Tensiune baterie', en: 'Battery voltage' }, short: 'BAT', unit: 'V', min: 10, max: 16, digits: 1, group: 'electric', every: 3, warn: 11.8, crit: 11.2, low: true, source: { kind: 'adapter' } },
]

export const SIGNALS: Signal[] = [...pidSignals, ...calcSignals, ...tripSignals, ...adapterSignals]
const registry = new Map(SIGNALS.map((s) => [s.id, s]))

export const getSignal = (id: string) => registry.get(id)
export const allSignals = () => [...registry.values()]
export function registerSignals(list: Signal[]) {
  list.forEach((s) => registry.set(s.id, s))
}
export function unregisterSignals(pred: (s: Signal) => boolean) {
  for (const s of registry.values()) if (pred(s)) registry.delete(s.id)
}

export const PID_LEN = new Map<number, number>()
for (const s of pidSignals) if (s.source.kind === 'pid') PID_LEN.set(s.source.pid, s.source.len)

/** PIDs a signal needs, following calculated dependencies. */
export function leafDeps(id: string, seen = new Set<string>()): Signal[] {
  if (seen.has(id)) return []
  seen.add(id)
  const s = registry.get(id)
  if (!s) return []
  if (s.source.kind === 'calc') return s.source.deps.flatMap((d) => leafDeps(d, seen))
  if (s.source.kind === 'trip') return ['speed', ...FUEL_DEPS].flatMap((d) => leafDeps(d, seen))
  return [s]
}
