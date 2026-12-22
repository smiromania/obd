import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { live } from '../app/connection'
import { useRuntime, useStore } from '../app/store'
import { getSignal, type Signal } from '../core/signals'
import { convert, convertRange, unitLabel } from '../core/units'
import type { WidgetOpts } from './types'

export type Zone = 'ok' | 'warn' | 'crit'

/** Re-renders at most ten times a second and once more when a value goes stale. */
export function useLive(id: string): number | null {
  const sub = useCallback((cb: () => void) => {
    if (!id) return () => {}
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = live.subscribe(id, () => (timer ??= setTimeout(() => ((timer = undefined), cb()), 100)))
    const stale = setInterval(cb, 1000)
    return () => {
      off()
      clearTimeout(timer)
      clearInterval(stale)
    }
  }, [id])
  return useSyncExternalStore(sub, () => (id ? live.get(id) : null))
}

export function useUnsupported(id: string) {
  const [v, set] = useState(false)
  useEffect(() => {
    const check = () => set(live.unsupported.has(id))
    const t = setInterval(check, 800)
    const first = setTimeout(check, 0)
    return () => {
      clearInterval(t)
      clearTimeout(first)
    }
  }, [id])
  return v
}

export function zoneOf(v: number | null, warn?: number, crit?: number, low?: boolean): Zone {
  if (v === null) return 'ok'
  const over = (x?: number) => x !== undefined && (low ? v <= x : v >= x)
  return over(crit) ? 'crit' : over(warn) ? 'warn' : 'ok'
}

export interface Reading {
  signal: Signal | undefined
  value: number | null
  text: string
  unit: string
  label: string
  min: number
  max: number
  /** Position on the scale, 0 to 1. */
  frac: number
  zone: Zone
  warn?: number
  crit?: number
  low?: boolean
  missing: boolean
  digits: number
}

export function limits(s: Signal | undefined, o: WidgetOpts, redline: number) {
  const isRpm = s?.id === 'rpm'
  return {
    min: o.min ?? s?.min ?? 0,
    max: o.max ?? (isRpm ? Math.ceil((redline * 1.12) / 1000) * 1000 : s?.max ?? 100),
    warn: o.warn ?? (isRpm ? redline * 0.92 : s?.warn),
    crit: o.crit ?? (isRpm ? redline : s?.crit),
    low: o.low ?? s?.low,
  }
}

/** Everything a gauge needs for one sensor, already in the driver's units. */
export function useReading(id: string, o: WidgetOpts = {}): Reading {
  const lang = useStore((s) => s.lang)
  const system = useStore((s) => s.units)
  const redline = useStore((s) => s.vehicle.redline)
  useRuntime((s) => s.signalsVersion)
  const raw = useLive(id)
  const missing = useUnsupported(id)
  const s = getSignal(id)
  const l = limits(s, o, redline)
  const unit = s?.unit ?? ''
  const [min, max] = convertRange(l.min, l.max, unit, system)
  const value = raw === null ? null : convert(raw, unit, system)
  const cv = (v?: number) => (v === undefined ? undefined : convert(v, unit, system))
  const digits = o.digits ?? s?.digits ?? 0
  const labels = s?.source.kind === 'ecu' ? s.source.labels : undefined
  return {
    signal: s, value, unit: unitLabel(unit, system), label: o.label || s?.name[lang] || id, min, max, digits, missing,
    text: value === null ? '–' : labels?.[String(raw)] ?? value.toFixed(digits),
    frac: value === null || max === min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min))),
    zone: zoneOf(raw, l.warn, l.crit, l.low), warn: cv(l.warn), crit: cv(l.crit), low: l.low,
  }
}
