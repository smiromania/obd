import { useMemo, useRef, useState } from 'react'
import type { Point } from '../core/live'
import { getSignal } from '../core/signals'
import { convert, niceStep, unitLabel, type UnitSystem } from '../core/units'
import { useStore } from '../app/store'

export function thin(points: Point[], max = 700): Point[] {
  if (points.length <= max) return points
  // Keeps the low and high of each slice, so short peaks stay visible.
  const size = Math.ceil(points.length / (max / 2))
  const out: Point[] = []
  for (let i = 0; i < points.length; i += size) {
    const s = points.slice(i, i + size)
    const lo = s.reduce((a, b) => (b.v < a.v ? b : a))
    const hi = s.reduce((a, b) => (b.v > a.v ? b : a))
    out.push(...(lo.t < hi.t ? [lo, hi] : lo === hi ? [lo] : [hi, lo]))
  }
  return out
}

function buildPath(id: string, points: Point[], from: number, to: number, system: UnitSystem) {
  const s = getSignal(id)
  const unit = s?.unit ?? ''
  const every = s?.every ?? 0
  const pts = thin(points)
  const vals = pts.map((p) => convert(p.v, unit, system))
  let a = Math.min(...vals)
  let b = Math.max(...vals)
  if (!pts.length) [a, b] = [0, 1]
  if (b - a < 1e-6) [a, b] = [a - 1, b + 1]
  const st = niceStep(b - a, 3)
  a = Math.floor(a / st) * st
  b = Math.ceil(b / st) * st
  let d = ''
  pts.forEach((p, i) => {
    const gap = i > 0 && p.t - pts[i - 1].t > Math.max(5000, (to - from) / 40, every * 2500)
    d += `${i && !gap ? 'L' : 'M'}${(((p.t - from) / (to - from)) * 1000).toFixed(1)} ${(100 - ((vals[i] - a) / (b - a)) * 100).toFixed(1)}`
  })
  return { path: d, lo: a, hi: b, step: st }
}

/** One sensor per chart, all sharing the same time axis and crosshair. */
export function TimeChart({ id, points, from, to, cursor, onCursor }: { id: string; points: Point[]; from: number; to: number; cursor: number | null; onCursor: (t: number | null) => void }) {
  const lang = useStore((s) => s.lang)
  const system = useStore((s) => s.units)
  const s = getSignal(id)
  const ref = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState(false)
  const v = (x: number) => convert(x, s?.unit ?? '', system)
  const { path, lo, hi, step } = useMemo(() => buildPath(id, points, from, to, system), [id, points, from, to, system])
  const at = useMemo(() => {
    if (cursor === null || !points.length) return null
    let l = 0
    let r = points.length - 1
    while (l < r) {
      const m = (l + r) >> 1
      if (points[m].t < cursor) l = m + 1
      else r = m
    }
    return l > 0 && cursor - points[l - 1].t < points[l].t - cursor ? points[l - 1] : points[l]
  }, [cursor, points])
  const move = (x: number) => {
    const b = ref.current!.getBoundingClientRect()
    onCursor(from + Math.max(0, Math.min(1, (x - b.left) / b.width)) * (to - from))
  }
  const ticks: number[] = []
  for (let t = lo; t <= hi + step / 100; t += step) ticks.push(t)
  const digits = Math.max(s?.digits ?? 0, step < 1 ? (step < 0.1 ? 2 : 1) : 0)
  const last = at ?? points.at(-1)
  const nudge = (k: number) => onCursor(Math.max(from, Math.min(to, (cursor ?? to) + k * (to - from) * 0.01)))
  return (
    <figure className="tchart">
      <figcaption><span>{s?.name[lang] ?? id}</span><b>{last ? v(last.v).toFixed(s?.digits ?? 1) : '–'} <small>{unitLabel(s?.unit ?? '', system)}</small></b></figcaption>
      <div className="tplot">
        <div className="taxis">{ticks.map((t) => <span key={t} style={{ bottom: `${((t - lo) / (hi - lo)) * 100}%` }}>{t.toFixed(digits)}</span>)}</div>
        <div ref={ref} className="tarea" tabIndex={0} role="img" aria-label={`${s?.name[lang] ?? id}, ${last ? v(last.v).toFixed(s?.digits ?? 1) : '–'} ${unitLabel(s?.unit ?? '', system)}`}
          onPointerMove={(e) => move(e.clientX)} onPointerLeave={() => !focus && onCursor(null)} onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); onCursor(null) }}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') nudge(-1); else if (e.key === 'ArrowRight') nudge(1); else return; e.preventDefault() }}>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
            {ticks.map((t) => <line key={t} x1="0" x2="1000" y1={100 - ((t - lo) / (hi - lo)) * 100} y2={100 - ((t - lo) / (hi - lo)) * 100} className="grid" vectorEffect="non-scaling-stroke" />)}
            <path d={path} className="line" vectorEffect="non-scaling-stroke" />
          </svg>
          {cursor !== null && at && <i className="cross" style={{ left: `${((at.t - from) / (to - from)) * 100}%` }}><i style={{ top: `${100 - ((v(at.v) - lo) / (hi - lo)) * 100}%` }} /></i>}
        </div>
      </div>
    </figure>
  )
}
