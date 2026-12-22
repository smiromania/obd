import { useEffect, useRef, useState } from 'react'
import { live } from '../app/connection'
import { useL, useStore } from '../app/store'
import { getSignal } from '../core/signals'
import { convert, unitLabel } from '../core/units'
import type { Skin } from './skins'
import type { Widget } from './types'
import { useLive, useReading, zoneOf, limits, type Reading } from './useValue'

const rad = (d: number) => ((d - 90) * Math.PI) / 180
const polar = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.cos(rad(deg)), cy + r * Math.sin(rad(deg))]
const f1 = (n: number) => n.toFixed(2)
export function arcPath(cx: number, cy: number, r: number, a: number, b: number) {
  const [x1, y1] = polar(cx, cy, r, a)
  const [x2, y2] = polar(cx, cy, r, b)
  return `M${f1(x1)} ${f1(y1)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${f1(x2)} ${f1(y2)}`
}
const fmtTick = (v: number, step: number, big: boolean) => {
  const n = big ? v / 1000 : v
  const s = big ? step / 1000 : step
  return n.toFixed(s < 0.1 ? 2 : s < 1 || (s % 1 && s < 10) ? 1 : 0)
}
const zoneColor = { ok: 'var(--g-ink)', warn: 'var(--g-warn)', crit: 'var(--g-crit)' }

export function describe(r: Reading) {
  return `${r.label}: ${r.value === null ? '–' : r.text} ${r.unit}`.trim()
}

/** Finest 1-2-5 step that keeps the number of labels within the limit. */
function scale(r: Pick<Reading, 'min' | 'max'>, most: number) {
  const span = r.max - r.min
  let step = 10 ** Math.floor(Math.log10(span / most))
  for (const k of [2, 2.5, 2]) if (Math.floor(r.max / step + 1e-6) - Math.ceil(r.min / step - 1e-6) + 1 > most) step *= k
  // Rev counters are read in whole thousands.
  if (r.max >= 3000) step = Math.max(step, 1000)
  const count = (st: number) => {
    const out: number[] = []
    for (let i = Math.ceil(r.min / st - 1e-6); i * st <= r.max + st * 1e-6; i++) out.push(i * st || 0)
    return out
  }
  const majors = count(step)
  const lead = Math.round(step / 10 ** Math.floor(Math.log10(step) + 1e-6))
  const minor = step / (lead === 2 ? 4 : 5)
  const minors = count(minor).filter((v) => !majors.some((m) => Math.abs(m - v) < minor * 0.1))
  return { step, majors, minors, big: r.max >= 3000 }
}

/** Danger zone drawn on the scale, on the low or high side. */
function zoneSpan(r: Reading): [number, number] | null {
  const edge = r.crit ?? r.warn
  if (edge === undefined || edge <= r.min || edge >= r.max) return null
  const f = (edge - r.min) / (r.max - r.min)
  return r.low ? [0, f] : [f, 1]
}

function Needle({ skin, angle, length, cx = 100, cy = 100, color }: { skin: Skin; angle: number; length: number; cx?: number; cy?: number; color?: string }) {
  const L = length
  const d = {
    taper: `M${cx - 3.2} ${cy + 16}L${cx - 1} ${cy - L}L${cx + 1} ${cy - L}L${cx + 3.2} ${cy + 16}Z`,
    blade: `M${cx - 2.6} ${cy + 20}L${cx - 2.6} ${cy - L + 9}L${cx} ${cy - L}L${cx + 2.6} ${cy - L + 9}L${cx + 2.6} ${cy + 20}Z`,
    paddle: `M${cx - 2} ${cy}L${cx - 3.6} ${cy - L * 0.55}L${cx - 1.4} ${cy - L}L${cx + 1.4} ${cy - L}L${cx + 3.6} ${cy - L * 0.55}L${cx + 2} ${cy}Z`,
    line: `M${cx - 1.1} ${cy + 12}L${cx - 1.1} ${cy - L}L${cx + 1.1} ${cy - L}L${cx + 1.1} ${cy + 12}Z`,
  }[skin.needleShape]
  return (
    <g className="needle" style={{ transform: `rotate(${angle}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
      <path d={d} fill={color ?? 'var(--g-needle)'} />
    </g>
  )
}

function Tick({ skin, cx, cy, r, deg, major }: { skin: Skin; cx: number; cy: number; r: number; deg: number; major: boolean }) {
  if (skin.ticks === 'dot') {
    const [x, y] = polar(cx, cy, r - 4, deg)
    return <circle cx={f1(x)} cy={f1(y)} r={major ? 2.4 : 1} fill="var(--g-ink)" />
  }
  const len = major ? { line: 12, block: 11, fine: 9 }[skin.ticks] : { line: 6, block: 6, fine: 5 }[skin.ticks]
  const width = major ? { line: 2.2, block: 4, fine: 1.2 }[skin.ticks] : { line: 1, block: 1.6, fine: 0.7 }[skin.ticks]
  const [x1, y1] = polar(cx, cy, r, deg)
  const [x2, y2] = polar(cx, cy, r - len, deg)
  return <line x1={f1(x1)} y1={f1(y1)} x2={f1(x2)} y2={f1(y2)} stroke="var(--g-ink)" strokeWidth={width} opacity={major ? 1 : 0.7} />
}

export function DialView({ r, skin, color }: { r: Reading; skin: Skin; color?: string }) {
  const [a0, a1] = skin.sweep
  const at = (f: number) => a0 + (a1 - a0) * f
  const pos = (v: number) => at((v - r.min) / (r.max - r.min))
  const s = scale(r, 13)
  const out = skin.numerals === 'out'
  const R = out ? 74 : 90
  const z = zoneSpan(r)
  const longest = Math.max(...s.majors.map((v) => fmtTick(v, s.step, s.big).length))
  const size = longest > 3 ? 11 : longest > 2 ? 13 : s.majors.length > 10 ? 14 : 16
  const nr = out ? 86 : (skin.ticks === 'dot' ? 74 : 71) - Math.max(0, longest - 2) * 3.5
  return (
    <svg viewBox="0 0 200 200" className="g-svg" role="img" aria-label={describe(r)}>
      {skin.square ? <rect x="1" y="1" width="198" height="198" fill="var(--g-face)" /> : <circle cx="100" cy="100" r="98" fill="var(--g-face)" stroke="var(--g-rim)" strokeWidth="2.5" />}
      {z && <path d={arcPath(100, 100, R - 2, at(z[0]), at(z[1]))} fill="none" stroke="var(--g-crit)" strokeWidth="4" />}
      {s.minors.map((v) => <Tick key={v} skin={skin} cx={100} cy={100} r={R} deg={pos(v)} major={false} />)}
      {s.majors.map((v) => {
        const [x, y] = polar(100, 100, nr, pos(v))
        return (
          <g key={v}>
            <Tick skin={skin} cx={100} cy={100} r={R} deg={pos(v)} major />
            <text x={f1(x)} y={f1(y)} className="g-num" fontSize={size} fill="var(--g-ink)">{fmtTick(v, s.step, s.big)}</text>
          </g>
        )
      })}
      <text x="100" y="66" className="g-cap" fontSize="9.5" fill="var(--g-dim)">{s.big ? `${r.unit} × 1000` : r.unit}</text>
      <Needle skin={skin} angle={at(r.frac)} length={out ? 62 : 74} color={color} />
      {skin.hub > 0 && <circle cx="100" cy="100" r={skin.hub} fill="var(--g-rim)" />}
      <text x="100" y="146" className="g-val" fontSize="25" fill={zoneColor[r.zone]}>{r.text}</text>
      <text x="100" y={a1 - a0 > 262 ? 166 : 170} className="g-cap" fontSize={r.label.length > 20 ? 8 : 10} fill="var(--g-dim)">{r.label.length > 26 ? r.label.slice(0, 25) + '…' : r.label}</text>
    </svg>
  )
}

const Dial = ({ w, skin }: Props) => <DialView r={useReading(w.signals[0], w.opts)} skin={skin} color={w.opts.color} />

function Arc({ w, skin }: Props) {
  const r = useReading(w.signals[0], w.opts)
  const total = 240
  const zero = r.min < 0 && r.max > 0 ? -r.min / (r.max - r.min) : 0
  const [f0, f1_] = r.frac < zero ? [r.frac, zero] : [zero, r.frac]
  const len = ((2 * Math.PI * 80) / 360) * total
  const z = zoneSpan(r)
  const cap = skin.square ? 'butt' : 'round'
  return (
    <svg viewBox="0 0 200 176" className="g-svg" role="img" aria-label={describe(r)}>
      <path d={arcPath(100, 100, 80, -120, 120)} fill="none" stroke="var(--g-track)" strokeWidth="15" strokeLinecap={cap} />
      {z && <path d={arcPath(100, 100, 92, -120 + total * z[0], -120 + total * z[1])} fill="none" stroke="var(--g-crit)" strokeWidth="2.5" />}
      {r.value !== null && (
        <path className="g-fill" d={arcPath(100, 100, 80, -120, 120)} fill="none" strokeWidth="15" strokeLinecap={f1_ - f0 > 0.004 ? cap : 'butt'}
          stroke={r.zone === 'ok' ? (w.opts.color ?? 'var(--g-needle)') : zoneColor[r.zone]} strokeDasharray={`${f1((f1_ - f0) * len)} ${f1(len * 2)}`} strokeDashoffset={f1(-f0 * len)} />
      )}
      <text x="100" y="104" className="g-val" fontSize={r.text.length > 5 ? 32 : 44} fill={r.zone === 'ok' ? 'var(--g-on-bg)' : zoneColor[r.zone]}>{r.text}</text>
      <text x="100" y="130" className="g-cap" fontSize="14" fill="var(--g-on-bg)">{r.unit}</text>
      <text x="100" y="166" className="g-cap" fontSize={r.label.length > 22 ? 11 : 13} fill="var(--g-on-bg)">{r.label}</text>
    </svg>
  )
}

function Half({ w, skin }: Props) {
  const r = useReading(w.signals[0], w.opts)
  const at = (f: number) => -84 + 168 * f
  const s = scale(r, 9)
  const z = zoneSpan(r)
  return (
    <svg viewBox="0 0 200 128" className="g-svg" role="img" aria-label={describe(r)}>
      <path d={skin.square ? 'M1 1H199V127H1Z' : 'M3 106A97 97 0 0 1 197 106V121Q197 126 192 126H8Q3 126 3 121Z'} fill="var(--g-face)" stroke="var(--g-rim)" strokeWidth="2" />
      {z && <path d={arcPath(100, 104, 86, at(z[0]), at(z[1]))} fill="none" stroke="var(--g-crit)" strokeWidth="4" />}
      {s.minors.map((v) => <Tick key={v} skin={skin} cx={100} cy={104} r={88} deg={at((v - r.min) / (r.max - r.min))} major={false} />)}
      {s.majors.map((v) => {
        const deg = at((v - r.min) / (r.max - r.min))
        const [x, y] = polar(100, 104, 66, deg)
        return (
          <g key={v}>
            <Tick skin={skin} cx={100} cy={104} r={88} deg={deg} major />
            <text x={f1(x)} y={f1(y)} className="g-num" fontSize="12" fill="var(--g-ink)">{fmtTick(v, s.step, s.big)}</text>
          </g>
        )
      })}
      <Needle skin={skin} angle={at(r.frac)} length={78} cy={104} color={w.opts.color} />
      <rect x="4.5" y="103" width="191" height="21" rx={skin.square ? 0 : 3} fill="var(--g-face)" />
      <text x="12" y="114" className="g-cap" style={{ textAnchor: 'start' }} fontSize={r.label.length > 20 ? 8.5 : 11} fill="var(--g-dim)">{r.label}</text>
      <text x="188" y="114" className="g-val" style={{ textAnchor: 'end' }} fontSize="16" fill={zoneColor[r.zone]}>{r.text} <tspan fontSize="10" fill="var(--g-dim)" style={{ fontFamily: 'var(--font-num)' }}>{s.big ? '' : r.unit}</tspan></text>
    </svg>
  )
}

function Twin({ w, skin }: Props) {
  const a = useReading(w.signals[0], w.opts)
  const b = useReading(w.signals[1] ?? w.signals[0])
  const side = (r: Reading, dir: 1 | -1) => {
    const at = (f: number) => dir * (152 - 124 * f)
    const s = scale(r, 6)
    const cx = 100 + dir * 6
    return (
      <g>
        {s.majors.map((v) => {
          const deg = at((v - r.min) / (r.max - r.min))
          const [x, y] = polar(cx, 100, 66, deg)
          return (
            <g key={v}>
              <Tick skin={skin} cx={cx} cy={100} r={86} deg={deg} major />
              <text x={f1(x)} y={f1(y)} className="g-num" fontSize="11" fill="var(--g-ink)">{fmtTick(v, s.step, s.big)}</text>
            </g>
          )
        })}
        <Needle skin={skin} angle={at(r.frac)} length={76} cx={cx} />
        <text x={100 + dir * 34} y="105" className="g-val" fontSize="17" fill={zoneColor[r.zone]}>{r.text}</text>
        <text x={100 + dir * 34} y="121" className="g-cap" fontSize="9" fill="var(--g-dim)">{r.signal?.short}</text>
      </g>
    )
  }
  return (
    <svg viewBox="0 0 200 200" className="g-svg" role="img" aria-label={`${describe(a)}, ${describe(b)}`}>
      {skin.square ? <rect x="1" y="1" width="198" height="198" fill="var(--g-face)" /> : <circle cx="100" cy="100" r="98" fill="var(--g-face)" stroke="var(--g-rim)" strokeWidth="2.5" />}
      {side(a, -1)}
      {side(b, 1)}
    </svg>
  )
}

function Strip({ w }: Props) {
  const r = useReading(w.signals[0], w.opts)
  const N = 40
  const lit = Math.round(r.frac * N)
  const zone = (i: number) => {
    const v = r.min + ((i + 1) / N) * (r.max - r.min)
    return zoneOf(v, r.warn, r.crit, r.low)
  }
  const s = scale(r, 13)
  return (
    <div className={`g-strip ${r.zone === 'crit' ? 'is-shift' : ''}`} role="img" aria-label={describe(r)}>
      <div className="g-cells">
        {Array.from({ length: N }, (_, i) => <i key={i} data-zone={zone(i)} className={r.value !== null && i < lit ? 'on' : ''} />)}
      </div>
      <div className="g-scale">
        {s.majors.map((v) => <span key={v} style={{ left: `${((v - r.min) / (r.max - r.min)) * 100}%` }}>{fmtTick(v, s.step, s.big)}</span>)}
      </div>
    </div>
  )
}

function Bar({ w }: Props) {
  const r = useReading(w.signals[0], w.opts)
  const zero = r.min < 0 && r.max > 0 ? -r.min / (r.max - r.min) : 0
  const z = zoneSpan(r)
  return (
    <div className="g-bar" role="img" aria-label={describe(r)}>
      <div className="g-row"><span className="g-label">{r.label}</span><span className="g-read" data-zone={r.zone}><b>{r.text}</b> <small>{r.unit}</small></span></div>
      <div className="g-track">
        <i style={{ left: `${Math.min(zero, r.frac) * 100}%`, width: `${Math.abs(r.frac - zero) * 100}%`, background: r.zone === 'ok' ? (w.opts.color ?? 'var(--g-needle)') : zoneColor[r.zone], opacity: r.value === null ? 0 : 1 }} />
        {z && <em style={{ left: `${z[0] * 100}%`, width: `${(z[1] - z[0]) * 100}%` }} />}
      </div>
    </div>
  )
}

function Column({ w }: Props) {
  const r = useReading(w.signals[0], w.opts)
  return (
    <div className="g-column" role="img" aria-label={describe(r)}>
      <span className="g-read" data-zone={r.zone}><b>{r.text}</b></span>
      <div className="g-vtrack"><i style={{ height: `${r.frac * 100}%`, background: r.zone === 'ok' ? (w.opts.color ?? 'var(--g-needle)') : zoneColor[r.zone], opacity: r.value === null ? 0 : 1 }} /></div>
      <span className="g-label">{w.opts.label || r.signal?.short}</span>
    </div>
  )
}

function Digital({ w, skin }: Props) {
  const r = useReading(w.signals[0], w.opts)
  const ghost = skin.font === 'seg' && r.text !== '–'
  // A real display keeps its width, so the digits do not jump.
  const chars = Math.max(2, r.text.replace('.', '').length)
  return (
    <div className="g-digital" role="img" aria-label={describe(r)} style={{ '--chars': chars } as React.CSSProperties}>
      <span className="g-label">{r.label}</span>
      <span className="g-big" data-zone={r.zone} style={r.zone === 'ok' && w.opts.color ? { color: w.opts.color } : undefined}>
        {ghost && <span className="g-ghost" aria-hidden>{r.text.replace(/\d/g, '8')}</span>}
        <span>{r.text}</span>
      </span>
      <span className="g-unit">{r.unit}</span>
    </div>
  )
}

function Graph({ w }: Props) {
  const r = useReading(w.signals[0], w.opts)
  const system = useStore((s) => s.units)
  const span = (w.opts.seconds ?? 60) * 1000
  const now = r.value === null ? live.lastTime(w.signals[0]) : live.lastTime(w.signals[0])
  const pts = live.points(w.signals[0]).filter((p) => p.t >= now - span)
  const y = (v: number) => 100 - Math.max(0, Math.min(1, (convert(v, r.signal?.unit ?? '', system) - r.min) / (r.max - r.min))) * 100
  let d = ''
  pts.forEach((p, i) => {
    // Gaps stay gaps: a dropped link is not drawn as a straight line.
    const gap = i > 0 && p.t - pts[i - 1].t > 4000 + (r.signal?.every ?? 0) * 1500
    d += `${i && !gap ? 'L' : 'M'}${f1(((p.t - now + span) / span) * 300)} ${f1(y(p.v))}`
  })
  const mid = (r.min + r.max) / 2
  const n = (v: number) => v.toFixed(r.max - r.min < 5 ? 1 : 0)
  return (
    <div className="g-graph" role="img" aria-label={describe(r)}>
      <div className="g-row"><span className="g-label">{r.label}</span><span className="g-read" data-zone={r.zone}><b>{r.text}</b> <small>{r.unit}</small></span></div>
      <div className="g-plot">
        <div className="g-axis"><span>{n(r.max)}</span><span>{n(mid)}</span><span>{n(r.min)}</span></div>
        <svg viewBox="0 0 300 100" preserveAspectRatio="none">
          {[0, 50, 100].map((g) => <line key={g} x1="0" x2="300" y1={g} y2={g} stroke="var(--g-track)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          <path d={d} fill="none" stroke={w.opts.color ?? 'var(--g-needle)'} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </div>
  )
}

function Lamp({ w }: Props) {
  const r = useReading(w.signals[0], w.opts)
  return (
    <div className="g-lamp" role="img" aria-label={describe(r)}>
      <i data-zone={r.value === null ? 'off' : r.zone} />
      <span className="g-read"><b>{r.text}</b></span>
      <span className="g-label">{w.opts.label || r.signal?.short}</span>
    </div>
  )
}

function ListRow({ id }: { id: string }) {
  const r = useReading(id)
  return <tr><th scope="row">{r.label}</th><td data-zone={r.zone}>{r.text}</td><td>{r.unit}</td></tr>
}
const List = ({ w }: Props) => <div className="g-list"><table><tbody>{w.signals.map((s) => <ListRow key={s} id={s} />)}</tbody></table></div>

function Stats({ w }: Props) {
  const L = useL()
  const r = useReading(w.signals[0], w.opts)
  const system = useStore((s) => s.units)
  const e = live.extremes.get(w.signals[0])
  const show = (v?: number) => (v === undefined ? '–' : convert(v, r.signal?.unit ?? '', system).toFixed(r.digits))
  return (
    <div className="g-stats">
      <span className="g-label">{r.label}{r.unit && `, ${r.unit}`}</span>
      <dl>
        <div><dt>{L('Minim', 'Low')}</dt><dd>{show(e?.min)}</dd></div>
        <div><dt>{L('Medie', 'Average')}</dt><dd>{show(e && e.sum / e.n)}</dd></div>
        <div><dt>{L('Maxim', 'High')}</dt><dd>{show(e?.max)}</dd></div>
      </dl>
    </div>
  )
}

function GForce({ w, skin }: Props) {
  const L = useL()
  const r = useReading(w.signals[0], { ...w.opts, min: -1, max: 1 })
  const y = 100 - (r.value ?? 0) * 78
  const e = live.extremes.get(w.signals[0])
  return (
    <svg viewBox="0 0 200 200" className="g-svg" role="img" aria-label={describe(r)}>
      {skin.square ? <rect x="1" y="1" width="198" height="198" fill="var(--g-face)" /> : <circle cx="100" cy="100" r="98" fill="var(--g-face)" stroke="var(--g-rim)" strokeWidth="2.5" />}
      {[39, 78].map((x) => <circle key={x} cx="100" cy="100" r={x} fill="none" stroke="var(--g-track)" strokeWidth="1.5" />)}
      <path d="M100 14V186M14 100H186" stroke="var(--g-track)" strokeWidth="1.5" />
      <text x="106" y="66" className="g-cap" style={{ textAnchor: 'start' }} fontSize="9" fill="var(--g-dim)">0.5</text>
      <text x="106" y="27" className="g-cap" style={{ textAnchor: 'start' }} fontSize="9" fill="var(--g-dim)">1 g</text>
      {e && <path d={`M92 ${f1(100 - e.max * 78)}H108M92 ${f1(100 - e.min * 78)}H108`} stroke="var(--g-dim)" strokeWidth="3" />}
      <circle className="g-dot" cx="100" cy="0" r="9" fill={w.opts.color ?? 'var(--g-needle)'} style={{ transform: `translateY(${f1(y)}px)` }} />
      <text x="146" y="138" className="g-val" fontSize="22" fill="var(--g-ink)">{r.text}</text>
      <text x="54" y="138" className="g-cap" fontSize="10" fill="var(--g-dim)">{(r.value ?? 0) < -0.05 ? L('frânare', 'braking') : L('accelerare', 'accelerating')}</text>
    </svg>
  )
}

interface Run { phase: 'wait' | 'armed' | 'run' | 'done'; start: number; time: number; best: number | null }

/** Interpolates the crossing moment between samples, because cars report speed only a few times a second. */
export function crossing(a: { t: number; v: number }, b: { t: number; v: number }, level: number) {
  return b.v === a.v ? b.t : a.t + ((level - a.v) / (b.v - a.v)) * (b.t - a.t)
}

function Sprint({ w }: Props) {
  const L = useL()
  const system = useStore((s) => s.units)
  const from = w.opts.from ?? 0
  const to = w.opts.to ?? 100
  const run = useRef<Run>({ phase: 'wait', start: 0, time: 0, best: null })
  const prev = useRef<{ t: number; v: number } | null>(null)
  const [view, setView] = useState<Run>({ phase: 'wait', start: 0, time: 0, best: null })
  useLive('speed')
  useEffect(() => {
    const on = (id: string, p: { t: number; v: number }) => {
      if (id !== 'speed') return
      const r = run.current
      const a = prev.current
      prev.current = p
      if (a && p.t - a.t > 2500) r.phase = 'wait'
      else if (from === 0 ? p.v === 0 : p.v < from) r.phase = 'armed'
      else if (a && r.phase === 'armed') {
        r.phase = 'run'
        r.start = from === 0 ? a.t : crossing(a, p, from)
      }
      if (r.phase === 'run' && a) {
        r.time = p.t - r.start
        if (p.v >= to) {
          r.time = crossing(a, p, to) - r.start
          r.phase = 'done'
          r.best = r.best === null ? r.time : Math.min(r.best, r.time)
        } else if (p.v < a.v - 8) r.phase = 'wait'
      }
      setView({ ...r })
    }
    live.listeners.add(on)
    return () => void live.listeners.delete(on)
  }, [from, to])
  const v = (x: number) => Math.round(convert(x, 'km/h', system))
  const status = {
    wait: from ? L(`Coboară sub ${v(from)}`, `Slow below ${v(from)}`) : L('Oprește complet', 'Come to a stop'),
    armed: L('Pregătit', 'Ready'), run: L('Cronometrez', 'Timing'), done: L('Gata', 'Done'),
  }[view.phase]
  return (
    <div className="g-sprint" data-phase={view.phase}>
      <span className="g-label">{v(from)}–{v(to)} {unitLabel('km/h', system)}</span>
      <span className="g-big">{view.time ? (view.time / 1000).toFixed(1) : '–'}<small> s</small></span>
      <span className="g-row"><span>{status}</span><span>{L('Cel mai bun', 'Best')} {view.best ? (view.best / 1000).toFixed(1) + ' s' : '–'}</span></span>
    </div>
  )
}

function Tire({ id, x, y }: { id: string; x: number; y: number }) {
  const r = useReading(id)
  const right = x > 80
  return (
    <g>
      <rect x={x} y={y} width="16" height="42" rx="4" fill={r.value === null ? 'var(--g-track)' : r.zone === 'ok' ? 'var(--g-ok)' : zoneColor[r.zone]} />
      <text x={right ? x + 24 : x - 8} y={y + 16} className="g-val" style={{ textAnchor: right ? 'start' : 'end' }} fontSize="22" fill={r.zone === 'ok' ? 'var(--g-on-bg)' : zoneColor[r.zone]}>{r.text}</text>
      <text x={right ? x + 24 : x - 8} y={y + 35} className="g-cap" style={{ textAnchor: right ? 'start' : 'end' }} fontSize="11" fill="var(--g-on-bg)">{r.unit}</text>
    </g>
  )
}
function Tires({ w }: Props) {
  const L = useL()
  const [a, b, c, d] = w.signals
  return (
    <svg viewBox="-20 0 200 200" className="g-svg" role="img" aria-label={L('Presiunea în anvelope', 'Tire pressures')}>
      <path d="M58 44Q58 14 80 14Q102 14 102 44V158Q102 184 80 184Q58 184 58 158Z" fill="var(--g-face)" stroke="var(--g-rim)" strokeWidth="2" />
      <path d="M64 62Q80 52 96 62L93 78H67ZM67 136H93L96 152Q80 158 64 152Z" fill="var(--g-track)" />
      <Tire id={a} x={38} y={32} /><Tire id={b} x={106} y={32} /><Tire id={c} x={38} y={126} /><Tire id={d} x={106} y={126} />
    </svg>
  )
}

function Clock({ skin }: Props) {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => set(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  const text = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return (
    <div className="g-digital" style={{ '--chars': 4.4 } as React.CSSProperties}>
      <span className="g-big">{skin.font === 'seg' && <span className="g-ghost" aria-hidden>88:88</span>}<span>{text}</span></span>
    </div>
  )
}

interface Props { w: Widget; skin: Skin }
const MAP: Record<Widget['kind'], (p: Props) => React.ReactNode> = {
  dial: Dial, arc: Arc, half: Half, twin: Twin, strip: Strip, bar: Bar, column: Column, digital: Digital, graph: Graph,
  lamp: Lamp, list: List, stats: Stats, gforce: GForce, sprint: Sprint, tires: Tires, clock: Clock,
}

export function Gauge({ w, skin }: Props) {
  const L = useL()
  const C = MAP[w.kind]
  const lone = w.signals.length === 1 && w.kind !== 'sprint'
  return (
    <>
      <C w={w} skin={skin} />
      {lone && <Missing id={w.signals[0]} text={L('Mașina nu raportează', 'Not reported by this car')} />}
    </>
  )
}

function Missing({ id, text }: { id: string; text: string }) {
  const r = useReading(id)
  const empty = id.startsWith('m:') && getSignal(id)?.source.kind === 'calc'
  return r.value === null && (r.missing || empty) ? <span className="g-missing">{text}</span> : null
}

export { limits }
