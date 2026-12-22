import { describe, expect, it } from 'vitest'
import { crossing } from '../src/gauges/Gauges'
import { phoneLayout, settle } from '../src/gauges/layout'
import { decodeShare, encodeShare, sanitize } from '../src/gauges/share'
import { SKINS, contrast, onBg } from '../src/gauges/skins'
import { TEMPLATES, fromTemplate, toWidgets } from '../src/gauges/templates'
import { COLS, KINDS, kindInfo, type Widget } from '../src/gauges/types'
import { METRICS } from '../src/core/profile'
import { getSignal } from '../src/core/signals'

const overlap = (l: Widget[]) => l.some((a, i) => l.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))

describe('templates', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s uses known sensors, fits the grid and does not overlap', (_, t) => {
    // Given
    const known = new Set(METRICS.map((m) => m.id))
    // When
    const list = toWidgets(t)
    // Then
    expect(list.flatMap((w) => w.signals).filter((id) => !getSignal(id) && !known.has(id))).toEqual([])
    expect(list.every((w) => w.x >= 0 && w.x + w.w <= COLS && w.signals.length >= kindInfo(w.kind).signals[0])).toBe(true)
    expect(overlap(list)).toBe(false)
    expect(overlap(phoneLayout(list))).toBe(false)
    expect(SKINS.some((s) => s.id === t.skin)).toBe(true)
  })

  it('together show every kind of gauge', () => {
    // Given / When
    const used = new Set(TEMPLATES.flatMap((t) => toWidgets(t).map((w) => w.kind)))
    // Then
    expect(KINDS.map((k) => k.kind).filter((k) => !used.has(k))).toEqual([])
  })
})

describe('skins', () => {
  it.each(SKINS.map((s) => [s.id, s] as const))('%s keeps readable text on the face and on the board', (_, s) => {
    // Given / When / Then
    expect(contrast(s.ink, s.face)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(s.dim, s.face)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(onBg(s), s.bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('sharing', () => {
  it('returns the same dashboard after a round trip', () => {
    // Given
    const board = fromTemplate(TEMPLATES[0])
    // When
    const back = decodeShare(encodeShare({ ...board, name: 'Mașina mea' }))!
    // Then
    const bare = (l: Widget[]) => l.map((w) => [w.kind, w.signals, w.x, w.y, w.w, w.h])
    expect(back.name).toBe('Mașina mea')
    expect(bare(back.widgets)).toEqual(bare(board.widgets))
  })

  it('drops everything it does not recognise', () => {
    // Given
    const raw = { name: 'x'.repeat(500), skin: '../rau', custom: { bg: 'url(//rau)' }, widgets: [null, { kind: 'script', signals: ['rpm'] }, { kind: 'dial', signals: [] }, { kind: 'dial', signals: ['rpm'], x: -5, y: 1e9, w: 1e9, h: NaN, opts: { min: '0', color: 'red', evil: 1 } }] }
    // When
    const d = sanitize(raw)!
    // Then
    expect(d.name).toHaveLength(40)
    expect(d.skin).toBe('petrol')
    expect(d.custom).toEqual({})
    expect(d.widgets).toHaveLength(1)
    expect(d.widgets[0]).toMatchObject({ x: 0, y: 0, w: COLS, opts: {} })
    expect(decodeShare('nu e un bord')).toBeNull()
  })
})

describe('layout', () => {
  it('pushes others down when a gauge moves over them', () => {
    // Given
    const w = (id: string, x: number, y: number): Widget => ({ id, kind: 'digital', signals: ['rpm'], x, y, w: 3, h: 2, opts: {} })
    // When
    const list = settle([w('a', 0, 0), w('b', 1, 0)], 'b')
    // Then
    expect(list.map((x) => [x.id, x.y])).toEqual([['a', 2], ['b', 0]])
  })
})

describe('sprint', () => {
  it('interpolates the moment a speed is crossed', () => {
    // Given / When / Then
    expect(crossing({ t: 1000, v: 90 }, { t: 1200, v: 110 }, 100)).toBe(1100)
  })
})
