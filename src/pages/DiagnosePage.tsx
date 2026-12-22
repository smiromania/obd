import { useEffect, useRef, useState } from 'react'
import { CaretDown, CheckCircle, CircleDashed, Engine, Printer, Warning } from '@phosphor-icons/react'
import { exclusive, live, session, setDriveMode } from '../app/connection'
import { download } from '../app/recorder'
import { errorText, reasonText } from '../app/reasons'
import { useL, useRuntime, useStore, type Report } from '../app/store'
import type { Dtc, Readiness } from '../core/dtc'
import { classify } from '../core/guard'
import { Session, targetKey, type ModuleInfo } from '../core/session'
import { getSignal } from '../core/signals'
import { convert, unitLabel } from '../core/units'
import { isMakerCode, loadDetail, useTitle, type DtcDetail } from '../data/dtc'
import { NeedCar } from '../ui/NeedCar'
import { Dialog, HoldButton, Notice } from '../ui/ui'

export const moduleName = (m: ModuleInfo) => m.ident.name || m.name || `${m.target.tx}`

export function carName(vin: string) {
  const { car } = useStore.getState()
  return car.slug ? car.slug.replaceAll('-', ' ') : vin || 'OBD'
}

export function DiagnosePage() {
  const L = useL()
  const ready = useRuntime((s) => s.status === 'ready')
  const can = useRuntime((s) => s.protocol >= 6)
  const kind = useRuntime((s) => s.kind)
  const reports = useStore((s) => s.reports)
  const addReport = useStore((s) => s.addReport)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState('')
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [error, setError] = useState('')
  const [clearing, setClearing] = useState<{ mod: ModuleInfo | null } | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const report = reports.find((r) => r.id === openId) ?? reports[0]

  const check = async (): Promise<Report | null> => {
    setError('')
    setBusy(L('Citesc erorile', 'Reading codes'))
    try {
      const r = await exclusive(async (s) => {
        const { modules, failed } = await s.readDtcs()
        setBusy(L('Citesc testele de emisii', 'Reading emission tests'))
        const readiness = await s.readReadiness()
        const freeze = await s.readFreezeFrame()
        const tests = await s.readMonitorTests()
        const vin = useRuntime.getState().vin
        return { id: crypto.randomUUID(), t: Date.now(), vin, car: carName(vin), dtcs: Object.fromEntries(modules), failed, readiness, freeze, tests, modules: [], demo: kind === 'sim' } satisfies Report
      })
      addReport(r)
      setOpenId(r.id)
      return r
    } catch (e) {
      setError(errorText(e, L))
      return null
    } finally {
      setBusy('')
    }
  }

  const scan = async () => {
    const base = report && Date.now() - report.t < 600_000 && report.vin === useRuntime.getState().vin ? report : await check()
    if (!base) return
    setError('')
    setBusy(L('Caut module', 'Looking for modules'))
    abort.current = new AbortController()
    const signal = abort.current.signal
    try {
      const modules = await exclusive((s) => s.scanModules((d, t, found) => {
        setProgress([d, t])
        addReport({ ...base, modules: found })
      }, signal))
      addReport({ ...base, modules })
      setOpenId(base.id)
    } catch (e) {
      setError(errorText(e, L))
    } finally {
      setBusy('')
      setProgress(null)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{L('Diagnoză', 'Diagnosis')}</h1>
        {ready && (
          <div className="actions">
            <button className="primary" disabled={!!busy} onClick={() => void check()}><Engine size={18} />{L('Verifică mașina', 'Check the car')}</button>
            {can && <button disabled={!!busy} onClick={() => void scan()}>{L('Scanează toate modulele', 'Scan all modules')}</button>}
          </div>
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {busy && (
        <div className="scan" role="status">
          <span>{busy}{progress && `, ${Math.round((progress[0] / progress[1]) * 100)}%`}</span>
          {progress && <><progress value={progress[0]} max={progress[1]} aria-label={busy} /><button onClick={() => abort.current?.abort()}>{L('Oprește', 'Stop')}</button></>}
        </div>
      )}
      {!report && (ready
        ? <div className="empty"><p>{L('Verificarea citește erorile, testele de emisii și datele salvate la apariția defectului. Durează câteva secunde și nu schimbă nimic în mașină.', 'The check reads trouble codes, emission tests and the data saved when the fault appeared. It takes a few seconds and changes nothing in the car.')}</p></div>
        : <NeedCar what={L('Aici apar erorile din mașină, explicate, cu cauze probabile.', 'Trouble codes from the car appear here, explained, with likely causes.')} />)}
      {report && <ReportView r={report} onClear={ready && report.vin === useRuntime.getState().vin ? (mod) => setClearing({ mod }) : undefined} />}
      {reports.length > 1 && (
        <section>
          <h2>{L('Verificări anterioare', 'Earlier checks')}</h2>
          <ul className="history">
            {reports.map((r) => <li key={r.id}><button aria-current={r.id === report?.id} onClick={() => { setOpenId(r.id); scrollTo({ top: 0 }) }}><span>{r.car}{r.demo && L(' (simulat)', ' (simulated)')}</span><span>{new Date(r.t).toLocaleString()}</span><span>{L(`${countCodes(r)} erori`, `${countCodes(r)} codes`)}</span></button></li>)}
          </ul>
        </section>
      )}
      <ClearDialog open={clearing} onClose={() => setClearing(null)} onDone={() => { setClearing(null); void check() }} />
    </div>
  )
}

const uniqueCodes = (r: Report) => new Set([...Object.values(r.dtcs).flat(), ...r.modules.flatMap((m) => m.dtcs)].map((d) => d.code))
const countCodes = (r: Report) => uniqueCodes(r).size

function ReportView({ r, onClear }: { r: Report; onClear?: (m: ModuleInfo | null) => void }) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const units = useStore((s) => s.units)
  const all = Object.values(r.dtcs).flat()
  const main = [...new Map(all.map((d) => [d.code, d])).values()]
  const kinds = (code: string) => [...new Set(all.filter((d) => d.code === code).map((d) => d.kind))]
  const extra = r.modules.filter((m) => m.dtcs.some((d) => !main.some((x) => x.code === d.code)))
  const readFailed = r.failed.includes('03')
  const total = countCodes(r)
  return (
    <article className="report">
      <div className={`verdict ${readFailed ? 'is-unknown' : total ? 'has-codes' : 'is-clean'}`}>
        {readFailed ? <CircleDashed size={34} /> : total ? <Warning size={34} weight="fill" /> : <CheckCircle size={34} weight="fill" />}
        <div>
          <h2>{readFailed && !total ? L('Erorile nu au putut fi citite', 'Codes could not be read') : total ? (total === 1 ? L('O eroare găsită', 'One code found') : L(`${total} erori găsite`, `${total} codes found`)) : L('Nicio eroare memorată', 'No stored codes')}</h2>
          <p>{r.car}{r.demo && L(', mașină simulată', ', simulated car')}{r.vin && <>, <span className="mono">{r.vin}</span></>}, {new Date(r.t).toLocaleString()}</p>
        </div>
        <div className="actions no-print">
          <button onClick={() => print()}><Printer size={18} />{L('Tipărește', 'Print')}</button>
          <button onClick={() => download(`bord-${new Date(r.t).toISOString().slice(0, 16).replaceAll(':', '-')}.json`, JSON.stringify(r, null, 2), 'application/json')}>{L('Descarcă', 'Download')}</button>
          {onClear && total > 0 && <button className="danger" onClick={() => onClear(null)}>{L('Șterge erorile', 'Clear codes')}</button>}
        </div>
      </div>
      {readFailed && <Notice tone="warn">{L('Mașina nu a răspuns la cererea de erori. Lipsa lor aici nu înseamnă că nu există.', 'The car did not answer the code request. An empty list here does not mean there are none.')}</Notice>}
      {main.length > 0 && <ul className="codes">{main.map((d) => <Code key={d.code} d={d} kinds={kinds(d.code)} />)}</ul>}
      {extra.map((m) => (
        <section key={targetKey(m.target)}>
          <div className="mod-head"><h3>{moduleName(m)}</h3>{onClear && <button className="no-print" onClick={() => onClear(m)}>{L('Șterge în modul', 'Clear in this module')}</button>}</div>
          <ul className="codes">{m.dtcs.filter((d) => !main.some((x) => x.code === d.code)).map((d) => <Code key={d.code + d.ftb} d={d} kinds={[d.kind]} />)}</ul>
        </section>
      ))}
      {r.modules.length > 0 && (
        <section>
          <h2>{L('Module găsite', 'Modules found')}</h2>
          <div className="scroll"><table className="data"><thead><tr><th>{L('Modul', 'Module')}</th><th>{L('Adresă', 'Address')}</th><th>{L('Cod piesă', 'Part number')}</th><th>{L('Erori', 'Codes')}</th></tr></thead>
            <tbody>{r.modules.map((m) => <tr key={targetKey(m.target)}><th scope="row">{moduleName(m)}</th><td className="mono">{m.target.tx}</td><td className="mono">{m.ident.part ?? '–'}</td><td>{m.dtcSupport === 'none' ? L('nu le raportează', 'not reported') : m.dtcs.length}</td></tr>)}</tbody></table></div>
        </section>
      )}
      {r.freeze && (
        <section>
          <h2>{L('Când a apărut', 'When it appeared')} <span className="mono">{r.freeze.code}</span></h2>
          <dl className="facts">{r.freeze.values.map((v) => { const s = getSignal(v.id)!; return <div key={v.id}><dt>{s.name[lang]}</dt><dd>{convert(v.value, s.unit, units).toFixed(s.digits)} {unitLabel(s.unit, units)}</dd></div> })}</dl>
        </section>
      )}
      {r.readiness && <ReadinessView r={r.readiness} />}
      {r.tests.length > 0 && <Tests r={r} />}
    </article>
  )
}

function Code({ d, kinds }: { d: Dtc; kinds: Dtc['kind'][] }) {
  const L = useL()
  const title = useTitle(d.code)
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<DtcDetail | null | 'error'>()
  const lang = useStore((s) => s.lang)
  const names = { stored: L('memorată', 'stored'), pending: L('în așteptare', 'pending'), permanent: L('permanentă', 'permanent') }
  useEffect(() => {
    if (open && info === undefined) loadDetail(d.code).then(setInfo, () => setInfo('error'))
  }, [open, info, d.code])
  const maker = isMakerCode(d.code)
  const likely: Record<string, string> = { high: L('probabil', 'likely'), medium: L('posibil', 'possible'), low: L('mai rar', 'less often') }
  return (
    <li>
      <button className="code" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b className="mono">{d.code}{d.ftb && d.ftb !== '00' && `-${d.ftb}`}</b>
        <span>{title ?? (maker ? L('Cod propriu producătorului', 'Maker-specific code') : L('Fără descriere în baza de date', 'No description in the database'))}<small>{kinds.map((k) => names[k]).join(', ')}</small></span>
        <CaretDown size={18} className="caret" />
      </button>
      {open && (
        <div className="code-info">
          {info === undefined && <p>{L('Se încarcă', 'Loading')}</p>}
          {info === 'error' && <p>{L('Detaliile nu sunt disponibile fără internet.', 'Details are not available offline.')}</p>}
          {info === null && <p>{maker ? L('Înțelesul depinde de marcă. Caută codul împreună cu modelul și motorul.', 'Its meaning depends on the brand. Search the code together with model and engine.') : L('Nu am detalii pentru acest cod.', 'There are no details for this code.')}</p>}
          {info && info !== 'error' && (
            <>
              {lang === 'ro' && <p className="note">Explicațiile detaliate sunt disponibile doar în engleză.</p>}
              {info.d && <p lang="en">{info.d}</p>}
              {info.l === 1 && <p><Warning size={16} /> {L('Mașina poate intra în mod de avarie.', 'The car may enter limp mode.')}</p>}
              <div className="cols">
                {info.c.length > 0 && <div><h4>{L('Cauze', 'Causes')}</h4><ul lang="en">{info.c.map(([t, k]) => <li key={t}>{t} <small lang={lang}>{likely[k] ?? ''}</small></li>)}</ul></div>}
                {info.s.length > 0 && <div><h4>{L('Simptome', 'Symptoms')}</h4><ul lang="en">{info.s.map((t) => <li key={t}>{t}</li>)}</ul></div>}
              </div>
              {info.r.length > 0 && <p className="note">{L('Coduri înrudite', 'Related codes')}: <span className="mono">{info.r.join(', ')}</span></p>}
            </>
          )}
        </div>
      )}
    </li>
  )
}

function ReadinessView({ r }: { r: Readiness }) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const list = r.monitors.filter((m) => m.supported)
  const open = list.filter((m) => !m.ready)
  return (
    <section>
      <h2>{L('Pregătire pentru testul de emisii', 'Emission test readiness')}</h2>
      <p>{r.mil ? L('Martorul de motor e aprins, deci mașina nu ar trece.', 'The engine light is on, so the car would not pass.') : open.length ? L(`${open.length} din ${list.length} teste nu s-au terminat. Mai mergi câteva zile, în oraș și pe drum deschis.`, `${open.length} of ${list.length} tests are not finished. Drive a few more days, in town and on open roads.`) : L('Toate testele s-au terminat și martorul de motor e stins.', 'All tests are finished and the engine light is off.')}</p>
      <ul className="monitors">{list.map((m) => <li key={m.id} data-ready={m.ready}>{m.ready ? <CheckCircle size={20} weight="fill" /> : <CircleDashed size={20} />}{m.name[lang]}<small>{m.ready ? L('terminat', 'finished') : L('neterminat', 'not finished')}</small></li>)}</ul>
    </section>
  )
}

const MID: [number, number, string, string][] = [
  [0x01, 0x10, 'Sondă lambda', 'Oxygen sensor'], [0x21, 0x24, 'Catalizator', 'Catalyst'], [0x31, 0x38, 'EGR sau VVT', 'EGR or VVT'], [0x39, 0x3d, 'EVAP', 'EVAP'],
  [0x41, 0x50, 'Încălzire sondă', 'Sensor heater'], [0x61, 0x64, 'Catalizator încălzit', 'Heated catalyst'], [0x71, 0x74, 'Aer secundar', 'Secondary air'], [0x81, 0x84, 'Alimentare', 'Fuel system'],
  [0x85, 0x86, 'Presiune turbo', 'Boost'], [0x90, 0x99, 'Tratare NOx', 'NOx treatment'], [0xa1, 0xad, 'Rateuri', 'Misfire'], [0xb0, 0xb5, 'Filtru de particule', 'Particulate filter'],
]
function Tests({ r }: { r: Report }) {
  const L = useL()
  const name = (mid: number) => {
    const m = MID.find(([a, b]) => mid >= a && mid <= b)
    if (!m) return `$${mid.toString(16).toUpperCase()}`
    return mid >= 0xa2 && mid <= 0xad ? L(`Rateuri, cilindrul ${mid - 0xa1}`, `Misfire, cylinder ${mid - 0xa1}`) : L(m[2], m[3])
  }
  return (
    <section>
      <h2>{L('Teste interne ale motorului', 'Engine self-tests')}</h2>
      <p>{L('Un rezultat aproape de limită arată o piesă care obosește, chiar fără eroare. Valorile sunt cele brute din calculator.', 'A result close to its limit shows a part wearing out, even without a code. Values are raw, as stored in the car.')}</p>
      <div className="scroll"><table className="data"><thead><tr><th>{L('Test', 'Test')}</th><th>{L('Rezultat', 'Result')}</th><th>{L('Limite', 'Limits')}</th><th>{L('Verdict', 'Verdict')}</th></tr></thead>
        <tbody>{r.tests.map((t) => <tr key={`${t.mid}-${t.tid}`}><th scope="row">{name(t.mid)}{t.mid >= 0xa1 && t.mid <= 0xad && <small> {t.tid === 0x0b ? L('medie pe zece drumuri', 'average of ten drives') : t.tid === 0x0c ? L('drumul curent', 'current drive') : ''}</small>}</th><td>{t.value}</td><td>{t.min} – {t.max}</td><td data-zone={t.pass ? 'ok' : 'crit'}>{t.pass ? L('trecut', 'passed') : L('picat', 'failed')}</td></tr>)}</tbody></table></div>
    </section>
  )
}

/** Live preconditions for a guarded command, checked again by the session right before sending. */
export function SafetyChecks({ command }: { command: string }) {
  const L = useL()
  const kind = useRuntime((s) => s.kind)
  const ev = useStore((s) => s.vehicle.fuel === 'ev')
  const level = useStore((s) => s.level)
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(t)
  }, [])
  const speed = live.get('speed')
  const rpm = live.get('rpm')
  const volt = live.get('battery') ?? session?.car.voltage ?? null
  const { risk } = classify(command)
  const rows: [string, boolean][] = [
    [L('Mașina stă pe loc', 'The car is standing still'), speed === 0],
    ...(ev ? [] : [[L('Motorul e oprit, contactul e pus', 'Engine off, ignition on'), rpm === 0] as [string, boolean]]),
    ...(risk === 'clear' ? [] : [[L('Bateria are cel puțin 12 V', 'The battery has at least 12 V'), volt !== null && volt >= 12] as [string, boolean]]),
  ]
  return (
    <>
      <ul className="checks">{rows.map(([t, ok]) => <li key={t} data-ok={ok}>{ok ? <CheckCircle size={20} weight="fill" /> : <CircleDashed size={20} />}{t}</li>)}</ul>
      {level === 'read' && <Notice tone="warn">{reasonText('needs-service', L)}</Notice>}
      {kind === 'sim' && <div className="actions"><button onClick={() => setDriveMode('off')}>{L('Oprește motorul simulat', 'Stop the simulated engine')}</button></div>}
    </>
  )
}
export function useChecksPass(command: string) {
  const level = useStore((s) => s.level)
  const ev = useStore((s) => s.vehicle.fuel === 'ev')
  const [ok, setOk] = useState(false)
  useEffect(() => {
    const t = setInterval(() => {
      const { risk } = classify(command)
      const parked = live.get('speed') === 0 && (ev || live.get('rpm') === 0)
      const volt = live.get('battery') ?? session?.car.voltage ?? null
      const enough = risk === 'clear' ? level !== 'read' : level === 'expert' && volt !== null && volt >= 12
      setOk(parked && enough)
    }, 300)
    return () => clearInterval(t)
  }, [command, level, ev])
  return ok
}

function ClearDialog({ open, onClose, onDone }: { open: { mod: ModuleInfo | null } | null; onClose: () => void; onDone: () => void }) {
  const L = useL()
  return (
    <Dialog open={!!open} onClose={onClose} title={open?.mod ? L(`Șterge erorile din ${moduleName(open.mod)}`, `Clear codes in ${moduleName(open.mod)}`) : L('Șterge erorile motorului', 'Clear engine codes')}>
      {open && <ClearBody mod={open.mod} onDone={onDone} />}
    </Dialog>
  )
}
function ClearBody({ mod, onDone }: { mod: ModuleInfo | null; onDone: () => void }) {
  const L = useL()
  const cmd = Session.clearCommand(mod)
  const ok = useChecksPass(cmd)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      await exclusive(async (s) => {
        s.permit(cmd, mod?.target ?? null)
        await s.clearDtcs(mod)
      })
      onDone()
    } catch (e) {
      setError(errorText(e, L))
      setBusy(false)
    }
  }
  return (
    <>
      <ul className="rules">
        <li>{L('Ștergerea nu repară nimic. Dacă defectul există, codul revine.', 'Clearing repairs nothing. If the fault is real, the code returns.')}</li>
        {!mod && <li>{L('Testele de emisii pornesc de la zero. Nu șterge înainte de ITP.', 'Emission tests start over. Do not clear right before an inspection.')}</li>}
        <li>{L('Raportul de acum rămâne salvat în aplicație.', 'The current report stays saved in the app.')}</li>
      </ul>
      <SafetyChecks command={cmd} />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="actions"><HoldButton disabled={!ok || busy} onDone={() => void run()}>{L('Ține apăsat ca să ștergi', 'Hold to clear')}</HoldButton></div>
    </>
  )
}
