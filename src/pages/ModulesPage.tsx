import { useMemo, useRef, useState } from 'react'
import { exclusive } from '../app/connection'
import { errorText } from '../app/reasons'
import { useL, useRuntime, useStore } from '../app/store'
import { writeVerified } from '../core/ddt'
import { ElmError } from '../core/elm'
import { fromHex, toHex } from '../core/frames'
import { classify, normalize } from '../core/guard'
import { NegativeResponse, targetKey, type AuditEntry, type ModuleInfo, type Target } from '../core/session'
import { Link } from 'react-router-dom'
import { NeedCar } from '../ui/NeedCar'
import { Dialog, Field, HoldButton, Notice } from '../ui/ui'
import { DdtPanel } from './DdtPanel'
import { moduleName, SafetyChecks, useChecksPass } from './DiagnosePage'

const ascii = (b: number[]) => b.map((c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '·')).join('')
const spaced = (h: string) => h.replace(/(..)(?=.)/g, '$1 ')
const keyOf = (t: Target) => `${t.tx}>${t.rx}>${t.ext ?? ''}`

interface Row { did: string; bytes: number[]; prev?: number[] }

export function ModulesPage() {
  const L = useL()
  const ready = useRuntime((s) => s.status === 'ready')
  const vin = useRuntime((s) => s.vin)
  const protocol = useRuntime((s) => s.protocol)
  const { reports, level, audit } = useStore()
  const modules = useMemo(() => reports.find((r) => r.modules.length && r.vin === vin)?.modules ?? [], [reports, vin])
  const wide = protocol === 7 || protocol === 9
  const engine: ModuleInfo = { target: wide ? { tx: '18DA10F1', rx: '18DAF110' } : { tx: '7E0', rx: '7E8' }, name: L('Calculator motor', 'Engine computer'), ident: {}, dtcs: [], dtcSupport: 'uds' }
  const list = modules.length ? modules : [engine]
  const [sel, setSel] = useState('')
  const mod = list.find((m) => keyOf(m.target) === sel) ?? list[0]
  const [from, setFrom] = useState('F180')
  const [to, setTo] = useState('F19F')
  const [rows, setRows] = useState<Record<string, Row[]>>({})
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const stop = useRef(false)
  const [error, setError] = useState('')
  const [write, setWrite] = useState<{ did: string; value: string; target: Target } | null>(null)
  if (!ready) return <div className="page"><h1>{L('Module', 'Modules')}</h1><NeedCar what={L('Vezi fiecare calculator din mașină, citește-i datele și, la nivelul Expert, schimbă o valoare cu copie de siguranță.', 'See every computer in the car, read its data and, at Expert level, change a value with a backup.')} /></div>
  if (protocol < 6) return <div className="page"><h1>{L('Module', 'Modules')}</h1><Notice tone="warn">{L('Mașina folosește un protocol dinainte de CAN. Prin el se ajunge doar la calculatorul motorului, din paginile Diagnoză și Senzori.', 'This car uses a protocol older than CAN. Only the engine computer is reachable, from Diagnosis and Sensors.')}</Notice></div>

  const a = parseInt(from, 16)
  const b = parseInt(to, 16)
  const range = /^[0-9A-F]{4}$/i.test(from) && /^[0-9A-F]{4}$/i.test(to) && b >= a && b - a < 1024
  const key = keyOf(mod.target)
  const mine = rows[key] ?? []

  const read = async (dids: string[]) => {
    stop.current = false
    setError('')
    const next = new Map((rows[key] ?? []).map((r) => [r.did, r]))
    try {
      await exclusive(async (s) => {
        let dead = 0
        for (let i = 0; i < dids.length && !stop.current; i++) {
          setProgress([i, dids.length])
          try {
            const bytes = (await s.query(mod.target, '22' + dids[i])).slice(3)
            next.set(dids[i], { did: dids[i], bytes, prev: next.get(dids[i])?.bytes })
            setRows((r) => ({ ...r, [key]: [...next.values()].sort((x, y) => x.did.localeCompare(y.did)) }))
            dead = 0
          } catch (e) {
            if (e instanceof NegativeResponse) dead = 0
            else if ((e instanceof ElmError && e.code === 'closed') || ++dead >= 5) throw e
          }
        }
      })
    } catch (e) {
      setError(errorText(e, L))
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="page">
      <h1>{L('Module', 'Modules')}</h1>
      {!modules.length && <Notice action={<Link className="button" to="/diagnosis">{L('Diagnoză', 'Diagnosis')}</Link>}>{L('Doar calculatorul motorului e listat. Scanează toate modulele din Diagnoză ca să le vezi pe celelalte.', 'Only the engine computer is listed. Scan all modules in Diagnosis to see the rest.')}</Notice>}
      <div className="modules">
        <ul className="mod-list">
          {list.map((m) => <li key={keyOf(m.target)}><button aria-current={m === mod} onClick={() => setSel(keyOf(m.target))}><b>{moduleName(m)}</b><small className="mono">{m.target.tx} / {m.target.rx}</small></button></li>)}
        </ul>
        <section>
          <h2>{moduleName(mod)}</h2>
          <dl className="facts">
            {([['part', L('Cod piesă', 'Part number')], ['software', L('Software', 'Software')], ['swVersion', L('Versiune', 'Version')], ['hardware', L('Hardware', 'Hardware')], ['supplier', L('Furnizor', 'Supplier')]] as const).filter(([k]) => mod.ident[k]).map(([k, t]) => <div key={k}><dt>{t}</dt><dd>{mod.ident[k]}</dd></div>)}
          </dl>
          <h3>{L('Citește date', 'Read data')}</h3>
          <form className="range" onSubmit={(e) => { e.preventDefault(); void read(Array.from({ length: b - a + 1 }, (_, i) => toHex([(a + i) >> 8, (a + i) & 255]))) }}>
            <Field label={L('De la', 'From')}>{(id) => <input id={id} className="mono" value={from} maxLength={4} onChange={(e) => setFrom(e.target.value.toUpperCase())} />}</Field>
            <Field label={L('Până la', 'To')}>{(id) => <input id={id} className="mono" value={to} maxLength={4} onChange={(e) => setTo(e.target.value.toUpperCase())} />}</Field>
            {progress ? <button type="button" onClick={() => (stop.current = true)}>{L('Oprește', 'Stop')} ({progress[0]}/{progress[1]})</button> : <button className="primary" disabled={!range}>{L('Citește', 'Read')}</button>}
          </form>
          {!range && <p className="note is-error">{L('Scrie două adrese hexa de patru cifre, la cel mult 1024 distanță.', 'Enter two four-digit hex addresses, at most 1024 apart.')}</p>}
          {error && <Notice tone="error">{error}</Notice>}
          {mine.length > 0 && (
            <div className="scroll"><table className="data"><thead><tr><th>{L('Adresă', 'Address')}</th><th>{L('Octeți', 'Bytes')}</th><th>{L('Text', 'Text')}</th>{level === 'expert' && <th />}</tr></thead>
              <tbody>{mine.map((r) => (
                <tr key={r.did}><th scope="row" className="mono">{r.did}</th>
                  <td className="mono bytes">{r.bytes.map((x, i) => <span key={i} className={r.prev && r.prev[i] !== x ? 'changed' : ''}>{toHex([x])} </span>)}</td><td className="mono">{ascii(r.bytes)}</td>
                  {level === 'expert' && <td>{!classify('2E' + r.did + '00').reason.startsWith('vin') && <button onClick={() => setWrite({ did: r.did, value: spaced(toHex(r.bytes)), target: mod.target })}>{L('Schimbă', 'Change')}</button>}</td>}</tr>
              ))}</tbody></table></div>
          )}
        </section>
      </div>
      <DdtPanel fallback={mod.target} />
      <Audit list={audit} onRestore={(x) => { setWrite({ did: x.command.startsWith('3B') ? x.command.slice(2, 4) : x.command.slice(2, 6), value: spaced(x.before!), target: list.find((m) => targetKey(m.target) === x.target)!.target }) }} can={(x) => level === 'expert' && /^(2E|3B)/.test(x.command) && !!x.before && x.result === 'OK' && list.some((m) => targetKey(m.target) === x.target)} />
      <Dialog open={!!write} onClose={() => setWrite(null)} title={L(`Schimbă ${write?.did}`, `Change ${write?.did}`)}>
        {write && <WriteBody w={write} onDone={(did) => { setWrite(null); if (did.length === 4) void read([did]) }} />}
      </Dialog>
    </div>
  )
}

function WriteBody({ w, onDone }: { w: { did: string; value: string; target: Target }; onDone: (did: string) => void }) {
  const L = useL()
  const [value, setValue] = useState(w.value)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const hex = normalize(value)
  const [current] = useState(normalize(w.value))
  const valid = /^([0-9A-F]{2})+$/.test(hex) && hex.length === current.length
  const cmd = (w.did.length === 2 ? '3B' : '2E') + w.did + (valid ? hex : current)
  const ok = useChecksPass(cmd)
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      await exclusive(async (s) => {
        const back = await writeVerified(s, w.target, cmd)
        if (back !== hex) throw new Error(L(`Modulul a acceptat, dar acum raportează ${spaced(back)}.`, `The module accepted it but now reports ${spaced(back)}.`))
      })
      onDone(w.did)
    } catch (e) {
      setError(errorText(e, L))
      setBusy(false)
    }
  }
  return (
    <>
      <Notice tone="warn">{L('O valoare greșită poate opri o funcție a mașinii, inclusiv frâne sau airbag. Schimbă doar ce știi sigur. Valoarea veche se salvează înainte și o poți pune la loc.', 'A wrong value can disable a car function, brakes or airbags included. Change only what you know for certain. The old value is saved first and can be restored.')}</Notice>
      <Field label={L('Octeți noi', 'New bytes')} error={valid ? null : L(`Trebuie exact ${current.length / 2} octeți hexa`, `Exactly ${current.length / 2} hex bytes are needed`)}>{(id, d) => <input id={id} aria-describedby={d} className="mono" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
      {valid && <p className="mono diff">{fromHex(current).map((x, i) => <span key={i} className={fromHex(hex)[i] !== x ? 'changed' : ''}>{toHex([x])}{fromHex(hex)[i] !== x && ` ${L('devine', 'becomes')} ${toHex([fromHex(hex)[i]])}`} </span>)}</p>}
      <SafetyChecks command={cmd} />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="actions"><HoldButton ms={2500} disabled={!ok || !valid || busy} onDone={() => void run()}>{L('Ține apăsat ca să scrii', 'Hold to write')}</HoldButton></div>
    </>
  )
}

function Audit({ list, onRestore, can }: { list: AuditEntry[]; onRestore: (a: AuditEntry) => void; can: (a: AuditEntry) => boolean }) {
  const L = useL()
  if (!list.length) return null
  return (
    <section>
      <h2>{L('Jurnalul schimbărilor', 'Change log')}</h2>
      <div className="scroll"><table className="data"><thead><tr><th>{L('Când', 'When')}</th><th>{L('Modul', 'Module')}</th><th>{L('Comandă', 'Command')}</th><th>{L('Valoare veche', 'Old value')}</th><th>{L('Rezultat', 'Result')}</th><th /></tr></thead>
        <tbody>{list.map((a) => <tr key={a.t + a.command}><td>{new Date(a.t).toLocaleString()}</td><td className="mono">{a.target}</td><td className="mono">{a.command}</td><td className="mono">{a.before ?? '–'}</td><td>{a.result}</td><td>{can(a) && <button onClick={() => onRestore(a)}>{L('Pune la loc', 'Restore')}</button>}</td></tr>)}</tbody></table></div>
    </section>
  )
}
