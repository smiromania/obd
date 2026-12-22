import { unitLabel } from '../core/units'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowCounterClockwise, CornersOut, DotsThree, FlipHorizontal, PencilSimple, Plus, Record as RecordIcon, SquaresFour, Stop } from '@phosphor-icons/react'
import { live } from '../app/connection'
import { download, startRecording, stopRecording } from '../app/recorder'
import { useL, useRuntime, useStore } from '../app/store'
import { getSignal } from '../core/signals'
import { Board, Thumb } from '../gauges/Board'
import { freeSpot, settle } from '../gauges/layout'
import { SKINS, resolveSkin } from '../gauges/skins'
import { boardName, fromTemplate, TEMPLATES, type Template } from '../gauges/templates'
import { decodeShare, encodeShare } from '../gauges/share'
import { kindInfo, KINDS, type Dashboard, type Kind, type Widget, type WidgetOpts } from '../gauges/types'
import { SensorPicker } from '../ui/SensorPicker'
import { Dialog, Field, Notice, Toggle } from '../ui/ui'

export function DashboardPage() {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const { dashboards, active, set, saveDashboard, removeDashboard } = useStore()
  const board = dashboards.find((d) => d.id === active) ?? dashboards[0]
  const status = useRuntime((s) => s.status)
  const recording = useRuntime((s) => s.recording)
  const [edit, setEdit] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [gallery, setGallery] = useState(false)
  const [menu, setMenu] = useState(false)
  const [mirror, setMirror] = useState(false)
  const [full, setFull] = useState(false)
  const [undo, setUndo] = useState<Dashboard[]>([])
  const [shared, setShared] = useState<Dashboard | null>(null)
  const [message, setMessage] = useState('')
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const read = () => {
      const m = location.hash.match(/^#d=(.+)$/)
      if (m) setShared(decodeShare(m[1]))
    }
    read()
    addEventListener('hashchange', read)
    const fs = () => {
      const on = !!document.fullscreenElement
      setFull(on)
      if (!on) setMirror(false)
    }
    document.addEventListener('fullscreenchange', fs)
    return () => {
      removeEventListener('hashchange', read)
      document.removeEventListener('fullscreenchange', fs)
    }
  }, [])

  const update = useCallback((next: Dashboard) => {
    setUndo((u) => [...u.slice(-29), board])
    saveDashboard(next)
  }, [board, saveDashboard])
  const onWidgets = useCallback((widgets: Widget[]) => update({ ...board, widgets }), [board, update])

  const goFull = async (mirrored: boolean) => {
    setMenu(false)
    setEdit(false)
    setMirror(mirrored)
    try {
      await stage.current!.requestFullscreen()
    } catch {
      // iPhones have no element fullscreen, so the stage covers the page instead.
      setFull(true)
    }
  }
  const leaveFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    setFull(false)
    setMirror(false)
  }
  const share = async () => {
    const url = `${location.origin}/dashboard#d=${encodeShare({ ...board, name: boardName(board, lang) })}`
    try {
      await navigator.clipboard.writeText(url)
      setMessage(L('Linkul bordului a fost copiat.', 'Dashboard link copied.'))
    } catch {
      setMessage(url)
    }
    setMenu(false)
  }

  return (
    <div className="page-board">
      <h1 className="sr">{L('Bord', 'Dashboard')}</h1>
      <header className="board-bar">
        <select className="board-select" value={board.id} aria-label={L('Bord activ', 'Active dashboard')} onChange={(e) => { set({ active: e.target.value }); setSelected(null); setUndo([]) }}>
          {dashboards.map((d) => <option key={d.id} value={d.id}>{boardName(d, lang)}</option>)}
        </select>
        <button aria-label={L('Șabloane', 'Templates')} onClick={() => setGallery(true)}><SquaresFour size={18} /><span>{L('Șabloane', 'Templates')}</span></button>
        <button aria-label={edit ? L('Gata', 'Done') : L('Editează', 'Edit')} aria-pressed={edit} onClick={() => { setEdit(!edit); setSelected(null) }}><PencilSimple size={18} /><span>{edit ? L('Gata', 'Done') : L('Editează', 'Edit')}</span></button>
        {edit && <button aria-label={L('Anulează', 'Undo')} disabled={!undo.length} onClick={() => { saveDashboard(undo.at(-1)!); setUndo(undo.slice(0, -1)) }}><ArrowCounterClockwise size={18} /><span>{L('Anulează', 'Undo')}</span></button>}
        <span className="grow" />
        {status === 'ready' && (recording ? (
          <button aria-label={L('Oprește înregistrarea', 'Stop recording')} className="is-rec" onClick={() => void stopRecording()}><Stop size={18} weight="fill" /><span>{L('Oprește înregistrarea', 'Stop recording')}</span></button>
        ) : (
          <button aria-label={L('Înregistrează', 'Record')} onClick={() => startRecording(boardName(board, lang))}><RecordIcon size={18} /><span>{L('Înregistrează', 'Record')}</span></button>
        ))}
        <button aria-label={L('Ecran complet', 'Full screen')} onClick={() => void goFull(false)}><CornersOut size={18} /><span>{L('Ecran complet', 'Full screen')}</span></button>
        <div className="menu-wrap">
          <button className="icon" aria-expanded={menu} aria-label={L('Mai multe', 'More')} onClick={() => setMenu(!menu)}><DotsThree size={22} weight="bold" /></button>
          {menu && (
            <div className="menu" onKeyDown={(e) => e.key === 'Escape' && setMenu(false)}>
              <button onClick={() => void goFull(true)}><FlipHorizontal size={18} />{L('Oglindă pentru parbriz', 'Mirror for windscreen')}</button>
              <button onClick={() => { live.resetTrip(); setMenu(false) }}>{L('Resetează parcursul', 'Reset trip')}</button>
              <button onClick={() => { const c = { ...structuredClone(board), id: crypto.randomUUID().slice(0, 8), name: `${boardName(board, lang)} 2` }; saveDashboard(c); set({ active: c.id }); setMenu(false) }}>{L('Duplică bordul', 'Duplicate dashboard')}</button>
              <button onClick={() => void share()}>{L('Copiază linkul', 'Copy link')}</button>
              <button onClick={() => { download(`${boardName(board, lang)}.bord.json`, JSON.stringify(board, null, 2), 'application/json'); setMenu(false) }}>{L('Descarcă fișierul', 'Download file')}</button>
              <button disabled={dashboards.length < 2} onClick={() => { removeDashboard(board.id); setMenu(false) }}>{L('Șterge bordul', 'Delete dashboard')}</button>
            </div>
          )}
        </div>
      </header>
      {message && <Notice tone="ok" action={<button onClick={() => setMessage('')}>{L('Închide', 'Close')}</button>}>{message}</Notice>}
      <div className={`board-split ${edit ? 'is-edit' : ''}`}>
        <div ref={stage} className={`stage ${full ? 'is-full' : ''} ${mirror ? 'is-mirror' : ''}`} onDoubleClick={() => full && leaveFull()}>
          <Board board={board} edit={edit} selected={selected} onSelect={setSelected} onChange={onWidgets} fill={full} />
          {full && <button className="leave" onClick={leaveFull}>{L('Ieși', 'Exit')}</button>}
        </div>
        {edit && <Inspector board={board} selected={selected} setSelected={setSelected} update={update} />}
      </div>
      <Gallery open={gallery} onClose={() => setGallery(false)} />
      <Dialog open={!!shared} onClose={() => { setShared(null); history.replaceState(null, '', '/dashboard') }} title={L('Bord primit prin link', 'Dashboard from a link')}>
        {shared && (
          <>
            <Thumb skin={shared.skin} custom={shared.custom} widgets={shared.widgets} />
            <p><b>{shared.name}</b>, {shared.widgets.length} {L('indicatoare', 'gauges')}</p>
            <div className="actions"><button className="primary" onClick={() => { saveDashboard(shared); set({ active: shared.id }); setShared(null); history.replaceState(null, '', '/dashboard') }}>{L('Adaugă la bordurile mele', 'Add to my dashboards')}</button></div>
          </>
        )}
      </Dialog>
    </div>
  )
}

const TAGS: Record<Template['tag'], { ro: string; en: string }> = {
  drive: { ro: 'La drum', en: 'Driving' }, sport: { ro: 'Sport', en: 'Sport' }, economy: { ro: 'Economie', en: 'Economy' },
  workshop: { ro: 'Diagnoză', en: 'Diagnosis' }, electric: { ro: 'Electric și hibrid', en: 'Electric and hybrid' },
}

function Gallery({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const { saveDashboard, set } = useStore()
  const [error, setError] = useState('')
  const add = (d: Dashboard) => {
    saveDashboard(d)
    set({ active: d.id })
    onClose()
  }
  const importFile = async (f?: File) => {
    if (!f) return
    const d = decodeShare(await f.text())
    if (d) add(d)
    else setError(L('Fișierul nu conține un bord valid.', 'This file does not hold a valid dashboard.'))
  }
  return (
    <Dialog open={open} onClose={onClose} title={L('Alege un șablon', 'Choose a template')} wide>
      <div className="gallery-top">
        <p>{L('Fiecare șablon devine un bord nou, pe care îl poți schimba oricum.', 'Each template becomes a new dashboard that you can change in any way.')}</p>
        <button onClick={() => add({ id: crypto.randomUUID().slice(0, 8), name: L('Bord nou', 'New dashboard'), skin: 'petrol', custom: {}, widgets: [] })}><Plus size={18} />{L('Bord gol', 'Empty dashboard')}</button>
        <label className="button">{L('Importă fișier', 'Import file')}<input className="sr" type="file" accept=".json,application/json" onChange={(e) => void importFile(e.target.files?.[0])} /></label>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {(Object.keys(TAGS) as Template['tag'][]).map((tag) => (
        <section key={tag} className="gallery">
          <h3>{TAGS[tag][lang]}</h3>
          <div>
            {TEMPLATES.filter((t) => t.tag === tag).map((t) => (
              <button key={t.id} className="template" onClick={() => add(fromTemplate(t, lang))} data-testid={`tpl-${t.id}`}>
                <Thumb skin={t.skin} widgets={t.widgets.map(([kind, , x, y, w, h]) => ({ kind, x, y, w, h }))} />
                <b>{t.name[lang]}</b><span>{t.about[lang]}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </Dialog>
  )
}

function Inspector({ board, selected, setSelected, update }: { board: Dashboard; selected: string | null; setSelected: (id: string | null) => void; update: (d: Dashboard) => void }) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const [adding, setAdding] = useState<Kind | null>(null)
  const w = board.widgets.find((x) => x.id === selected)
  const add = (kind: Kind, signals: string[]) => {
    const info = kindInfo(kind)
    const [W, H] = info.size
    const nw: Widget = { id: crypto.randomUUID().slice(0, 8), kind, signals, ...freeSpot(board.widgets, W, H), w: W, h: H, opts: kind === 'sprint' ? { from: 0, to: 100 } : {} }
    update({ ...board, widgets: settle([...board.widgets, nw]) })
    setSelected(nw.id)
    setAdding(null)
  }
  const start = (kind: Kind) => {
    if (kind === 'clock') return add(kind, [])
    if (kind === 'sprint') return add(kind, ['speed'])
    if (kind === 'gforce') return add(kind, ['accelG'])
    if (kind === 'tires') return add(kind, ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'].map((p) => `m:${p}TirePressure`))
    setAdding(kind)
  }
  return (
    <aside className="inspector" aria-label={L('Panou de editare', 'Edit panel')}>
      {w ? (
        <WidgetForm key={w.id} w={w} skin={board} onChange={(n) => update({ ...board, widgets: board.widgets.map((x) => (x.id === n.id ? n : x)) })}
          onRemove={() => { update({ ...board, widgets: settle(board.widgets.filter((x) => x.id !== w.id)) }); setSelected(null) }} onClose={() => setSelected(null)} />
      ) : (
        <>
          <Field label={L('Numele bordului', 'Dashboard name')}>{(id) => <input id={id} value={boardName(board, lang)} maxLength={40} onChange={(e) => update({ ...board, name: e.target.value })} />}</Field>
          <h3>{L('Adaugă indicator', 'Add a gauge')}</h3>
          <div className="kinds">{KINDS.map((k) => <button key={k.kind} onClick={() => start(k.kind)}>{k.name[lang]}</button>)}</div>
          <h3>{L('Aspect', 'Look')}</h3>
          <div className="skins">
            {SKINS.map((s) => (
              <button key={s.id} aria-pressed={board.skin === s.id} onClick={() => update({ ...board, skin: s.id, custom: {} })}>
                <svg viewBox="0 0 48 48" aria-hidden><rect width="48" height="48" fill={s.bg} /><circle cx="24" cy="24" r="18" fill={s.face} stroke={s.rim} strokeWidth="1.5" /><path d="M24 24L12 13" stroke={s.needle} strokeWidth="3" /></svg>
                {s.name[lang]}
              </button>
            ))}
          </div>
          <div className="colors">
            {([['bg', L('Fundal', 'Background')], ['face', L('Cadran', 'Face')], ['ink', L('Cifre', 'Digits')], ['needle', L('Ac', 'Needle')]] as const).map(([k, label]) => (
              <label key={k}><input type="color" value={board.custom[k] ?? resolveSkin(board.skin)[k]} onChange={(e) => update({ ...board, custom: { ...board.custom, [k]: e.target.value } })} />{label}</label>
            ))}
          </div>
          {Object.keys(board.custom).length > 0 && <button onClick={() => update({ ...board, custom: {} })}>{L('Revino la culorile aspectului', 'Restore the original colours')}</button>}
          <p className="note">{L('Trage un indicator ca să îl muți, trage colțul ca să îl mărești. Cu tastatura: săgeți, respectiv Shift și săgeți.', 'Drag a gauge to move it, drag its corner to resize it. By keyboard: arrows, or Shift with arrows.')}</p>
        </>
      )}
      <Dialog open={!!adding} onClose={() => setAdding(null)} title={L('Ce să arate?', 'What should it show?')}>
        {adding && <PickMany kind={adding} onDone={(s) => add(adding, s)} />}
      </Dialog>
    </aside>
  )
}

function PickMany({ kind, onDone, initial = [] }: { kind: Kind; onDone: (s: string[]) => void; initial?: string[] }) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const [min, max] = kindInfo(kind).signals
  const [list, setList] = useState<string[]>(initial)
  if (max === 1) return <SensorPicker onPick={(id) => onDone([id])} chosen={initial} />
  return (
    <>
      <p className="note">{list.length ? list.map((id) => getSignal(id)?.name[lang] ?? id).join(', ') : min === max ? L(`Alege ${max} senzori.`, `Pick ${max} sensors.`) : L(`Alege până la ${max} senzori.`, `Pick up to ${max} sensors.`)}</p>
      <SensorPicker chosen={list} onPick={(id) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-max))} />
      <div className="actions"><button className="primary" disabled={list.length < min} onClick={() => onDone(list)}>{L('Folosește', 'Use these')} ({list.length})</button></div>
    </>
  )
}

function NumberInput({ value, placeholder, onChange, id }: { value?: number; placeholder?: number; onChange: (v: number | undefined) => void; id: string }) {
  const [text, setText] = useState(value?.toString() ?? '')
  return <input id={id} inputMode="decimal" value={text} placeholder={placeholder?.toString()} onChange={(e) => {
    setText(e.target.value)
    const n = Number(e.target.value.replace(',', '.'))
    onChange(e.target.value.trim() === '' || !Number.isFinite(n) ? undefined : n)
  }} />
}

function WidgetForm({ w, skin, onChange, onRemove, onClose }: { w: Widget; skin: Dashboard; onChange: (w: Widget) => void; onRemove: () => void; onClose: () => void }) {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const [picking, setPicking] = useState(false)
  const s = getSignal(w.signals[0])
  const info = kindInfo(w.kind)
  const opt = (p: Partial<WidgetOpts>) => onChange({ ...w, opts: Object.fromEntries(Object.entries({ ...w.opts, ...p }).filter(([, v]) => v !== undefined && v !== '')) })
  const swaps = KINDS.filter((k) => k.signals[0] === 1 && k.signals[1] === 1 && !['sprint', 'gforce'].includes(k.kind))
  const min = w.opts.min ?? s?.min ?? 0
  const max = w.opts.max ?? s?.max ?? 100
  return (
    <>
      <div className="insp-head"><h3>{info.name[lang]}</h3><button onClick={onClose}>{L('Înapoi', 'Back')}</button></div>
      {info.signals[1] > 0 && !['sprint', 'gforce', 'tires'].includes(w.kind) && (
        <button className="sensor" onClick={() => setPicking(true)}><small>{L('Senzor', 'Sensor')}</small>{w.signals.map((id) => getSignal(id)?.name[lang] ?? id).join(', ')}</button>
      )}
      {swaps.some((k) => k.kind === w.kind) && (
        <Field label={L('Tip', 'Type')}>{(id) => <select id={id} value={w.kind} onChange={(e) => { const k = kindInfo(e.target.value as Kind); onChange({ ...w, kind: k.kind, w: Math.max(w.w, k.min[0]), h: Math.max(w.h, k.min[1]) }) }}>{swaps.map((k) => <option key={k.kind} value={k.kind}>{k.name[lang]}</option>)}</select>}</Field>
      )}
      {w.kind === 'sprint' ? (
        <div className="pair">
          <Field label={L('De la, km/h', 'From, km/h')}>{(id) => <NumberInput id={id} value={w.opts.from} placeholder={0} onChange={(v) => opt({ from: Math.max(0, v ?? 0) })} />}</Field>
          <Field label={L('Până la, km/h', 'To, km/h')} error={(w.opts.to ?? 100) <= (w.opts.from ?? 0) ? L('Trebuie să fie mai mare', 'Must be higher') : null}>{(id) => <NumberInput id={id} value={w.opts.to} placeholder={100} onChange={(v) => opt({ to: v ?? 100 })} />}</Field>
        </div>
      ) : info.signals[1] === 1 && w.kind !== 'gforce' && (
        <>
          <Field label={L('Etichetă', 'Label')}>{(id) => <input id={id} maxLength={30} value={w.opts.label ?? ''} placeholder={s?.name[lang]} onChange={(e) => opt({ label: e.target.value })} />}</Field>
          <div className="pair">
            <Field label={L('Minim', 'Low end')} error={max <= min ? L('Minimul trebuie să fie sub maxim', 'Low end must be under high end') : null}>{(id) => <NumberInput id={id} value={w.opts.min} placeholder={s?.min} onChange={(v) => opt({ min: v })} />}</Field>
            <Field label={L('Maxim', 'High end')}>{(id) => <NumberInput id={id} value={w.opts.max} placeholder={s?.max} onChange={(v) => opt({ max: v })} />}</Field>
            <Field label={L('Avertizare', 'Warning')}>{(id) => <NumberInput id={id} value={w.opts.warn} placeholder={s?.warn} onChange={(v) => opt({ warn: v })} />}</Field>
            <Field label={L('Pericol', 'Danger')}>{(id) => <NumberInput id={id} value={w.opts.crit} placeholder={s?.crit} onChange={(v) => opt({ crit: v })} />}</Field>
          </div>
          <Toggle label={L('Alarmă când scade', 'Alarm when it drops')} checked={w.opts.low ?? s?.low ?? false} onChange={(low) => opt({ low })} />
          <div className="pair">
            <Field label={L('Zecimale', 'Decimals')}>{(id) => <select id={id} value={w.opts.digits ?? ''} onChange={(e) => opt({ digits: e.target.value === '' ? undefined : Number(e.target.value) })}><option value="">{L('Automat', 'Automatic')}</option>{[0, 1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select>}</Field>
            {w.kind === 'graph' && <Field label={L('Interval', 'Time span')}>{(id) => <select id={id} value={w.opts.seconds ?? 60} onChange={(e) => opt({ seconds: Number(e.target.value) })}>{[15, 30, 60, 120, 300].map((n) => <option key={n} value={n}>{n} s</option>)}</select>}</Field>}
            <Field label={L('Culoare', 'Colour')}>{(id) => <input id={id} type="color" value={w.opts.color ?? resolveSkin(skin.skin, skin.custom).needle} onChange={(e) => opt({ color: e.target.value })} />}</Field>
          </div>
          <p className="note">{L('Limitele sunt în unități metrice.', 'Limits are in metric units.')} {unitLabel(s?.unit ?? '', 'metric')}</p>
        </>
      )}
      <div className="actions"><button className="danger" onClick={onRemove}>{L('Scoate indicatorul', 'Remove gauge')}</button></div>
      <Dialog open={picking} onClose={() => setPicking(false)} title={L('Ce să arate?', 'What should it show?')}>
        {picking && <PickMany kind={w.kind} initial={w.signals} onDone={(signals) => { onChange({ ...w, signals, opts: { label: undefined, color: w.opts.color } }); setPicking(false) }} />}
      </Dialog>
    </>
  )
}
