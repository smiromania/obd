export type UnitSystem = 'metric' | 'imperial'

interface Conv {
  to: string
  f: (v: number) => number
}

const IMPERIAL: Record<string, Conv> = {
  'km/h': { to: 'mph', f: (v) => v * 0.621371 },
  km: { to: 'mi', f: (v) => v * 0.621371 },
  '°C': { to: '°F', f: (v) => v * 1.8 + 32 },
  bar: { to: 'psi', f: (v) => v * 14.5038 },
  kPa: { to: 'psi', f: (v) => v * 0.145038 },
  Nm: { to: 'lb·ft', f: (v) => v * 0.737562 },
  L: { to: 'gal', f: (v) => v * 0.264172 },
  'L/h': { to: 'gal/h', f: (v) => v * 0.264172 },
  'L/100km': { to: 'mpg', f: (v) => (v > 0 ? 235.215 / v : 0) },
}

export type Currency = 'EUR' | 'RON'
/** Label and usual fuel price per liter, used until the driver enters their own. */
export const CURRENCIES: Record<Currency, { label: string; price: number }> = { EUR: { label: '€', price: 1.6 }, RON: { label: 'lei', price: 7.5 } }
let money: Currency = 'EUR'
export const setCurrency = (c: Currency) => void (money = c)

export const unitLabel = (unit: string, system: UnitSystem) => unit === 'money' ? CURRENCIES[money].label : (system === 'imperial' && IMPERIAL[unit]?.to) || unit
export const convert = (v: number, unit: string, system: UnitSystem) =>
  system === 'imperial' && IMPERIAL[unit] ? IMPERIAL[unit].f(v) : v

/** Scales are rounded to friendly numbers after a conversion, so ticks stay readable. */
export function convertRange(min: number, max: number, unit: string, system: UnitSystem): [number, number] {
  if (system !== 'imperial' || !IMPERIAL[unit]) return [min, max]
  if (unit === 'L/100km') return [0, 60]
  const a = convert(min, unit, system)
  const b = convert(max, unit, system)
  const step = niceStep(b - a, 8)
  return [Math.floor(a / step) * step, Math.ceil(b / step) * step]
}

export function niceStep(span: number, target: number) {
  const raw = span / Math.max(1, target)
  const mag = 10 ** Math.floor(Math.log10(raw || 1))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
}

/** Maps the long unit names used by vehicle profiles to display units. */
export const PROFILE_UNITS: Record<string, string> = {
  percent: '%', volts: 'V', millivolts: 'mV', amps: 'A', milliamps: 'mA', celsius: '°C', fahrenheit: '°F',
  kilometers: 'km', miles: 'mi', meters: 'm', centimeters: 'cm', millimeters: 'mm', kilometersPerHour: 'km/h',
  milesPerHour: 'mph', metersPerSecond: 'm/s', rpm: 'rpm', bars: 'bar', kilopascal: 'kPa', psi: 'psi',
  newtonMeters: 'Nm', kilowatts: 'kW', watts: 'W', kilowattHours: 'kWh', ampereHours: 'Ah', degrees: '°',
  radians: 'rad', seconds: 's', milliseconds: 'ms', minutes: 'min', hours: 'h', liters: 'L', litersPerHour: 'L/h',
  gallons: 'gal', gravity: 'g', metersPerSecondSquared: 'm/s²', gramsPerSecond: 'g/s', kilogramsPerHour: 'kg/h',
  milligramsPerStroke: 'mg/str', gramsPerLiter: 'g/L', hertz: 'Hz', ohms: 'Ω', milliohms: 'mΩ', kiloohms: 'kΩ',
  megaohms: 'MΩ', kilowattHoursPer100Kilometers: 'kWh/100km', kilowattHoursPer100Miles: 'kWh/100mi',
  scalar: '', unknown: '', hex: '', offon: '', noyes: '', yesno: '', onoff: '', enum: '',
}
