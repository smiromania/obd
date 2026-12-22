import { COLS, kindInfo, type Widget } from './types'

type Box = Pick<Widget, 'id' | 'x' | 'y' | 'w' | 'h'>
const hit = (a: Box, b: Box) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function clampBox<T extends Widget>(w: T): T {
  const [mw, mh] = kindInfo(w.kind).min
  const width = Math.min(COLS, Math.max(mw, Math.round(w.w)))
  return { ...w, w: width, h: Math.min(24, Math.max(mh, Math.round(w.h))), x: Math.min(COLS - width, Math.max(0, Math.round(w.x))), y: Math.max(0, Math.round(w.y)) }
}

/** Places the changed widget first, pushes others down, then lets everything rise into free space. */
export function settle(widgets: Widget[], priority?: string): Widget[] {
  const order = [...widgets].sort((a, b) => Number(b.id === priority) - Number(a.id === priority) || a.y - b.y || a.x - b.x)
  const placed: Widget[] = []
  for (const w of order) {
    const box = { ...w }
    while (placed.some((p) => hit(box, p))) box.y++
    placed.push(box)
  }
  placed.sort((a, b) => a.y - b.y || a.x - b.x)
  const done: Widget[] = []
  for (const w of placed) {
    const box = { ...w }
    while (box.y > 0 && !done.some((p) => hit({ ...box, y: box.y - 1 }, p))) box.y--
    done.push(box)
  }
  return widgets.map((w) => done.find((d) => d.id === w.id)!)
}

export const rowsOf = (widgets: Box[]) => widgets.reduce((m, w) => Math.max(m, w.y + w.h), 0)

/** Four-column flow for phones, in list order. */
export function phoneLayout(widgets: Widget[]): Widget[] {
  const out: Widget[] = []
  const heights = [0, 0, 0, 0]
  for (const w of widgets) {
    const cols = w.kind === 'column' || w.kind === 'lamp' ? 1 : w.w >= 5 || ['strip', 'graph', 'sprint', 'tires'].includes(w.kind) ? 4 : 2
    const h = kindInfo(w.kind).phone(cols)
    let best = { x: 0, y: Infinity }
    for (let x = 0; x + cols <= 4; x += cols) {
      const y = Math.max(...heights.slice(x, x + cols))
      if (y < best.y) best = { x, y }
    }
    for (let i = 0; i < cols; i++) heights[best.x + i] = best.y + h
    out.push({ ...w, x: best.x, y: best.y, w: cols, h })
  }
  return out
}

export function freeSpot(widgets: Widget[], w: number, h: number) {
  for (let y = 0; ; y++) for (let x = 0; x + w <= COLS; x++) {
    if (!widgets.some((p) => hit({ id: '', x, y, w, h }, p))) return { x, y }
  }
}
