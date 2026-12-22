import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Engine, Gauge as GaugeIcon, GearSix, ChartLine, Cpu, DotsThree, Plugs, Record as Rec, TerminalWindow } from '@phosphor-icons/react'
import { live, setDriveMode, simulator } from './connection'
import { Boundary } from '../ui/Boundary'
import { useL, useRuntime, useStore } from './store'
import { getSignal } from '../core/signals'
import type { DriveMode } from '../core/sim'
import { limits, zoneOf, useLive } from '../gauges/useValue'
import { convert, unitLabel } from '../core/units'
import { ConnectPage } from '../pages/ConnectPage'
import { DashboardPage } from '../pages/DashboardPage'

const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })))
const DiagnosePage = page(() => import('../pages/DiagnosePage'), 'DiagnosePage')
const SensorsPage = page(() => import('../pages/SensorsPage'), 'SensorsPage')
const ModulesPage = page(() => import('../pages/ModulesPage'), 'ModulesPage')
const ConsolePage = page(() => import('../pages/ConsolePage'), 'ConsolePage')
const RecordingsPage = page(() => import('../pages/RecordingsPage'), 'RecordingsPage')
const SettingsPage = page(() => import('../pages/SettingsPage'), 'SettingsPage')

// Addresses from before the English routes, kept for saved links and offline use.
const OLD = { '/en': '/', '/bord': '/dashboard', '/diagnoza': '/diagnosis', '/senzori': '/sensors', '/module': '/modules', '/inregistrari': '/recordings', '/consola': '/console', '/setari': '/settings' }

export function App() {
  const L = useL()
  const theme = useStore((s) => s.theme)
  const lang = useStore((s) => s.lang)
  const status = useRuntime((s) => s.status)
  const [more, setMore] = useState(false)
  const loc = useLocation()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = lang
  }, [theme, lang])
  const nav = [
    [loc.pathname === '/ro' ? '/ro' : '/', L('Conectare', 'Connect'), Plugs], ['/dashboard', L('Bord', 'Dashboard'), GaugeIcon], ['/diagnosis', L('Diagnoză', 'Diagnosis'), Engine], ['/sensors', L('Senzori', 'Sensors'), ChartLine],
    ['/modules', L('Module', 'Modules'), Cpu], ['/recordings', L('Înregistrări', 'Recordings'), Rec], ['/console', L('Consolă', 'Console'), TerminalWindow], ['/settings', L('Setări', 'Settings'), GearSix],
  ] as const
  const here = nav.find(([to]) => to === loc.pathname)
  useEffect(() => {
    if (here && !['/', '/ro'].includes(here[0])) document.title = `${here[1]} | Bord`
  }, [here])
  useEffect(() => {
    if (loc.pathname === '/ro') useStore.setState({ lang: 'ro' })
  }, [loc.pathname])
  const inMore = nav.slice(4).some(([to]) => to === loc.pathname)
  return (
    <div className="app">
      <a className="skip" href="#main">{L('Sari la conținut', 'Skip to content')}</a>
      <nav className={`rail ${more ? 'is-open' : ''}`} aria-label={L('Principal', 'Main')}>
        <span className="brand" translate="no">Bord</span>
        {nav.map(([to, text, Icon], i) => <NavLink key={to} to={to} end className={i > 3 ? 'extra' : ''} onClick={() => setMore(false)}><Icon size={22} /><span>{text}</span></NavLink>)}
        <button className={`more ${inMore ? 'active' : ''}`} aria-expanded={more} onClick={() => setMore(!more)}><DotsThree size={22} weight="bold" /><span>{L('Mai mult', 'More')}</span></button>
      </nav>
      <div className="main">
        <StatusStrip />
        <main id="main" tabIndex={-1}>
          <Boundary key={loc.pathname} message={L('Ecranul acesta a dat eroare. Legătura cu mașina a rămas deschisă.', 'This screen failed. The link to the car is still open.')} retry={L('Încearcă din nou', 'Try again')}><Suspense fallback={<div className="page" />}><Routes>
            <Route path="/" element={<ConnectPage />} />
            <Route path="/ro" element={<ConnectPage />} />
            {Object.entries(OLD).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to + loc.hash} replace />} />)}
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/diagnosis" element={<DiagnosePage />} />
            <Route path="/sensors" element={<SensorsPage />} />
            <Route path="/modules" element={<ModulesPage />} />
            <Route path="/recordings" element={<RecordingsPage />} />
            <Route path="/console" element={<ConsolePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes></Suspense></Boundary>
        </main>
      </div>
      {status === 'ready' && <><Alarms /><WakeLock /></>}
    </div>
  )
}

function StatusStrip() {
  const L = useL()
  const { status, label, kind } = useRuntime()
  const level = useStore((s) => s.level)
  const rate = useRuntime((s) => s.rate)
  const lang = useStore((s) => s.lang)
  const [mode, setMode] = useState<DriveMode>('drive')
  useEffect(() => {
    if (kind !== 'sim') return
    const t = setInterval(() => simulator && setMode(simulator.mode), 500)
    return () => clearInterval(t)
  }, [kind])
  const levels = { read: L('Doar citire', 'Read only'), service: L('Service', 'Service'), expert: L('Expert', 'Expert') }
  const text = { idle: L('Neconectat', 'Not connected'), connecting: L('Se conectează', 'Connecting'), ready: label, lost: L('Legătură pierdută, reîncerc', 'Link lost, trying again') }[status]
  return (
    <div className="strip" role="status" aria-live="polite" data-status={status}>
      <span className="link"><i />{text}{kind === 'sim' && status === 'ready' && <em>{L('simulare', 'simulated')}</em>}</span>
      {status === 'ready' && kind === 'sim' && (
        <select value={mode} aria-label={L('Starea mașinii simulate', 'Simulated car state')} onChange={(e) => { const m = e.target.value as DriveMode; setMode(m); setDriveMode(m) }}>
          <option value="drive">{L('Merge', 'Driving')}</option><option value="idle">{L('La ralanti', 'Idling')}</option><option value="off">{L('Motor oprit', 'Engine off')}</option>
        </select>
      )}
      <span className="grow" />
      {status === 'ready' && <span className="rate" aria-hidden>{rate.toFixed(0)} {L('citiri/s', 'reads/s')}</span>}
      <button className="lang" lang={lang === 'ro' ? 'en' : 'ro'} onClick={() => useStore.setState({ lang: lang === 'ro' ? 'en' : 'ro' })}>{lang === 'ro' ? 'English' : 'Română'}</button>
      <NavLink to="/settings" className="level" data-level={level}>{levels[level]}</NavLink>
    </div>
  )
}

/** Warns once when a sensor on the active dashboard enters its red zone, with a little hysteresis. */
function Alarms() {
  const L = useL()
  const { dashboards, active, sound, lang, units, vehicle } = useStore()
  const board = dashboards.find((d) => d.id === active)
  const [on, setOn] = useState<{ id: string; text: string }[]>([])
  const state = useRef(new Map<string, number>())
  const audio = useRef<AudioContext | null>(null)
  useLive('coolant')
  useEffect(() => {
    if (!board) return
    const seen = state.current
    const t = setInterval(() => {
      const next: { id: string; text: string }[] = []
      const done = new Set<string>()
      for (const w of board.widgets) for (const id of w.signals) {
        // Revs have their own shift light; an alarm at every gear change would only distract.
        if (id === 'rpm' || done.has(id)) continue
        done.add(id)
        const s = getSignal(id)
        const v = live.get(id)
        const l = limits(s, w.signals.length === 1 ? w.opts : {}, vehicle.redline)
        if (!s || v === null || zoneOf(v, l.warn, l.crit, l.low) !== 'crit') {
          seen.delete(id)
          continue
        }
        const since = seen.get(id) ?? Date.now()
        const fresh = !seen.has(id)
        seen.set(id, since)
        if (Date.now() - since >= 1000 || !fresh) next.push({ id, text: `${w.opts.label || s.name[lang]}: ${convert(v, s.unit, units).toFixed(s.digits)} ${unitLabel(s.unit, units)}` })
      }
      setOn((old) => {
        if (sound && next.some((n) => !old.some((o) => o.id === n.id))) beep((audio.current ??= new AudioContext()))
        return old.length === next.length && old.every((o, i) => o.text === next[i].text) ? old : next
      })
    }, 1000)
    return () => clearInterval(t)
  }, [board, sound, lang, units, vehicle.redline])
  if (!on.length) return null
  return <div className="alarm" role="alert"><Engine size={24} weight="fill" /><div>{on.map((a) => <b key={a.id}>{a.text}</b>)}</div><span>{L('Oprește în siguranță', 'Pull over safely')}</span></div>
}
function beep(ctx: AudioContext) {
  for (const at of [0, 0.25, 0.5]) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, ctx.currentTime + at)
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.18)
    o.connect(g).connect(ctx.destination)
    o.start(ctx.currentTime + at)
    o.stop(ctx.currentTime + at + 0.2)
  }
}

function WakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const take = async () => {
      if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen').catch(() => null)
    }
    void take()
    document.addEventListener('visibilitychange', take)
    return () => {
      document.removeEventListener('visibilitychange', take)
      void lock?.release()
    }
  }, [])
  return null
}
