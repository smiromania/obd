import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Dtc, Readiness } from '../core/dtc'
import type { SafetyLevel } from '../core/guard'
import type { CustomSignal } from '../core/profile'
import type { AdapterInfo, AuditEntry, FreezeFrame, ModuleInfo, MonitorTest } from '../core/session'
import type { TransportKind } from '../core/transport'
import type { Vehicle } from '../core/signals'
import type { UnitSystem } from '../core/units'
import { CURRENCIES, setCurrency, type Currency } from '../core/units'
import { fromTemplate, TEMPLATES } from '../gauges/templates'
import type { Dashboard } from '../gauges/types'

export type Lang = 'ro' | 'en'
export type Theme = 'auto' | 'light' | 'dark'

export interface Report {
  id: string
  t: number
  vin: string
  car: string
  dtcs: Record<string, Dtc[]>
  failed: string[]
  readiness: Readiness | null
  freeze: FreezeFrame | null
  tests: MonitorTest[]
  modules: ModuleInfo[]
  demo: boolean
}

export interface CarProfile {
  slug: string | null
  year: number | null
}

interface Persisted {
  lang: Lang
  theme: Theme
  units: UnitSystem
  level: SafetyLevel
  sound: boolean
  accepted: boolean
  vehicle: Vehicle
  car: CarProfile
  dashboards: Dashboard[]
  active: string
  custom: CustomSignal[]
  reports: Report[]
  audit: AuditEntry[]
  charted: string[]
}
interface Actions {
  set: (p: Partial<Persisted>) => void
  saveDashboard: (d: Dashboard) => void
  removeDashboard: (id: string) => void
  addReport: (r: Report) => void
  addAudit: (a: AuditEntry) => void
}

// English unless the Romanian address was opened.
const startLang: Lang = typeof location !== 'undefined' && /^\/ro\/?$/.test(location.pathname) ? 'ro' : 'en'
const money = (lang: Lang) => { const currency: Currency = lang === 'ro' ? 'RON' : 'EUR'; return { currency, fuelPrice: CURRENCIES[currency].price } }
const first = [fromTemplate(TEMPLATES[0], startLang), fromTemplate(TEMPLATES[1], startLang)]

export const initial = (): Persisted => ({
  lang: startLang,
  theme: 'auto', units: 'metric', level: 'read', sound: true, accepted: false,
  vehicle: { fuel: 'petrol', displacement: 1600, redline: 6000, ...money(startLang) },
  car: { slug: null, year: null }, dashboards: first, active: first[0].id, custom: [], reports: [], audit: [], charted: ['rpm', 'speed', 'coolant'],
})

export const useStore = create<Persisted & Actions>()(
  persist(
    (set) => ({
      ...initial(),
      set: (p) => set(p),
      saveDashboard: (d) =>
        set((s) => ({ dashboards: s.dashboards.some((x) => x.id === d.id) ? s.dashboards.map((x) => (x.id === d.id ? d : x)) : [...s.dashboards, d] })),
      removeDashboard: (id) =>
        set((s) => {
          const dashboards = s.dashboards.filter((d) => d.id !== id)
          return dashboards.length ? { dashboards, active: s.active === id ? dashboards[0].id : s.active } : {}
        }),
      addReport: (r) => set((s) => ({ reports: [r, ...s.reports.filter((x) => x.id !== r.id)].slice(0, 30) })),
      addAudit: (a) => set((s) => ({ audit: [a, ...s.audit].slice(0, 200) })),
    }),
    {
      name: 'bord',
      version: 3,
      migrate: (old, v) => {
        const s = old as Persisted & Actions
        // Version 1 stored Romanian for everyone, chosen or not.
        if (v < 2) s.lang = startLang
        // Before version 3 every price was in lei.
        if (v < 3 && s.vehicle) s.vehicle = { ...s.vehicle, ...(s.vehicle.fuelPrice === CURRENCIES.RON.price ? money(s.lang) : { currency: 'RON' }) }
        return s
      },
      // Expert mode never survives a restart: it has to be chosen again each time.
      partialize: (s) => ({ ...s, level: s.level === 'expert' ? 'service' : s.level }),
    },
  ),
)

// Currency follows the language only while the fuel price is still the preset one.
useStore.subscribe((s, old) => {
  const { fuelPrice, currency } = s.vehicle
  // Backups from before the currency setting were in lei.
  if (!CURRENCIES[currency]) return s.set({ vehicle: { ...s.vehicle, currency: 'RON' } })
  if (s.lang !== old.lang && fuelPrice === CURRENCIES[currency].price && currency !== money(s.lang).currency) s.set({ vehicle: { ...s.vehicle, ...money(s.lang) } })
})
setCurrency(useStore.getState().vehicle.currency)
useStore.subscribe((s) => { if (CURRENCIES[s.vehicle.currency]) setCurrency(s.vehicle.currency) })

export type Status = 'idle' | 'connecting' | 'ready' | 'lost'
export interface Runtime {
  status: Status
  step: string
  error: { code: string; detail?: string } | null
  kind: TransportKind | null
  label: string
  protocol: number
  adapter: AdapterInfo | null
  vin: string
  rate: number
  recording: number | null
  profileState: 'none' | 'loading' | 'ready' | 'error'
  /** Bumped when signals are added or removed, so lists refresh. */
  signalsVersion: number
}
export const useRuntime = create<Runtime>(() => ({
  status: 'idle', step: '', error: null, kind: null, label: '', protocol: 0, adapter: null, vin: '', rate: 0,
  recording: null, profileState: 'none', signalsVersion: 0,
}))

export function useL() {
  const lang = useStore((s) => s.lang)
  return (ro: string, en: string) => (lang === 'ro' ? ro : en)
}
export const pick = (t: { ro: string; en: string }, lang: Lang) => t[lang]
