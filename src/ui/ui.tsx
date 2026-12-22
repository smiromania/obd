import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { X } from '@phosphor-icons/react'
import { useL } from '../app/store'

export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const L = useL()
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-labelledby={id} onClose={onClose} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      {open && (
        <div className="dialog-body">
          <header><h2 id={id}>{title}</h2><button className="icon" onClick={onClose} aria-label={L('Închide', 'Close')}><X size={20} /></button></header>
          {children}
        </div>
      )}
    </dialog>
  )
}

/** Fires only after being held, so a stray tap cannot trigger something with consequences. */
export function HoldButton({ onDone, disabled, children, ms = 1500 }: { onDone: () => void; disabled?: boolean; children: ReactNode; ms?: number }) {
  const [on, setOn] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const L = useL()
  const start = () => {
    if (disabled || on) return
    setOn(true)
    timer.current = setTimeout(() => {
      setOn(false)
      onDone()
    }, ms)
  }
  const stop = () => {
    clearTimeout(timer.current)
    setOn(false)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button className={`danger hold ${on ? 'is-on' : ''}`} disabled={disabled} style={{ '--hold': `${ms}ms` } as React.CSSProperties}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && (e.preventDefault(), start())} onKeyUp={stop} onBlur={stop}>
      <span>{on ? L('Ține apăsat…', 'Keep holding…') : children}</span>
    </button>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId()
  const note = error || hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, note ? id + 'n' : undefined)}
      {note && <p id={id + 'n'} className={error ? 'note is-error' : 'note'}>{note}</p>}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  const name = useId()
  return (
    <fieldset className="segmented">
      <legend className="sr">{label}</legend>
      {options.map(([v, text]) => (
        <label key={v}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /><span>{text}</span></label>
      ))}
    </fieldset>
  )
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  )
}

export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; action?: ReactNode }) {
  return <div className={`notice t-${tone}`} role={tone === 'error' ? 'alert' : 'status'}><div>{children}</div>{action}</div>
}
