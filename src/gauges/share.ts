import { clampBox, settle } from './layout'
import { SKINS } from './skins'
import { KINDS, type Dashboard, type Kind, type Widget, type WidgetOpts } from './types'

export function encodeShare(d: Dashboard) {
  const bytes = new TextEncoder().encode(JSON.stringify({ name: d.name, skin: d.skin, custom: d.custom, widgets: d.widgets.map((w) => ({ ...w, id: undefined })) }))
  let s = ''
  bytes.forEach((b) => (s += String.fromCharCode(b)))
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined)
const tidy = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** Rebuilds a dashboard from outside data field by field, so nothing unexpected gets stored. */
export function sanitize(raw: unknown): Dashboard | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.widgets)) return null
  const widgets: Widget[] = []
  for (const x of r.widgets.slice(0, 60)) {
    if (!x || typeof x !== 'object') continue
    const w = x as Record<string, unknown>
    const info = KINDS.find((k) => k.kind === w.kind)
    if (!info || !Array.isArray(w.signals)) continue
    const signals = w.signals.filter((s): s is string => typeof s === 'string' && s.length < 90).slice(0, info.signals[1])
    if (signals.length < info.signals[0]) continue
    const o = (w.opts && typeof w.opts === 'object' ? w.opts : {}) as Record<string, unknown>
    const opts: WidgetOpts = tidy({
      label: str(o.label, 30), min: num(o.min), max: num(o.max), warn: num(o.warn), crit: num(o.crit), low: typeof o.low === 'boolean' ? o.low : undefined,
      digits: num(o.digits) === undefined ? undefined : Math.min(3, Math.max(0, Math.round(num(o.digits)!))), color: color(o.color), from: num(o.from), to: num(o.to), seconds: num(o.seconds),
    })
    widgets.push(clampBox({ id: crypto.randomUUID().slice(0, 8), kind: w.kind as Kind, signals, x: num(w.x) ?? 0, y: Math.min(200, num(w.y) ?? 0), w: num(w.w) ?? info.size[0], h: num(w.h) ?? info.size[1], opts }))
  }
  const c = (r.custom && typeof r.custom === 'object' ? r.custom : {}) as Record<string, unknown>
  return {
    id: crypto.randomUUID().slice(0, 8), name: str(r.name, 40) || 'Bord', skin: SKINS.some((s) => s.id === r.skin) ? (r.skin as string) : 'petrol',
    custom: tidy({ bg: color(c.bg), face: color(c.face), ink: color(c.ink), needle: color(c.needle) }), widgets: settle(widgets),
  }
}

/** Accepts either a link fragment or the text of a downloaded file. */
export function decodeShare(text: string): Dashboard | null {
  try {
    if (text.trim().startsWith('{')) return sanitize(JSON.parse(text))
    const bin = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
    return sanitize(JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))))
  } catch {
    return null
  }
}
