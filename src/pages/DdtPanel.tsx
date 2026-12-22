import { useMemo, useState } from 'react'
import { exclusive } from '../app/connection'
import { errorText } from '../app/reasons'
import { useL, useStore } from '../app/store'
import { decodeDdt, ddtSensor, encodeDdt, matchIdent, openZip, parseDdt, parseInput, writeVerified, type DdtFile, type DdtParam, type IdentMatch } from '../core/ddt'
import { ElmError } from '../core/elm'
import { toHex } from '../core/frames'
import type { Target } from '../core/session'
import { Dialog, Field, HoldButton, Notice } from '../ui/ui'
import { SafetyChecks, useChecksPass } from './DiagnosePage'

const MAX = 300

/** Named parameters from an ECU file the user already has. */
export function DdtPanel({ fallback }: { fallback: Target }) {
  const L = useL()
  const level = useStore((s) => s.level)
  const { custom, set } = useStore()
  const [file, setFile] = useState<DdtFile | null>(null)
  const [zip, setZip] = useState<ReturnType<typeof openZip> | null>(null)
  const [find, setFind] = useState('')
  const [match, setMatch] = useState<IdentMatch | null>(null)
  const [answers, setAnswers] = useState<Record<string, number[]>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [edit, setEdit] = useState<DdtParam | null>(null)
  const target = file?.target ?? fallback

  const load = (source: string) => {
    setAnswers({})
    setMatch(null)
    setFind('')
    try {
      setFile(parseDdt(source))
      setError('')
    } catch {
      setFile(null)
      setError(L('Fișierul nu conține parametri de calculator pe care aplicația îi poate citi.', 'This file holds no ECU parameters that the app can read.'))
    }
  }
  const open = async (f?: File) => {
    if (!f) return
    try {
      if (/\.zip$/i.test(f.name)) {
        setFile(null)
        setFind('')
        setError('')
        setZip(openZip(await f.arrayBuffer()))
      } else {
        setZip(null)
        load(await f.text())
      }
    } catch {
      setError(L('Arhiva nu poate fi deschisă.', 'The archive cannot be opened.'))
    }
  }
  const read = async (reqs: string[]) => {
    if (!file) return
    setError('')
    try {
      await exclusive(async (s) => {
        if (!match) setMatch(await matchIdent(s, target, file.idents))
        let silent = 0
        for (const [i, r] of reqs.entries()) {
          setBusy(`${i + 1}/${reqs.length}`)
          try {
            const data = await s.query(target, r)
            setAnswers((a) => ({ ...a, [r]: data }))
            silent = 0
          } catch (e) {
            if (!(e instanceof ElmError)) continue
            if (e.code === 'closed' || ++silent >= 4) throw e
          }
        }
      })
    } catch (e) {
      setError(errorText(e, L))
    } finally {
      setBusy('')
    }
  }

  const q = find.trim().toLowerCase()
  const names = useMemo(() => (zip ? zip.names.filter((n) => n.toLowerCase().includes(q)).slice(0, 100) : []), [zip, q])
  const rows = useMemo(() => (file ? file.params.filter((p) => p.name.toLowerCase().includes(q)) : []), [file, q])
  const shown = rows.slice(0, MAX)
  return (
    <section>
      <h2>{L('Parametri din fișiere ddt4all', 'Parameters from ddt4all files')}</h2>
      <p>{L('Dacă ai deja baza de calculatoare Renault și Dacia folosită de ddt4all, deschide aici un fișier JSON, XML sau arhiva ZIP. Fișierul rămâne pe dispozitivul tău.', 'If you already have the Renault and Dacia ECU database used by ddt4all, open a JSON file, an XML file or the ZIP archive here. The file stays on your device.')}</p>
      <div className="actions">
        <label className="button">{L('Deschide fișier', 'Open file')}<input className="sr" type="file" accept=".json,.xml,.zip" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} /></label>
        {file && zip && <button onClick={() => { setFile(null); setFind('') }}>{L('Alt calculator din arhivă', 'Another ECU from the archive')}</button>}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {(file || zip) && <Field label={file ? L('Caută parametru', 'Find parameter') : L('Caută calculator', 'Find ECU')}>{(id) => <input id={id} value={find} onChange={(e) => setFind(e.target.value)} />}</Field>}
      {zip && !file && <ul className="mod-list">{names.map((n) => <li key={n}><button onClick={() => void zip.read(n).then(load, () => setError(L('Fișierul din arhivă e deteriorat.', 'The file in the archive is damaged.')))}>{n}</button></li>)}</ul>}
      {file && (
        <>
          <div className="mod-head">
            <h3>{file.name}</h3>
            <span className="mono">{target.tx} / {target.rx}</span>
            {busy ? <span role="status">{L('Citesc', 'Reading')} {busy}</span> : <button className="primary" onClick={() => void read([...new Set(shown.map((p) => p.read))])}>{L('Citește parametrii afișați', 'Read the parameters shown')}</button>}
          </div>
          {!file.target && <Notice tone="warn">{L('Fișierul nu are adrese CAN. Folosesc modulul ales mai sus.', 'The file has no CAN addresses. The module chosen above is used.')}</Notice>}
          {match === 'match' && <Notice tone="ok">{L('Fișierul corespunde versiunii din mașină.', 'The file matches the version in the car.')}</Notice>}
          {match === 'mismatch' && <Notice tone="error">{L('Fișierul e pentru altă versiune de calculator. Valorile pot fi greșite, iar scrierea e blocată.', 'The file is for another version of this module. Values may be wrong, and writing is blocked.')}</Notice>}
          {match === 'unknown' && <Notice tone="warn">{L('Nu pot confirma că fișierul e pentru calculatorul din mașină.', 'The app cannot confirm that the file fits the module in the car.')}</Notice>}
          <div className="scroll"><table className="data"><thead><tr><th>{L('Parametru', 'Parameter')}</th><th>{L('Valoare', 'Value')}</th><th>{L('Cerere', 'Request')}</th><th /></tr></thead>
            <tbody>{shown.map((p) => {
              const a = answers[p.read]
              const v = a && decodeDdt(p, a)
              const sensor = ddtSensor(p, target)
              const added = sensor && custom.some((c) => c.name === sensor.name && c.request === sensor.request && c.tx === sensor.tx)
              return (
                <tr key={p.id}><th scope="row">{p.name}</th><td>{v ? `${v.text} ${p.def.scaled ? p.def.unit : ''}` : '–'}</td><td className="mono">{p.read}</td>
                  <td><div className="actions">
                    {sensor && v && <button disabled={!!added} onClick={() => set({ custom: [...custom, sensor] })}>{added ? L('E în senzori', 'In sensors') : L('Pune la senzori', 'Add to sensors')}</button>}
                    {level === 'expert' && p.write && v && v.raw !== null && match !== 'mismatch' && <button onClick={() => setEdit(p)}>{L('Schimbă', 'Change')}</button>}
                  </div></td></tr>
              )
            })}</tbody></table></div>
          {rows.length > MAX && <p className="note">{L(`Apar primii ${MAX} din ${rows.length}. Caută ca să restrângi lista.`, `The first ${MAX} of ${rows.length} are listed. Search to narrow the list.`)}</p>}
        </>
      )}
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit ? L(`Schimbă ${edit.name}`, `Change ${edit.name}`) : ''}>
        {edit && <EditBody p={edit} target={target} answer={answers[edit.read]} sure={match === 'match'} onDone={() => { const r = edit.read; setEdit(null); void read([r]) }} />}
      </Dialog>
    </section>
  )
}

function EditBody({ p, target, answer, sure, onDone }: { p: DdtParam; target: Target; answer: number[]; sure: boolean; onDone: () => void }) {
  const L = useL()
  const [start] = useState(answer)
  const now = decodeDdt(p, start)!
  const [value, setValue] = useState(p.def.list.size ? String(now.raw) : now.text)
  const [ack, setAck] = useState(sure)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const raw = parseInput(p, value)
  const cmd = raw === null ? null : encodeDdt(p, start, raw)
  const ok = useChecksPass(cmd ?? p.write + '00')
  const same = raw === now.raw
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      await exclusive(async (s) => {
        // Built again from a fresh answer, so neighbouring bits that changed meanwhile are kept.
        const fresh = encodeDdt(p, await s.query(target, p.read), raw!)
        if (fresh !== cmd) throw new Error(L('Valorile din modul s-au schimbat între timp. Închide și citește din nou.', 'The values in the module changed meanwhile. Close this and read again.'))
        const back = await writeVerified(s, target, cmd!)
        if (back !== cmd!.slice(p.write!.length)) throw new Error(L(`Modulul a acceptat, dar acum raportează ${back}.`, `The module accepted it but now reports ${back}.`))
      })
      onDone()
    } catch (e) {
      setError(errorText(e, L))
      setBusy(false)
    }
  }
  return (
    <>
      <Notice tone="warn">{L('O valoare greșită poate opri o funcție a mașinii. Se schimbă doar acest parametru, iar octeții vechi se salvează în jurnal.', 'A wrong value can disable a car function. Only this parameter changes, and the old bytes are saved in the log.')}</Notice>
      <p>{L('Acum', 'Now')}: <b>{now.text} {p.def.scaled ? p.def.unit : ''}</b></p>
      <Field label={L('Valoare nouă', 'New value')} error={cmd ? null : L('Valoarea nu încape în acest parametru', 'The value does not fit this parameter')}>
        {(id, d) => p.def.list.size
          ? <select id={id} value={value} onChange={(e) => setValue(e.target.value)}>{!p.def.list.has(now.raw!) && <option value={String(now.raw)}>{now.text}</option>}{[...p.def.list].map(([k, t]) => <option key={k} value={String(k)}>{t}</option>)}</select>
          : <input id={id} aria-describedby={d} value={value} onChange={(e) => setValue(e.target.value)} />}
      </Field>
      {cmd && <p className="mono diff">{toHex(start.slice(p.write!.length / 2))} {L('devine', 'becomes')} {cmd.slice(p.write!.length)}</p>}
      {!sure && <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />{L('Am verificat singur că fișierul e pentru acest calculator', 'I checked myself that the file is for this module')}</label>}
      <SafetyChecks command={cmd ?? p.write + '00'} />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="actions"><HoldButton ms={2500} disabled={!ok || !cmd || same || !ack || busy} onDone={() => void run()}>{L('Ține apăsat ca să scrii', 'Hold to write')}</HoldButton></div>
    </>
  )
}
