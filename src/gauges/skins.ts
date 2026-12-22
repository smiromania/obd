import type { SkinOverride } from './types'

export interface Skin {
  id: string
  name: { ro: string; en: string }
  bg: string
  face: string
  rim: string
  ink: string
  dim: string
  needle: string
  track: string
  warn: string
  crit: string
  ok: string
  font: 'barlow' | 'b612' | 'seg'
  /** Start and end angle, degrees clockwise from the top. */
  sweep: [number, number]
  ticks: 'line' | 'block' | 'dot' | 'fine'
  numerals: 'in' | 'out'
  needleShape: 'taper' | 'blade' | 'paddle' | 'line'
  hub: number
  square?: boolean
}

export const SKINS: Skin[] = [
  { id: 'petrol', name: { ro: 'Silverstone', en: 'Silverstone' }, bg: '#273E5E', face: '#121C2C', rim: '#6D6D6D', ink: '#FFFFFF', dim: '#B9C4D1', needle: '#3892D0', track: '#26555D', warn: '#FFC04D', crit: '#FF7A70', ok: '#6CC7D1', font: 'barlow', sweep: [-130, 130], ticks: 'line', numerals: 'in', needleShape: 'taper', hub: 9 },
  { id: 'clasic', name: { ro: 'Clasic negru', en: 'Classic black' }, bg: '#2B2825', face: '#0D0D0C', rim: '#5B5650', ink: '#F7F5EE', dim: '#B5AFA5', needle: '#FF5226', track: '#3A3733', warn: '#FFB62E', crit: '#FF4B3A', ok: '#5CC878', font: 'barlow', sweep: [-135, 135], ticks: 'block', numerals: 'in', needleShape: 'paddle', hub: 13 },
  { id: 'alb', name: { ro: 'Cadran alb', en: 'White dial' }, bg: '#AEB7BC', face: '#FBFBF8', rim: '#7F8A90', ink: '#16191B', dim: '#4E585D', needle: '#D41F0C', track: '#D5DADC', warn: '#B36B00', crit: '#C8190A', ok: '#1F7F45', font: 'barlow', sweep: [-125, 125], ticks: 'line', numerals: 'in', needleShape: 'blade', hub: 11 },
  { id: 'lcd', name: { ro: 'Digital 1985', en: 'Digital 1985' }, bg: '#0B2320', face: '#0F2C28', rim: '#1D4A43', ink: '#7CF5D2', dim: '#58B79F', needle: '#7CF5D2', track: '#1A413A', warn: '#FFC247', crit: '#FF7A5C', ok: '#7CF5D2', font: 'seg', sweep: [-110, 110], ticks: 'block', numerals: 'out', needleShape: 'line', hub: 0, square: true },
  { id: 'chihlimbar', name: { ro: 'Chihlimbar', en: 'Amber' }, bg: '#1E1208', face: '#150C05', rim: '#4A2B10', ink: '#FF9A3D', dim: '#C57A35', needle: '#FF5A2A', track: '#3D2410', warn: '#FFD166', crit: '#FF4E3D', ok: '#FF9A3D', font: 'barlow', sweep: [-120, 120], ticks: 'fine', numerals: 'in', needleShape: 'line', hub: 10 },
  { id: 'albastru', name: { ro: 'Albastru de noapte', en: 'Night blue' }, bg: '#0A1240', face: '#070D30', rim: '#22308A', ink: '#8EA6FF', dim: '#7C8FDD', needle: '#FF4545', track: '#1D2A73', warn: '#FFC04D', crit: '#FF5A5A', ok: '#6FE0A8', font: 'barlow', sweep: [-135, 135], ticks: 'line', numerals: 'out', needleShape: 'taper', hub: 12 },
  { id: 'circuit', name: { ro: 'Circuit', en: 'Circuit' }, bg: '#3A3F46', face: '#FFD21F', rim: '#1C1F23', ink: '#17181A', dim: '#4A4316', needle: '#B80D0D', track: '#D9AE00', warn: '#8A3B00', crit: '#B80D0D', ok: '#17181A', font: 'barlow', sweep: [-150, 105], ticks: 'block', numerals: 'in', needleShape: 'blade', hub: 14 },
  { id: 'soare', name: { ro: 'Soare puternic', en: 'Bright sun' }, bg: '#FFFFFF', face: '#FFFFFF', rim: '#000000', ink: '#000000', dim: '#333333', needle: '#0050B8', track: '#D0D0D0', warn: '#8A4B00', crit: '#B30000', ok: '#006B2D', font: 'b612', sweep: [-130, 130], ticks: 'block', numerals: 'in', needleShape: 'blade', hub: 10 },
  { id: 'noapte', name: { ro: 'Vedere de noapte', en: 'Night vision' }, bg: '#000000', face: '#000000', rim: '#4A100C', ink: '#E4483A', dim: '#CF4A3D', needle: '#E4483A', track: '#3A0C09', warn: '#FF8A5C', crit: '#FFD0C4', ok: '#E4483A', font: 'b612', sweep: [-120, 120], ticks: 'fine', numerals: 'in', needleShape: 'line', hub: 7 },
  { id: 'retro', name: { ro: 'Epocă 1962', en: 'Vintage 1962' }, bg: '#2F4A41', face: '#EFE7D2', rim: '#A79A78', ink: '#2A2A22', dim: '#5E5A47', needle: '#A3240F', track: '#D3C8A9', warn: '#8F5400', crit: '#A3240F', ok: '#2F6B4A', font: 'barlow', sweep: [-140, 140], ticks: 'dot', numerals: 'in', needleShape: 'taper', hub: 12 },
]

export const FONTS = {
  barlow: '"Barlow Semi Condensed", sans-serif',
  b612: '"B612", sans-serif',
  seg: '"DSEG7", "Barlow Semi Condensed", sans-serif',
}

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
export const mix = (a: string, b: string, f: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('')

export function resolveSkin(id: string, o: SkinOverride = {}): Skin {
  const base = SKINS.find((s) => s.id === id) ?? SKINS[0]
  const s = { ...base, ...Object.fromEntries(Object.entries(o).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v ?? ''))) } as Skin
  if (o.face || o.ink) {
    // Text must stay readable on any face the driver picks.
    if (contrast(s.ink, s.face) < 4.5) s.ink = lum(s.face) > 0.18 ? '#111111' : '#FFFFFF'
    s.dim = mix(s.ink, s.face, 0.25)
    s.track = mix(s.face, s.ink, 0.2)
    s.rim = mix(s.face, s.ink, 0.35)
  }
  return s
}

/** Text placed directly on the dashboard background, outside any dial. */
export const onBg = (s: Skin) => (contrast(s.ink, s.bg) >= 4.5 ? s.ink : lum(s.bg) > 0.18 ? '#101416' : '#F5F7F7')

export const skinVars = (s: Skin) => ({
  '--g-bg': s.bg, '--g-face': s.face, '--g-rim': s.rim, '--g-ink': s.ink, '--g-dim': s.dim, '--g-needle': s.needle,
  '--g-track': s.track, '--g-warn': s.warn, '--g-crit': s.crit, '--g-ok': s.ok, '--g-font': FONTS[s.font], '--g-on-bg': onBg(s),
  '--g-radius': s.square ? '0px' : '6px',
}) as React.CSSProperties
