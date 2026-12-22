import { useCallback, useEffect, useState } from 'react'
import { deleteRecording, download, listRecordings, loadSeries, toCsv, type RecordingMeta } from '../app/recorder'
import { useL, useRuntime, useStore } from '../app/store'
import type { Point } from '../core/live'
import { getSignal } from '../core/signals'
import { TimeChart } from '../ui/TimeChart'
import { Notice } from '../ui/ui'

const length = (ms: number) => {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`
}

export function RecordingsPage() {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const recording = useRuntime((s) => s.recording)
  const [list, setList] = useState<RecordingMeta[] | null>(null)
  const [open, setOpen] = useState<RecordingMeta | null>(null)
  const [series, setSeries] = useState<Record<string, Point[]>>({})
  const [show, setShow] = useState<string[]>([])
  const [cursor, setCursor] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState('')
  const refresh = useCallback(() => listRecordings().then(setList, () => { setList([]); setError('storage') }), [])
  useEffect(() => void refresh(), [refresh, recording])
  const view = async (m: RecordingMeta) => {
    const s = await loadSeries(m.id)
    setSeries(s)
    setShow(Object.keys(s).filter((id) => getSignal(id)).slice(0, 4))
    setOpen(m)
  }
  return (
    <div className="page">
      <h1>{L('Înregistrări', 'Recordings')}</h1>
      {error && <Notice tone="error">{L('Browserul nu permite salvarea pe disc, de exemplu în fereastră privată.', 'The browser does not allow storage, for example in a private window.')}</Notice>}
      {recording && <Notice>{L('O înregistrare e în curs. Apare aici după ce o oprești din Bord.', 'A recording is running. It appears here after you stop it on the dashboard.')}</Notice>}
      {list && !list.length && <div className="empty"><p>{L('Apasă Înregistrează pe bord în timpul unui drum. Tot ce arată bordul se salvează aici, cu grafice și export CSV.', 'Press Record on the dashboard during a drive. Everything the dashboard shows is saved here, with charts and CSV export.')}</p></div>}
      <ul className="history">
        {list?.map((m) => (
          <li key={m.id}><button aria-current={open?.id === m.id} onClick={() => void view(m)}><span>{m.name}</span><span>{new Date(m.start).toLocaleString()}</span><span>{length(m.end - m.start)}, {m.signals.length} {L('senzori', 'sensors')}</span></button></li>
        ))}
      </ul>
      {open && (
        <section>
          <div className="page-head"><h2>{open.name}, {length(open.end - open.start)}</h2>
            <div className="actions">
              <button onClick={() => download(`bord-${new Date(open.start).toISOString().slice(0, 16).replaceAll(':', '-')}.csv`, toCsv(open, series, lang), 'text/csv')}>{L('Descarcă CSV', 'Download CSV')}</button>
              {confirm === open.id
                ? <button className="danger" onClick={() => void deleteRecording(open.id).then(() => { setOpen(null); void refresh() })}>{L('Da, șterge definitiv', 'Yes, delete for good')}</button>
                : <button onClick={() => setConfirm(open.id)}>{L('Șterge', 'Delete')}</button>}
            </div></div>
          <div className="chips">{Object.keys(series).filter((id) => getSignal(id)).map((id) => <label key={id}><input type="checkbox" checked={show.includes(id)} onChange={() => setShow(show.includes(id) ? show.filter((x) => x !== id) : [...show, id])} />{getSignal(id)!.name[lang]}</label>)}</div>
          <p className="note">{cursor ? L(`La ${length(cursor - open.start)}`, `At ${length(cursor - open.start)}`) : L('Mută cursorul pe un grafic ca să compari același moment în toate.', 'Move over a chart to compare the same moment in all of them.')}</p>
          <div className="chart-grid">{show.map((id) => <TimeChart key={id} id={id} points={series[id]} from={open.start} to={Math.max(open.end, open.start + 1000)} cursor={cursor} onCursor={setCursor} />)}</div>
        </section>
      )}
    </div>
  )
}
