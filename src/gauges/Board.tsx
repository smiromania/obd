import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Gauge } from './Gauges'
import { clampBox, phoneLayout, rowsOf, settle } from './layout'
import { resolveSkin, skinVars } from './skins'
import { COLS, kindInfo, type Dashboard, type Widget } from './types'
import { useL, useStore } from '../app/store'
import { getSignal } from '../core/signals'

const GAP = 10

interface BoardProps {
  board: Dashboard
  edit?: boolean
  selected?: string | null
  onSelect?: (id: string | null) => void
  onChange?: (widgets: Widget[]) => void
  fill?: boolean
}

type Drag = { id: string; mode: 'move' | 'size'; px: number; py: number; from: Widget; base: Widget[] }

export function Board({ board, edit, selected, onSelect, onChange, fill }: BoardProps) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [draft, setDraft] = useState<Widget[] | null>(null)
  const drag = useRef<Drag | null>(null)
  const skin = useMemo(() => resolveSkin(board.skin, board.custom), [board.skin, board.custom])

  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const s = getComputedStyle(el)
      setSize({ w: el.clientWidth - parseFloat(s.paddingLeft) * 2, h: el.clientHeight - parseFloat(s.paddingTop) * 2 })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const phone = size.w > 0 && size.w < 640
  const list = draft ?? board.widgets
  const shown = phone ? phoneLayout(list) : list
  const cols = phone ? 4 : COLS
  const colW = (size.w - GAP * (cols - 1)) / cols
  const rows = rowsOf(shown)
  const natural = phone ? Math.max(48, colW * 0.66) : (colW - GAP) / 2
  const fitted = (size.h - GAP * (rows - 1)) / Math.max(1, rows)
  // Rows shrink or stretch to fill the screen, within limits that keep gauges readable.
  const rowH = phone && !fill ? natural : Math.max(phone ? 34 : 30, Math.min(fitted, natural * 1.5))
  const box = (w: Widget) => ({ left: w.x * (colW + GAP), top: w.y * (rowH + GAP), width: w.w * colW + (w.w - 1) * GAP, height: w.h * rowH + (w.h - 1) * GAP })

  useEffect(() => {
    if (!edit) return
    const move = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const dx = Math.round((e.clientX - d.px) / (colW + GAP))
      const dy = Math.round((e.clientY - d.py) / (rowH + GAP))
      const next = clampBox(d.mode === 'move' ? { ...d.from, x: d.from.x + dx, y: d.from.y + dy } : { ...d.from, w: Math.min(COLS - d.from.x, d.from.w + dx), h: d.from.h + dy })
      setDraft(settle(d.base.map((w) => (w.id === d.id ? next : w)), d.id))
    }
    const up = () => {
      if (!drag.current) return
      drag.current = null
      setDraft((cur) => {
        if (cur) queueMicrotask(() => onChange?.(cur))
        return null
      })
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
    }
  }, [edit, colW, rowH, onChange])

  const start = (e: React.PointerEvent, w: Widget, mode: Drag['mode']) => {
    onSelect?.(w.id)
    if (phone || e.button) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).closest<HTMLElement>('.widget')?.focus()
    drag.current = { id: w.id, mode, px: e.clientX, py: e.clientY, from: w, base: board.widgets }
  }

  const key = (e: React.KeyboardEvent, w: Widget) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      return onSelect?.(w.id)
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      onSelect?.(null)
      return onChange?.(settle(board.widgets.filter((x) => x.id !== w.id)))
    }
    if (!step) return
    e.preventDefault()
    if (phone) {
      const i = board.widgets.findIndex((x) => x.id === w.id)
      const j = i + (step[0] || step[1])
      if (j < 0 || j >= board.widgets.length) return
      const next = [...board.widgets]
      ;[next[i], next[j]] = [next[j], next[i]]
      return onChange?.(next)
    }
    let moved = clampBox(e.shiftKey ? { ...w, w: w.w + step[0], h: w.h + step[1] } : { ...w, x: w.x + step[0], y: w.y + step[1] })
    let next = settle(board.widgets.map((x) => (x.id === w.id ? moved : x)), w.id)
    if (!e.shiftKey && step[1] > 0 && next.find((x) => x.id === w.id)!.y === w.y) {
      // Gravity would undo a single step down, so the widget jumps past the one below it.
      const below = board.widgets.filter((x) => x.y >= w.y + w.h && x.x < w.x + w.w && w.x < x.x + x.w).sort((a, b) => a.y - b.y)[0]
      if (below) {
        moved = { ...w, y: below.y + below.h - w.h + 1 }
        next = settle(board.widgets.map((x) => (x.id === w.id ? moved : x.id === below.id ? { ...x, y: w.y } : x)), below.id)
      }
    }
    onChange?.(next)
  }

  return (
    <div ref={ref} className={`board ${edit ? 'is-edit' : ''} ${phone ? 'is-phone' : ''}`} data-skin={skin.id} role="region" aria-label={L('Indicatoare', 'Gauges')} tabIndex={0} style={skinVars(skin)} onPointerDown={(e) => edit && e.target === e.currentTarget && onSelect?.(null)}>
      {size.w > 0 && (
        <div className="board-space" style={{ height: rows * (rowH + GAP) - GAP }} onPointerDown={(e) => edit && e.target === e.currentTarget && onSelect?.(null)}>
          {shown.map((w) => {
            const info = kindInfo(w.kind)
            const name = `${info.name[lang]}${w.signals[0] ? ', ' + (w.opts.label || getSignal(w.signals[0])?.name[lang] || w.signals[0]) : ''}`
            return (
              <div key={w.id} className={`widget k-${w.kind} ${selected === w.id ? 'is-selected' : ''}`} style={box(w)} data-testid="widget" data-kind={w.kind}
                {...(edit ? { tabIndex: 0, role: 'button', 'aria-label': L(`Editează ${name}`, `Edit ${name}`), 'aria-pressed': selected === w.id, onPointerDown: (e: React.PointerEvent) => start(e, board.widgets.find((x) => x.id === w.id)!, 'move'), onKeyDown: (e: React.KeyboardEvent) => key(e, board.widgets.find((x) => x.id === w.id)!) } : {})}>
                <Gauge w={w} skin={skin} />
                {edit && !phone && <span className="grip" data-testid="resize" onPointerDown={(e) => start(e, board.widgets.find((x) => x.id === w.id)!, 'size')} />}
              </div>
            )
          })}
        </div>
      )}
      {!shown.length && <p className="board-empty">{L('Bordul e gol. Adaugă primul indicator din panoul de editare.', 'This dashboard is empty. Add the first gauge from the edit panel.')}</p>}
    </div>
  )
}

/** Small drawing of a layout in its own colours, for the template gallery. */
export function Thumb({ skin: id, custom, widgets }: { skin: string; custom?: Dashboard['custom']; widgets: Pick<Widget, 'kind' | 'x' | 'y' | 'w' | 'h'>[] }) {
  const s = resolveSkin(id, custom)
  const rows = rowsOf(widgets.map((w) => ({ ...w, id: '' })))
  const U = 20
  const R = U / 2
  return (
    <svg className="thumb" viewBox={`-8 -8 ${COLS * U + 16} ${Math.max(rows, 8) * R + 16}`} aria-hidden style={{ background: s.bg }}>
      {widgets.map((w, i) => {
        const [x, y, W, H] = [w.x * U + 1.5, w.y * R + 1.5, w.w * U - 3, w.h * R - 3]
        const [cx, cy, r] = [x + W / 2, y + H / 2, Math.min(W, H) / 2]
        const fg = contrastOn(s)
        if (['dial', 'twin', 'gforce'].includes(w.kind))
          return <g key={i}><circle cx={cx} cy={cy} r={r} fill={s.face} stroke={s.rim} /><path d={`M${cx} ${cy}L${cx - r * 0.55} ${cy - r * 0.55}`} stroke={s.needle} strokeWidth="2.2" /><circle cx={cx} cy={cy} r={r * 0.12} fill={s.rim} /></g>
        if (w.kind === 'half')
          return <g key={i}><path d={`M${cx - r * 1.1} ${cy + r * 0.6}A${r * 1.1} ${r * 1.1} 0 0 1 ${cx + r * 1.1} ${cy + r * 0.6}Z`} fill={s.face} stroke={s.rim} /><path d={`M${cx} ${cy + r * 0.6}L${cx - r * 0.5} ${cy - r * 0.2}`} stroke={s.needle} strokeWidth="2.2" /></g>
        if (w.kind === 'arc')
          return <g key={i} fill="none" strokeWidth={Math.max(2, r * 0.18)}><path d={arc(cx, cy, r * 0.8, -120, 120)} stroke={s.track} /><path d={arc(cx, cy, r * 0.8, -120, 20)} stroke={s.needle} /></g>
        if (w.kind === 'strip')
          return <g key={i}>{Array.from({ length: 24 }, (_, n) => <rect key={n} x={x + (n * W) / 24} y={y} width={W / 24 - 1.5} height={H * 0.7} fill={n < 14 ? s.needle : s.track} />)}</g>
        if (w.kind === 'column') return <g key={i}><rect x={cx - 3} y={y} width="6" height={H} fill={s.track} /><rect x={cx - 3} y={y + H * 0.45} width="6" height={H * 0.55} fill={s.needle} /></g>
        if (w.kind === 'bar') return <g key={i}><rect x={x} y={cy} width={W} height="4" fill={s.track} /><rect x={x} y={cy} width={W * 0.55} height="4" fill={s.needle} /></g>
        if (w.kind === 'graph') return <g key={i}><rect x={x} y={y} width={W} height={H} fill={s.face} /><path d={`M${x + 3} ${y + H * 0.7}l${W * 0.2} ${-H * 0.3}l${W * 0.2} ${H * 0.15}l${W * 0.25} ${-H * 0.35}l${W * 0.25} ${H * 0.2}`} fill="none" stroke={s.needle} strokeWidth="1.6" /></g>
        if (w.kind === 'tires') return <g key={i}><rect x={cx - 16} y={y + 4} width="32" height={H - 8} rx="8" fill={s.face} stroke={s.rim} />{[[-22, 0.18], [16, 0.18], [-22, 0.62], [16, 0.62]].map(([dx, f], n) => <rect key={n} x={cx + dx} y={y + H * f} width="6" height={H * 0.2} rx="1.5" fill={s.ok} />)}</g>
        const bars = w.kind === 'list' ? 6 : w.kind === 'stats' ? 3 : 0
        if (bars) return <g key={i}>{Array.from({ length: bars }, (_, n) => <rect key={n} x={x} y={y + (n * H) / bars + 1} width={W} height={H / bars - 4} fill={s.track} />)}</g>
        return <text key={i} x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(H * 0.85, W * 0.42)} fill={fg} style={{ fontFamily: 'var(--font-num)', fontWeight: 600 }}>{w.kind === 'sprint' ? '8.4' : w.w > 5 ? '92' : '14'}</text>
      })}
    </svg>
  )
}
const contrastOn = (s: ReturnType<typeof resolveSkin>) => (skinVars(s) as Record<string, string>)['--g-on-bg']
function arc(cx: number, cy: number, r: number, a: number, b: number) {
  const p = (d: number) => `${(cx + r * Math.sin((d * Math.PI) / 180)).toFixed(1)} ${(cy - r * Math.cos((d * Math.PI) / 180)).toFixed(1)}`
  return `M${p(a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${p(b)}`
}
