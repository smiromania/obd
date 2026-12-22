import { unitLabel } from '../core/units'
import { live } from './connection'
import { getSignal } from '../core/signals'
import type { Point } from '../core/live'
import { useRuntime } from './store'

export interface Recording {
  id: string
  name: string
  start: number
  end: number
  series: Record<string, Point[]>
}
export type RecordingMeta = Omit<Recording, 'series'> & { signals: string[]; samples: number }

const DB = 'bord-recordings'
const MAX_SAMPLES = 400_000

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('meta', { keyPath: 'id' })
      r.result.createObjectStore('data', { keyPath: 'id' })
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, run: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db()
  try {
    return await new Promise((resolve, reject) => {
      const t = d.transaction(['meta', 'data'], mode)
      const req = run(t)
      t.oncomplete = () => resolve(req ? req.result : undefined)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
  } finally {
    d.close()
  }
}

let current: Recording | null = null
let samples = 0
let timer: ReturnType<typeof setInterval> | undefined

const listen = (id: string, p: Point) => {
  if (!current || samples >= MAX_SAMPLES) return
  ;(current.series[id] ??= []).push(p)
  samples++
}

async function save() {
  if (!current) return
  const rec = { ...current, end: Date.now() }
  const { series, ...meta } = rec
  await tx('readwrite', (t) => {
    t.objectStore('meta').put({ ...meta, signals: Object.keys(series), samples } satisfies RecordingMeta)
    t.objectStore('data').put({ id: rec.id, series })
  })
}

export function startRecording(name: string) {
  if (current) return
  current = { id: crypto.randomUUID(), name, start: Date.now(), end: Date.now(), series: {} }
  samples = 0
  live.listeners.add(listen)
  // Saved while running, so a closed tab loses at most a few seconds.
  timer = setInterval(() => void save().catch(() => {}), 10_000)
  useRuntime.setState({ recording: current.start })
}

export async function stopRecording() {
  if (!current) return
  live.listeners.delete(listen)
  clearInterval(timer)
  try {
    if (samples) await save()
  } finally {
    current = null
    useRuntime.setState({ recording: null })
  }
}

export const listRecordings = async () =>
  ((await tx('readonly', (t) => t.objectStore('meta').getAll() as IDBRequest<RecordingMeta[]>)) ?? []).sort((a, b) => b.start - a.start)
export const loadSeries = async (id: string) =>
  (await tx('readonly', (t) => t.objectStore('data').get(id) as IDBRequest<{ series: Record<string, Point[]> }>))?.series ?? {}
export const deleteRecording = (id: string) =>
  tx('readwrite', (t) => {
    t.objectStore('meta').delete(id)
    t.objectStore('data').delete(id)
  })

export function toCsv(meta: { start: number }, series: Record<string, Point[]>, lang: 'ro' | 'en') {
  const rows = Object.entries(series).flatMap(([id, pts]) => pts.map((p) => ({ id, ...p }))).sort((a, b) => a.t - b.t)
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s)
  const head = lang === 'ro' ? 'secunde,ora,senzor,valoare,unitate' : 'seconds,time,sensor,value,unit'
  return [head, ...rows.map((r) => {
    const s = getSignal(r.id)
    return [((r.t - meta.start) / 1000).toFixed(3), new Date(r.t).toISOString(), cell(s?.name[lang] ?? r.id), Number(r.v.toFixed(4)), unitLabel(s?.unit ?? '', 'metric')].join(',')
  })].join('\n')
}

export function download(name: string, content: string, type = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
