import { useEffect, useRef, useState } from 'react'
import { exclusive, log, onLog, poller, session } from '../app/connection'
import { download } from '../app/recorder'
import { errorText, reasonText } from '../app/reasons'
import { useL, useRuntime, useStore } from '../app/store'
import { assess, normalize } from '../core/guard'
import type { Target } from '../core/session'
import { NeedCar } from '../ui/NeedCar'
import { Dialog, HoldButton, Notice, Segmented } from '../ui/ui'
import { SafetyChecks, useChecksPass } from './DiagnosePage'

interface Line { id: number; kind: 'in' | 'out' | 'err'; text: string }
let nextId = 1

export function ConsolePage() {
  const L = useL()
  const ready = useRuntime((s) => s.status === 'ready')
  const [tab, setTab] = useState<'cmd' | 'bus' | 'log'>('cmd')
  return (
    <div className="page">
      <h1>{L('Consolă', 'Console')}</h1>
      {!ready ? <NeedCar what={L('Trimite comenzi direct, ascultă magistrala CAN și vezi tot ce vorbește aplicația cu adaptorul.', 'Send commands directly, listen to the CAN bus and see everything the app says to the adapter.')} /> : (
        <>
          <Segmented label={L('Secțiune', 'Section')} value={tab} onChange={setTab} options={[['cmd', L('Comenzi', 'Commands')], ['bus', L('Trafic CAN', 'CAN traffic')], ['log', L('Jurnal', 'Log')]]} />
          {tab === 'cmd' ? <Commands /> : tab === 'bus' ? <Bus /> : <Log />}
        </>
      )}
    </div>
  )
}

function Commands() {
  const L = useL()
  const level = useStore((s) => s.level)
  const [cmd, setCmd] = useState('')
  const [head, setHead] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [history, setHistory] = useState<string[]>([])
  const [pos, setPos] = useState(-1)
  const [confirm, setConfirm] = useState<{ cmd: string; target: Target | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  // Newer Chrome returns a promise here, which must not become the effect's cleanup.
  useEffect(() => {
    void end.current?.scrollIntoView({ block: 'nearest' })
  }, [lines])
  const add = (kind: Line['kind'], text: string[]) => setLines((l) => [...l, ...text.map((t) => ({ id: nextId++, kind, text: t }))].slice(-300))
  const text = normalize(cmd)
  const preview = text ? assess(text, level, { speed: 0, rpm: 0, voltage: 14 }) : null
  const h = normalize(head)
  const headOk = !h || /^([0-9A-F]{3}|[0-9A-F]{8})$/.test(h)
  const target: Target | null = h && headOk ? { tx: h, rx: h.length === 3 ? (parseInt(h, 16) + 8).toString(16).toUpperCase() : h.slice(0, 4) + h.slice(6) + h.slice(4, 6) } : null

  const send = async (c: string, t: Target | null, permit = false) => {
    setBusy(true)
    add('in', [`${t ? t.tx + '  ' : ''}${c}`])
    try {
      const res = await exclusive((s) => {
        if (permit) s.permit(c, t)
        return s.console(c, t)
      })
      add('out', res.length ? res : ['OK'])
    } catch (e) {
      add('err', [errorText(e, L)])
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!text || busy || !headOk) return
    setHistory((x) => [text, ...x.filter((y) => y !== text)].slice(0, 50))
    setPos(-1)
    setCmd('')
    if (preview?.confirm) setConfirm({ cmd: text, target })
    else void send(text, target)
  }
  const quick: [string, string][] = [['0100', L('Senzori acceptați', 'Supported sensors')], ['0902', 'VIN'], ['03', L('Erori', 'Codes')], ['ATRV', L('Tensiune', 'Voltage')], ['ATDP', L('Protocol', 'Protocol')], ['ATI', L('Adaptor', 'Adapter')]]
  return (
    <>
      <div className="terminal" role="log" aria-label={L('Răspunsuri', 'Answers')} tabIndex={0}>
        {!lines.length && <p>{L('Scrie o comandă AT sau o cerere hexa, de exemplu 010C pentru turație.', 'Type an AT command or a hex request, for example 010C for engine speed.')}</p>}
        {lines.map((l) => <div key={l.id} data-kind={l.kind}>{l.text}</div>)}
        <div ref={end} />
      </div>
      <form className="cmd" onSubmit={submit}>
        <input className="mono head" value={head} onChange={(e) => setHead(e.target.value)} placeholder={L('modul', 'module')} aria-label={L('Adresa modulului, gol pentru toate', 'Module address, empty for all')} aria-invalid={!headOk} />
        <input className="mono" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="010C" aria-label={L('Comandă', 'Command')} autoCapitalize="characters" autoComplete="off" spellCheck={false}
          onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (!d) return; e.preventDefault(); const p = Math.max(-1, Math.min(history.length - 1, pos + d)); setPos(p); setCmd(p < 0 ? '' : history[p]) }} />
        <button className="primary" disabled={!text || busy || !headOk || (preview ? !preview.allow : false)}>{L('Trimite', 'Send')}</button>
      </form>
      {preview && !preview.allow && <p className="note is-error" role="status">{reasonText(preview.reason, L)}</p>}
      <div className="quick">{quick.map(([c, t]) => <button key={c} disabled={busy} onClick={() => void send(c, null)}><b className="mono">{c}</b> {t}</button>)}</div>
      <Dialog open={!!confirm} onClose={() => setConfirm(null)} title={L('Comanda schimbă ceva în mașină', 'This command changes something in the car')}>
        {confirm && <ConfirmBody cmd={confirm.cmd} target={confirm.target} onDone={() => { const c = confirm; setConfirm(null); void send(c.cmd, c.target, true) }} />}
      </Dialog>
    </>
  )
}
function ConfirmBody({ cmd, target, onDone }: { cmd: string; target: Target | null; onDone: () => void }) {
  const L = useL()
  const ok = useChecksPass(cmd)
  return (
    <>
      <p><b className="mono">{cmd}</b> {L('către', 'to')} {target ? target.tx : L('toate modulele', 'all modules')}</p>
      <SafetyChecks command={cmd} />
      <div className="actions"><HoldButton ms={2500} disabled={!ok} onDone={onDone}>{L('Ține apăsat ca să trimiți', 'Hold to send')}</HoldButton></div>
    </>
  )
}

interface Frame { id: string; data: string[]; changed: boolean[]; count: number; first: number; last: number }
function Bus() {
  const L = useL()
  const can = useRuntime((s) => s.protocol >= 6)
  const wide = useRuntime((s) => s.protocol === 7 || s.protocol === 9)
  const [on, setOn] = useState(false)
  const [rows, setRows] = useState<Frame[]>([])
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  const map = useRef(new Map<string, Frame>())
  const raw = useRef<string[]>([])
  const stop = useRef<(() => Promise<void>) | null>(null)
  useEffect(() => () => void stop.current?.(), [])
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setRows([...map.current.values()].map((f) => ({ ...f })).sort((a, b) => a.id.localeCompare(b.id))), 250)
    return () => clearInterval(t)
  }, [on])
  const start = async () => {
    setError('')
    map.current.clear()
    raw.current = []
    const n = wide ? 8 : 3
    let finish = () => {}
    try {
      const halt = await session!.sniff((line) => {
        const l = line.replace(/\s/g, '')
        if (/BUFFERFULL/i.test(l)) return void setError(L('Adaptorul nu ține pasul cu traficul. Unele mesaje se pierd.', 'The adapter cannot keep up with the traffic. Some messages are lost.'))
        if (!/^[0-9A-F]+$/i.test(l) || l.length <= n) return
        const data = l.slice(n).match(/../g) ?? []
        const f = map.current.get(l.slice(0, n))
        const now = Date.now()
        if (raw.current.length < 200_000) raw.current.push(`${now},${l.slice(0, n)},${data.join(' ')}`)
        map.current.set(l.slice(0, n), { id: l.slice(0, n), data, changed: data.map((x, i) => !!f && f.data[i] !== x), count: (f?.count ?? 0) + 1, first: f?.first ?? now, last: now })
      })
      // Live reading waits until listening ends.
      void poller?.hold(() => new Promise<void>((r) => (finish = r)))
      stop.current = async () => {
        stop.current = null
        await halt()
        finish()
        setOn(false)
      }
      setOn(true)
    } catch (e) {
      setError(errorText(e, L))
    }
  }
  if (!can) return <Notice tone="warn">{L('Mașina nu folosește CAN pe mufa OBD.', 'This car does not use CAN on its OBD port.')}</Notice>
  return (
    <>
      <p>{L('Doar ascultă, nu trimite nimic. Multe mașini noi au un gateway care ține mufa OBD liniștită, deci lista poate rămâne goală.', 'It only listens and sends nothing. Many newer cars have a gateway that keeps the OBD port quiet, so the list may stay empty.')}</p>
      <div className="actions">
        {on ? <button className="primary" onClick={() => void stop.current?.()}>{L('Oprește ascultarea', 'Stop listening')}</button> : <button className="primary" onClick={() => void start()}>{L('Ascultă traficul', 'Listen to traffic')}</button>}
        <input className="mono" value={filter} onChange={(e) => setFilter(e.target.value.toUpperCase())} placeholder={L('Filtru ID', 'ID filter')} aria-label={L('Filtru ID', 'ID filter')} />
        <button disabled={!rows.length} onClick={() => download('can.csv', 'ms,id,data\n' + raw.current.join('\n'), 'text/csv')}>{L('Descarcă CSV', 'Download CSV')}</button>
      </div>
      {error && <Notice tone="warn">{error}</Notice>}
      {rows.length > 0 && <div className="scroll"><table className="data"><thead><tr><th>ID</th><th>{L('Octeți', 'Bytes')}</th><th className="n">{L('Mesaje', 'Messages')}</th><th className="n">{L('Interval', 'Interval')}</th></tr></thead>
        <tbody>{rows.filter((r) => r.id.includes(filter)).map((r) => <tr key={r.id}><th scope="row" className="mono">{r.id}</th><td className="mono bytes">{r.data.map((x, i) => <span key={i} className={r.changed[i] ? 'changed' : ''}>{x} </span>)}</td><td className="n">{r.count}</td><td className="n">{r.count > 1 ? `${Math.round((r.last - r.first) / (r.count - 1))} ms` : '–'}</td></tr>)}</tbody></table></div>}
    </>
  )
}

function Log() {
  const L = useL()
  const [, tick] = useState(0)
  useEffect(() => {
    let dirty = false
    const off = onLog(() => (dirty = true))
    const t = setInterval(() => dirty && ((dirty = false), tick((n) => n + 1)), 500)
    return () => {
      off()
      clearInterval(t)
    }
  }, [])
  const line = (e: (typeof log)[number]) => `${new Date(e.t).toISOString().slice(11, 23)} ${{ tx: '>', rx: '<', note: '!' }[e.dir]} ${e.text}`
  return (
    <>
      <div className="actions"><button onClick={() => download('bord-jurnal.txt', log.map(line).join('\n'))}>{L('Descarcă jurnalul', 'Download log')}</button></div>
      <p className="note">{L('Jurnalul poate conține seria de șasiu. Verifică înainte să îl trimiți cuiva.', 'The log may contain the VIN. Check it before you share it.')}</p>
      <div className="terminal" tabIndex={0} role="log" aria-label={L('Jurnal', 'Log')} aria-live="off">{log.slice(-150).map((e, i) => <div key={i} data-kind={e.dir === 'tx' ? 'in' : e.dir === 'rx' ? 'out' : 'err'}>{line(e)}</div>)}</div>
    </>
  )
}
