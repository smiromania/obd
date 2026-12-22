import { unitLabel } from '../core/units'
import { useMemo, useState } from 'react'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { session } from '../app/connection'
import { useL, useRuntime, useStore } from '../app/store'
import { allSignals, leafDeps, type Group, type Signal } from '../core/signals'

export const GROUPS: Record<Group, { ro: string; en: string }> = {
  engine: { ro: 'Motor', en: 'Engine' }, fuel: { ro: 'Combustibil', en: 'Fuel' }, air: { ro: 'Aer și turbină', en: 'Air and turbo' },
  temp: { ro: 'Temperaturi', en: 'Temperatures' }, exhaust: { ro: 'Evacuare', en: 'Exhaust' }, electric: { ro: 'Electric', en: 'Electrical' },
  trip: { ro: 'Parcurs', en: 'Trip' }, status: { ro: 'Stare', en: 'Status' }, profile: { ro: 'Profilul mașinii', en: 'Car profile' }, custom: { ro: 'Ale mele', en: 'Mine' },
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** True when the connected car says it can answer. Null when that is not known yet. */
export function isReported(s: Signal): boolean | null {
  if (!session) return null
  if (s.source.kind === 'pid') return session.hasPid(s.source.pid)
  if (s.source.kind === 'calc') {
    if (s.id.startsWith('m:')) return false
    if (['boost', 'afr', 'fuelRate', 'consumption'].includes(s.id)) return leafDeps(s.id).some((d) => ['map', 'maf', 'fuelRatePid', 'lambda11w', 'lambda11'].includes(d.id) && isReported(d))
    return leafDeps(s.id).every((d) => isReported(d))
  }
  return s.source.kind === 'ecu' ? null : true
}

export function useSensorSearch(limit = 200) {
  const lang = useStore((s) => s.lang)
  const version = useRuntime((s) => s.signalsVersion)
  const status = useRuntime((s) => s.status)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<Group | 'all'>('all')
  const [onlyMine, setOnlyMine] = useState(true)
  const result = useMemo(() => {
    void version
    const words = fold(q).split(/\s+/).filter(Boolean)
    const list = allSignals().filter((s) => {
      if (group !== 'all' && s.group !== group) return false
      if (onlyMine && status === 'ready' && isReported(s) === false) return false
      const text = fold(`${s.name[lang]} ${s.short} ${s.id}`)
      return words.every((x) => text.includes(x))
    })
    return { total: list.length, list: list.slice(0, limit) }
  }, [q, group, onlyMine, lang, version, status, limit])
  return { q, setQ, group, setGroup, onlyMine, setOnlyMine, ...result }
}

export function SensorFilters({ s }: { s: ReturnType<typeof useSensorSearch> }) {
  const L = useL()
  const lang = useStore((x) => x.lang)
  const ready = useRuntime((x) => x.status === 'ready')
  return (
    <div className="filters">
      <label className="search"><MagnifyingGlass size={18} /><input type="search" value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder={L('Caută senzor', 'Search sensors')} aria-label={L('Caută senzor', 'Search sensors')} /></label>
      <select value={s.group} onChange={(e) => s.setGroup(e.target.value as Group | 'all')} aria-label={L('Categorie', 'Category')}>
        <option value="all">{L('Toate categoriile', 'All categories')}</option>
        {Object.entries(GROUPS).map(([g, n]) => <option key={g} value={g}>{n[lang]}</option>)}
      </select>
      {ready && <label className="check"><input type="checkbox" checked={s.onlyMine} onChange={(e) => s.setOnlyMine(e.target.checked)} />{L('Doar ce raportează mașina', 'Only what this car reports')}</label>}
    </div>
  )
}

export function SensorPicker({ onPick, chosen = [] }: { onPick: (id: string) => void; chosen?: string[] }) {
  const lang = useStore((s) => s.lang)
  const L = useL()
  const s = useSensorSearch(120)
  return (
    <div className="picker">
      <SensorFilters s={s} />
      <ul>
        {s.list.map((x) => (
          <li key={x.id}><button onClick={() => onPick(x.id)} aria-pressed={chosen.includes(x.id)}><span>{x.name[lang]}</span><small>{unitLabel(x.unit, 'metric')}{x.unverified && L(' neconfirmat', ' unconfirmed')}</small></button></li>
        ))}
      </ul>
      {!s.total && <p className="note">{L('Niciun senzor găsit. Schimbă căutarea sau alege profilul mașinii în Setări.', 'No sensor found. Change the search or pick your car profile in Settings.')}</p>}
      {s.total > s.list.length && <p className="note">{L(`Încă ${s.total - s.list.length}. Caută după nume.`, `${s.total - s.list.length} more. Search by name.`)}</p>}
    </div>
  )
}
