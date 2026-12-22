export type Kind =
  | 'dial' | 'arc' | 'half' | 'twin' | 'strip' | 'bar' | 'column' | 'digital' | 'graph' | 'lamp' | 'list' | 'stats' | 'gforce' | 'sprint' | 'tires' | 'clock'

export interface WidgetOpts {
  label?: string
  min?: number
  max?: number
  warn?: number
  crit?: number
  low?: boolean
  digits?: number
  color?: string
  /** Sprint timer start and end speed, km/h. */
  from?: number
  to?: number
  seconds?: number
}
export interface Widget {
  id: string
  kind: Kind
  signals: string[]
  x: number
  y: number
  w: number
  h: number
  opts: WidgetOpts
}
export interface SkinOverride {
  bg?: string
  face?: string
  ink?: string
  needle?: string
}
export interface Dashboard {
  id: string
  name: string
  skin: string
  custom: SkinOverride
  widgets: Widget[]
  template?: string
}

export const COLS = 12

export interface KindInfo {
  kind: Kind
  name: { ro: string; en: string }
  /** How many sensors the widget reads. */
  signals: [min: number, max: number]
  size: [w: number, h: number]
  min: [w: number, h: number]
  phone: (cols: number) => number
}

const k = (kind: Kind, ro: string, en: string, signals: [number, number], size: [number, number], min: [number, number], phone: (c: number) => number): KindInfo => ({ kind, name: { ro, en }, signals, size, min, phone })
/** Heights are in half-column rows, so a square widget is twice as many rows as columns. */
export const KINDS: KindInfo[] = [
  k('dial', 'Cadran cu ac', 'Needle dial', [1, 1], [4, 6], [2, 3], (c) => (c > 2 ? 6 : 3)),
  k('arc', 'Arc', 'Arc', [1, 1], [3, 4], [2, 3], (c) => (c > 2 ? 5 : 3)),
  k('half', 'Semicerc cu ac', 'Half dial', [1, 1], [4, 4], [2, 2], (c) => (c > 2 ? 4 : 2)),
  k('twin', 'Două ace', 'Twin needles', [2, 2], [3, 5], [2, 3], (c) => (c > 2 ? 5 : 3)),
  k('strip', 'Bandă de turație', 'Shift strip', [1, 1], [12, 2], [4, 1], () => 2),
  k('bar', 'Bară orizontală', 'Horizontal bar', [1, 1], [4, 2], [2, 1], () => 2),
  k('column', 'Coloană', 'Column', [1, 1], [1, 5], [1, 3], () => 4),
  k('digital', 'Cifre', 'Digits', [1, 1], [3, 2], [1, 1], () => 2),
  k('graph', 'Grafic în timp', 'Time graph', [1, 1], [6, 3], [2, 2], () => 3),
  k('lamp', 'Martor', 'Warning light', [1, 1], [1, 2], [1, 1], () => 2),
  k('list', 'Listă de valori', 'Value list', [1, 8], [3, 4], [2, 2], () => 4),
  k('stats', 'Minim, medie, maxim', 'Low, average, high', [1, 1], [3, 3], [2, 2], () => 2),
  k('gforce', 'Forță G', 'G-force', [1, 1], [3, 5], [2, 3], (c) => (c > 2 ? 5 : 3)),
  k('sprint', 'Cronometru sprint', 'Sprint timer', [1, 1], [4, 4], [3, 3], () => 3),
  k('tires', 'Presiune anvelope', 'Tire pressures', [4, 4], [4, 5], [3, 4], () => 4),
  k('clock', 'Ceas', 'Clock', [0, 0], [2, 2], [1, 1], () => 2),
]
export const kindInfo = (kind: Kind) => KINDS.find((i) => i.kind === kind)!
