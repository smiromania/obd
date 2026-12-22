import { CURRENCIES, type Currency } from '../core/units'
import { useEffect, useState } from 'react'
import { profileIndex } from '../app/connection'
import { download } from '../app/recorder'
import { initial, useL, useRuntime, useStore, type Lang, type Theme } from '../app/store'
import type { SafetyLevel } from '../core/guard'
import { validateCustom, type CustomSignal, type ProfileIndexRow } from '../core/profile'
import type { Vehicle } from '../core/signals'
import type { UnitSystem } from '../core/units'
import { sanitize } from '../gauges/share'
import type { Dashboard } from '../gauges/types'
import { Dialog, Field, Notice, Segmented, Toggle } from '../ui/ui'

export function SettingsPage() {
  const L = useL()
  const st = useStore()
  const { set, vehicle, car } = st
  const profileState = useRuntime((s) => s.profileState)
  const [index, setIndex] = useState<ProfileIndexRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [make, setMake] = useState('')
  const [expert, setExpert] = useState(false)
  const [message, setMessage] = useState<['ok' | 'error', string] | null>(null)
  const [wipe, setWipe] = useState(false)
  useEffect(() => void profileIndex().then(setIndex, () => setFailed(true)), [])
  const row = index?.find((r) => r[0] === car.slug)
  const currentMake = make || row?.[1] || ''
  const makes = index ? [...new Set(index.map((r) => r[1]))] : []
  const veh = (p: Partial<Vehicle>) => set({ vehicle: { ...vehicle, ...p } })
  const num = (v: string, lo: number, hi: number, old: number) => { const n = Number(v); return Number.isFinite(n) && v !== '' ? Math.min(hi, Math.max(lo, n)) : old }

  const restore = async (f?: File) => {
    if (!f) return
    try {
      const j = JSON.parse(await f.text())
      const boards = (Array.isArray(j.dashboards) ? j.dashboards : []).map(sanitize).filter((d: Dashboard | null): d is Dashboard => !!d)
      const custom = (Array.isArray(j.custom) ? j.custom : []).filter((c: CustomSignal) => { try { return c && typeof c.id === 'string' && validateCustom(c) === null } catch { return false } })
      if (!boards.length && !custom.length) throw new Error()
      set({ dashboards: [...st.dashboards, ...boards], custom: [...st.custom, ...custom.filter((c: CustomSignal) => !st.custom.some((x) => x.id === c.id))] })
      setMessage(['ok', L(`${boards.length} borduri și ${custom.length} senzori adăugați.`, `${boards.length} dashboards and ${custom.length} sensors added.`)])
    } catch {
      setMessage(['error', L('Fișierul nu e o copie Bord validă.', 'This file is not a valid Bord backup.')])
    }
  }

  return (
    <div className="page settings">
      <h1>{L('Setări', 'Settings')}</h1>
      <section>
        <h2>{L('Mașina ta', 'Your car')}</h2>
        <p>{L('Profilul adaugă senzori proprii mărcii, pe lângă cei standard. Fără profil, tot ce e standard OBD2 funcționează.', 'A profile adds brand-specific sensors to the standard ones. Without one, everything in standard OBD2 still works.')}</p>
        {failed && <Notice tone="error">{L('Lista de profiluri nu s-a încărcat. Verifică internetul și reîncarcă pagina.', 'The profile list did not load. Check the internet and reload.')}</Notice>}
        <div className="grid3">
          <Field label={L('Marcă', 'Brand')}>{(id) => <select id={id} disabled={!index} value={currentMake} onChange={(e) => { setMake(e.target.value); set({ car: { ...car, slug: index!.find((r) => r[1] === e.target.value && !r[2])?.[0] ?? null } }) }}><option value="">{L('Fără profil', 'No profile')}</option>{makes.map((m) => <option key={m}>{m}</option>)}</select>}</Field>
          <Field label={L('Model', 'Model')}>{(id) => <select id={id} disabled={!currentMake} value={car.slug ?? ''} onChange={(e) => set({ car: { ...car, slug: e.target.value || null } })}><option value="">{L('Alege modelul', 'Choose the model')}</option>{index?.filter((r) => r[1] === currentMake).map((r) => <option key={r[0]} value={r[0]}>{r[2] || L('Orice model', 'Any model')} ({r[4]})</option>)}</select>}</Field>
          <Field label={L('An model', 'Model year')}>{(id) => <input id={id} type="number" min={1996} max={2030} value={car.year ?? ''} onChange={(e) => set({ car: { ...car, year: e.target.value ? Number(e.target.value) : null } })} />}</Field>
        </div>
        {profileState === 'ready' && row && <p className="note">{L(`Profil activ, ${row[4]} senzori definiți. Mașina ta poate răspunde doar la o parte.`, `Profile active, ${row[4]} sensors defined. Your car may answer only some of them.`)}</p>}
        {profileState === 'error' && <Notice tone="error">{L('Profilul nu s-a putut încărca.', 'The profile could not be loaded.')}</Notice>}
        <div className="grid3">
          <Field label={L('Combustibil', 'Fuel')}>{(id) => <select id={id} value={vehicle.fuel} onChange={(e) => veh({ fuel: e.target.value as Vehicle['fuel'] })}><option value="petrol">{L('Benzină', 'Petrol')}</option><option value="diesel">{L('Motorină', 'Diesel')}</option><option value="lpg">{L('GPL', 'LPG')}</option><option value="hybrid">{L('Hibrid', 'Hybrid')}</option><option value="ev">{L('Electric', 'Electric')}</option></select>}</Field>
          <Field label={L('Cilindree, cm³', 'Engine size, cc')} hint={L('Pentru consumul estimat', 'For estimated consumption')}>{(id, d) => <input id={id} aria-describedby={d} type="number" key={vehicle.displacement} defaultValue={vehicle.displacement} onBlur={(e) => veh({ displacement: num(e.target.value, 300, 9000, vehicle.displacement) })} />}</Field>
          <Field label={L('Turație maximă', 'Redline')} hint={L('Zona roșie și banda de turație', 'Red zone and shift strip')}>{(id, d) => <input id={id} aria-describedby={d} type="number" step={100} key={vehicle.redline} defaultValue={vehicle.redline} onBlur={(e) => veh({ redline: num(e.target.value, 2000, 15000, vehicle.redline) })} />}</Field>
          <Field label={L('Preț combustibil, ', 'Fuel price, ') + CURRENCIES[vehicle.currency].label + '/L'}>{(id) => <input id={id} type="number" step="0.01" key={vehicle.fuelPrice} defaultValue={vehicle.fuelPrice} onBlur={(e) => veh({ fuelPrice: num(e.target.value, 0, 100, vehicle.fuelPrice) })} />}</Field>
          <Field label={L('Monedă', 'Currency')}>{(id) => <select id={id} value={vehicle.currency} onChange={(e) => { const currency = e.target.value as Currency; veh({ currency, ...(vehicle.fuelPrice === CURRENCIES[vehicle.currency].price ? { fuelPrice: CURRENCIES[currency].price } : {}) }) }}><option value="EUR">Euro</option><option value="RON">{L('Lei', 'Romanian lei')}</option></select>}</Field>
        </div>
      </section>

      <section>
        <h2>{L('Nivel de siguranță', 'Safety level')}</h2>
        <fieldset className="levels">
          <legend className="sr">{L('Nivel de siguranță', 'Safety level')}</legend>
          {([
            ['read', L('Doar citire', 'Read only'), L('Aplicația nu poate schimba nimic în mașină.', 'The app cannot change anything in the car.')],
            ['service', L('Service', 'Service'), L('Permite și ștergerea erorilor, cu motorul oprit și confirmare.', 'Also allows clearing codes, with the engine off and a confirmation.')],
            ['expert', L('Expert', 'Expert'), L('Permite scrierea de valori și teste de componente. Revine la Service când reîncarci pagina.', 'Allows writing values and component tests. Returns to Service when the page reloads.')],
          ] as [SafetyLevel, string, string][]).map(([v, t, d]) => (
            <label key={v}><input type="radio" name="level" checked={st.level === v} onChange={() => (v === 'expert' ? setExpert(true) : set({ level: v }))} /><span><b>{t}</b>{d}</span></label>
          ))}
        </fieldset>
        <p className="note">{L('Blocate la orice nivel: programarea modulelor, accesul securizat, schimbarea seriei de șasiu, oprirea comunicației și setările permanente ale adaptorului.', 'Blocked at every level: module programming, security access, VIN changes, disabling communication and permanent adapter settings.')}</p>
      </section>

      <section>
        <h2>{L('Afișare', 'Display')}</h2>
        <div className="rows">
          <Segmented<Lang> label={L('Limbă', 'Language')} value={st.lang} onChange={(lang) => set({ lang })} options={[['en', 'English'], ['ro', 'Română']]} />
          <Segmented<Theme> label={L('Temă', 'Theme')} value={st.theme} onChange={(theme) => set({ theme })} options={[['auto', L('Ca sistemul', 'System')], ['light', L('Zi', 'Day')], ['dark', L('Noapte', 'Night')]]} />
          <Segmented<UnitSystem> label={L('Unități', 'Units')} value={st.units} onChange={(units) => set({ units })} options={[['metric', L('Metrice', 'Metric')], ['imperial', L('Imperiale', 'Imperial')]]} />
        </div>
        <Toggle label={L('Sunet la pericol', 'Sound on danger')} hint={L('Când o valoare de pe bord trece în zona roșie', 'When a dashboard value enters its red zone')} checked={st.sound} onChange={(sound) => set({ sound })} />
      </section>

      <section>
        <h2>{L('Datele tale', 'Your data')}</h2>
        <p>{L('Totul e salvat doar în acest browser. Fă o copie înainte să schimbi telefonul sau calculatorul.', 'Everything is stored only in this browser. Make a backup before you change phone or computer.')}</p>
        {message && <Notice tone={message[0]}>{message[1]}</Notice>}
        <div className="actions">
          <button onClick={() => download('bord-copie.json', JSON.stringify({ dashboards: st.dashboards, custom: st.custom }, null, 2), 'application/json')}>{L('Descarcă borduri și senzori', 'Download dashboards and sensors')}</button>
          <label className="button">{L('Adaugă din copie', 'Add from a backup')}<input className="sr" type="file" accept=".json,application/json" onChange={(e) => void restore(e.target.files?.[0])} /></label>
          <button className="danger" onClick={() => setWipe(true)}>{L('Șterge tot', 'Erase everything')}</button>
        </div>
      </section>

      <section>
        <h2>{L('Surse', 'Sources')}</h2>
        <p>{L('Senzorii pe modele vin de la contribuitorii ', 'Model-specific sensors come from the contributors of ')}<a href="https://github.com/OBDb">OBDb</a>{L(', sub licența ', ', licensed under ')}<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>{L(', într-un format compactat. Descrierile erorilor vin din ', ', in a compacted format. Code descriptions come from ')}<a href="https://github.com/foerbsnavi/OBDex">OBDex</a>{L(', domeniu public.', ', public domain.')}</p>
      </section>

      <Dialog open={expert} onClose={() => setExpert(false)} title={L('Nivelul Expert', 'Expert level')}>
        <ul className="rules">
          <li>{L('O valoare greșită poate opri frâne asistate, airbaguri sau pornirea motorului.', 'A wrong value can disable assisted braking, airbags or engine start.')}</li>
          <li>{L('Fiecare scriere cere mașina oprită, bateria peste 12 V și confirmare prin apăsare lungă.', 'Each write needs a parked car, a battery above 12 V and a long-press confirmation.')}</li>
          <li>{L('Valoarea veche se salvează, dar modulul poate refuza să o primească înapoi.', 'The old value is saved, but a module may refuse to take it back.')}</li>
        </ul>
        <div className="actions"><button className="danger" onClick={() => { set({ level: 'expert' }); setExpert(false) }}>{L('Pornește nivelul Expert', 'Turn on Expert level')}</button></div>
      </Dialog>
      <Dialog open={wipe} onClose={() => setWipe(false)} title={L('Ștergi tot?', 'Erase everything?')}>
        <p>{L('Dispar bordurile, rapoartele, senzorii proprii, jurnalul și înregistrările din acest browser. Nu există cale înapoi.', 'Dashboards, reports, own sensors, the change log and recordings in this browser will be gone. There is no way back.')}</p>
        <div className="actions"><button className="danger" onClick={() => { set(initial()); indexedDB.deleteDatabase('bord-recordings'); setWipe(false) }}>{L('Șterge definitiv', 'Erase for good')}</button></div>
      </Dialog>
    </div>
  )
}
