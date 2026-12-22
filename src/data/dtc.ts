import { useEffect, useState } from 'react'
import { useStore } from '../app/store'
import { DTC_RO } from './dtc-ro'

export interface DtcDetail {
  d?: string
  c: [label: string, likelihood: string][]
  s: string[]
  r: string[]
  x?: [difficulty: string, diy: number]
  l?: number
}

let titles: Record<string, string> | null = null
let pending: Promise<Record<string, string>> | null = null
export function loadTitles() {
  pending ??= fetch('/data/dtc-titles.json').then((r) => {
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  }).then((j) => (titles = j))
  pending.catch(() => (pending = null))
  return pending
}
const shards = new Map<string, Record<string, DtcDetail>>()
export async function loadDetail(code: string): Promise<DtcDetail | null> {
  const k = code.slice(0, 3)
  if (!shards.has(k)) {
    const r = await fetch(`/data/dtc/${k}.json`)
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) return null
    shards.set(k, await r.json())
  }
  return shards.get(k)![code] ?? null
}

/** Codes such as P1xxx belong to the maker, so no generic meaning is claimed for them. */
export const isMakerCode = (code: string) => /^(P1|P3[0-3]|[BCU][12])/.test(code)

export function useTitle(code: string) {
  const lang = useStore((s) => s.lang)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!titles) loadTitles().then(() => tick((n) => n + 1), () => {})
  }, [])
  return (lang === 'ro' && DTC_RO[code]) || titles?.[code] || null
}
