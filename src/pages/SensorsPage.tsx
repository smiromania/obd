import { useEffect, useState } from 'react'
import { ChartLine, Plus, Trash } from '@phosphor-icons/react'
import { live } from '../app/connection'
import { useL, useRuntime, useStore } from '../app/store'
import { getSignal, type Signal } from '../core/signals'
import { convert } from '../core/units'
import { importTorque, validateCustom, type CustomSignal } from '../core/profile'
import { useReading } from '../gauges/useValue'
import { SensorFilters, useSensorSearch } from '../ui/SensorPicker'
import { TimeChart } from '../ui/TimeChart'
import { NeedCar } from '../ui/NeedCar'
import { Dialog, Field, Notice } from '../ui/ui'

const MAX = 6

export function SensorsPage() {
  const L = useL()
  const status = useRuntime((s) => s.status)
  const charted = useStore((s) => s.charted)
  const set = useStore((s) => s.set)
  const [adding, setAdding] = useState(false)
  const s = useSensorSearch(60)
  const toggle = (id: string) => set({ charted: charted.includes(id) ? charted.filter((x) => x !== id) : [...charted, id].slice(-MAX) })
  return (
    <div className="page">
      <div className="page-head"><h1>{L('Senzori', 'Sensors')}</h1><div className="actions"><button onClick={() => setAdding(true)}><Plus size={18} />{L('Senzor propriu', 'Own sensor')}</button></div></div>
      {status !== 'ready' ? <NeedCar what={L('Valorile curg aici de îndată ce mașina e conectată. Până atunci poți răsfoi lista.', 'Values flow here once a car is connected. Until then you can browse the list.')} /> : <Charts ids={charted} />}
      <SensorFilters s={s} />
      <p className="note">{L(`${s.total} senzori. Alege până la ${MAX} pentru grafice.`, `${s.total} sensors. Pick up to ${MAX} for charts.`)}</p>
      <div className="scroll"><table className="data sensors">
        <thead><tr><th>{L('Senzor', 'Sensor')}</th><th className="n">{L('Acum', 'Now')}</th><th className="n">{L('Minim', 'Low')}</th><th className="n">{L('Medie', 'Average')}</th><th className="n">{L('Maxim', 'High')}</th><th>{L('Grafic', 'Chart')}</th></tr></thead>
        <tbody>{s.list.map((x) => <Row key={x.id} s={x} on={charted.includes(x.id)} toggle={toggle} />)}</tbody>
      </table></div>
      {s.total > s.list.length && <p className="note">{L(`Încă ${s.total - s.list.length}. Restrânge căutarea ca să le vezi.`, `${s.total - s.list.length} more. Narrow the search to see them.`)}</p>}
      <Dialog open={adding} onClose={() => setAdding(false)} title={L('Senzor propriu', 'Own sensor')}><CustomForm onDone={() => setAdding(false)} /></Dialog>
    </div>
  )
}

function Row({ s, on, toggle }: { s: Signal; on: boolean; toggle: (id: string) => void }) {
  const L = useL()
  const lang = useStore((x) => x.lang)
  const system = useStore((x) => x.units)
  const custom = useStore((x) => x.custom)
  const set = useStore((x) => x.set)
  const r = useReading(s.id)
  const e = live.extremes.get(s.id)
  const f = (v?: number) => (v === undefined ? '–' : convert(v, s.unit, system).toFixed(s.digits))
  return (
    <tr>
      <th scope="row">{s.name[lang]}{s.unverified && <small> {L('neconfirmat', 'unconfirmed')}</small>}
        {s.group === 'custom' && <button className="icon" aria-label={L(`Șterge ${s.name[lang]}`, `Delete ${s.name[lang]}`)} onClick={() => set({ custom: custom.filter((c) => 'c:' + c.id !== s.id) })}><Trash size={16} /></button>}</th>
      <td className="n now" data-zone={r.zone}>{r.text} <small>{r.unit}</small></td><td className="n">{f(e?.min)}</td><td className="n">{f(e && e.sum / e.n)}</td><td className="n">{f(e?.max)}</td>
      <td><button className="icon" aria-pressed={on} aria-label={L(`Grafic pentru ${s.name[lang]}`, `Chart ${s.name[lang]}`)} onClick={() => toggle(s.id)}><ChartLine size={20} /></button></td>
    </tr>
  )
}

function Charts({ ids }: { ids: string[] }) {
  const L = useL()
  const [now, setNow] = useState(() => Date.now())
  const [cursor, setCursor] = useState<number | null>(null)
  const [span, setSpan] = useState(60)
  useEffect(() => {
    const off = ids.map((id) => live.subscribe(id, () => {}))
    return () => off.forEach((f) => f())
  }, [ids])
  useEffect(() => {
    if (cursor !== null) return
    const t = setInterval(() => setNow(Date.now()), 400)
    return () => clearInterval(t)
  }, [cursor])
  if (!ids.length) return null
  return (
    <section className="charts">
      <div className="actions"><select value={span} aria-label={L('Interval', 'Time span')} onChange={(e) => setSpan(Number(e.target.value))}>{[30, 60, 120, 300].map((s) => <option key={s} value={s}>{L(`Ultimele ${s} secunde`, `Last ${s} seconds`)}</option>)}</select></div>
      <div className="chart-grid">{ids.filter(getSignal).map((id) => <TimeChart key={id} id={id} points={live.points(id).filter((p) => p.t >= now - span * 1000)} from={now - span * 1000} to={now} cursor={cursor} onCursor={setCursor} />)}</div>
    </section>
  )
}

function CustomForm({ onDone }: { onDone: () => void }) {
  const L = useL()
  const { custom, set } = useStore()
  const [c, setC] = useState<CustomSignal>({ id: crypto.randomUUID().slice(0, 8), name: '', unit: '', min: 0, max: 100, tx: '7E0', rx: '7E8', request: '', formula: 'A' })
  const [result, setResult] = useState('')
  const [tried, setTried] = useState(false)
  const bad = validateCustom(c)
  const err = (k: string, t: string) => (tried && bad === k ? t : null)
  const f = (k: keyof CustomSignal) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: k === 'min' || k === 'max' ? Number(e.target.value) : e.target.value })
  return (
    <form onSubmit={(e) => { e.preventDefault(); setTried(true); if (!bad) { set({ custom: [...custom, c] }); onDone() } }}>
      <p>{L('Citește orice valoare pe care o știi din documentație sau forumuri. Sunt acceptate doar cereri de citire: 01, 21 și 22.', 'Read any value you know from documentation or forums. Only reading requests are accepted: 01, 21 and 22.')}</p>
      <Field label={L('Nume', 'Name')} error={err('name', L('Scrie un nume', 'Enter a name'))}>{(id) => <input id={id} value={c.name} onChange={f('name')} maxLength={50} />}</Field>
      <div className="pair">
        <Field label={L('Adresa modulului', 'Module address')} error={err('tx', L('Trei sau opt cifre hexa', 'Three or eight hex digits'))}>{(id) => <input id={id} className="mono" value={c.tx} onChange={f('tx')} />}</Field>
        <Field label={L('Adresa răspunsului', 'Reply address')} error={err('rx', L('Aceeași lungime ca adresa modulului', 'Same length as the module address'))}>{(id) => <input id={id} className="mono" value={c.rx} onChange={f('rx')} />}</Field>
        <Field label={L('Cerere', 'Request')} hint="222A07" error={err('request', L('De forma 01xx, 21xx sau 22xxxx', 'Like 01xx, 21xx or 22xxxx'))}>{(id, d) => <input id={id} aria-describedby={d} className="mono" value={c.request} onChange={f('request')} />}</Field>
        <Field label={L('Formulă', 'Formula')} hint={L('A e primul octet, B al doilea: (A*256+B)/10', 'A is the first byte, B the second: (A*256+B)/10')} error={err('formula', L('Formula nu poate fi citită', 'The formula cannot be read'))}>{(id, d) => <input id={id} aria-describedby={d} className="mono" value={c.formula} onChange={f('formula')} />}</Field>
        <Field label={L('Minim', 'Low end')} error={err('range', L('Trebuie să fie sub maxim', 'Must be under the high end'))}>{(id) => <input id={id} type="number" step="any" value={c.min} onChange={f('min')} />}</Field>
        <Field label={L('Maxim', 'High end')}>{(id) => <input id={id} type="number" step="any" value={c.max} onChange={f('max')} />}</Field>
        <Field label={L('Unitate', 'Unit')}>{(id) => <input id={id} value={c.unit} onChange={f('unit')} maxLength={10} />}</Field>
      </div>
      {result && <Notice tone="ok">{result}</Notice>}
      <div className="actions">
        <button className="primary" type="submit">{L('Salvează senzorul', 'Save sensor')}</button>
        <label className="button">{L('Importă listă Torque (CSV)', 'Import Torque list (CSV)')}<input className="sr" type="file" accept=".csv,text/csv" onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          const r = importTorque(await file.text())
          set({ custom: [...custom, ...r.ok] })
          setResult(L(`${r.ok.length} senzori adăugați, ${r.skipped.length} săriți${r.skipped.length ? ': ' + r.skipped.slice(0, 5).join(', ') : ''}.`, `${r.ok.length} sensors added, ${r.skipped.length} skipped${r.skipped.length ? ': ' + r.skipped.slice(0, 5).join(', ') : ''}.`))
        }} /></label>
      </div>
    </form>
  )
}
