import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bluetooth, BluetoothConnected, Usb, WifiHigh } from '@phosphor-icons/react'
import { connect, connectDemo, disconnect, reportPickError } from '../app/connection'
import { useL, useRuntime, useStore } from '../app/store'
import { PROTOCOLS } from '../core/session'
import { SIM_CARS, SimTransport } from '../core/sim'
import { BleTransport, BridgeTransport, SerialTransport, support } from '../core/transport'
import { DialView } from '../gauges/Gauges'
import { resolveSkin, skinVars } from '../gauges/skins'
import type { Reading } from '../gauges/useValue'
import { Dialog, Field, Notice } from '../ui/ui'

const BAUDS = [38400, 115200, 9600, 57600, 230400, 500000]

export function ConnectPage() {
  const L = useL()
  const lang = useStore((s) => s.lang)
  const accepted = useStore((s) => s.accepted)
  const set = useStore((s) => s.set)
  const rt = useRuntime()
  const nav = useNavigate()
  const [baud, setBaud] = useState(38400)
  const [url, setUrl] = useState('ws://localhost:3535')
  const [wifi, setWifi] = useState(false)
  const [ask, setAsk] = useState<(() => void) | null>(null)

  // The first real connection asks once for the ground rules; demos need none.
  const guarded = (run: () => void) => (accepted ? run() : setAsk(() => run))
  const pick = async (make: () => Promise<SerialTransport | BleTransport>) => {
    try {
      const first = await make()
      let used = false
      // A closed transport cannot be reopened, so reconnecting builds a new one on the same device.
      const again = first.clone
      await connect(() => (used ? again() : ((used = true), first)))
      if (useRuntime.getState().status === 'ready') nav('/dashboard')
    } catch (e) {
      reportPickError(e)
    }
  }
  const demo = async (id: string) => {
    const car = SIM_CARS.find((c) => c.id === id)!
    await connectDemo(() => new SimTransport(car))
    if (useRuntime.getState().status === 'ready') nav('/dashboard')
  }

  const busy = rt.status === 'connecting' || rt.status === 'lost'
  if (rt.status === 'ready') return <Connected />

  return (
    <div className="connect">
      <Cluster />
      <section className="connect-main">
        <h1>{L('Conectează mașina', 'Connect your car')}</h1>
        <p className="lead">{L('Adaptorul stă în mufa OBD, contactul e pus. Datele rămân în acest browser.', 'Adapter in the OBD port, ignition on. Your data stays in this browser.')}</p>
        {rt.error && <ErrorHelp />}
        {busy ? <Progress /> : (
          <>
            <ul className="ways">
              <li>
                <button className="way" disabled={!support.ble()} onClick={() => guarded(() => void pick(() => BleTransport.pick()))}><BluetoothConnected size={26} /><span><b>Bluetooth LE</b><small>{L('Adaptoare BLE 4.0 sau mai noi', 'BLE 4.0 or newer adapters')}</small></span></button>
              </li>
              <li>
                <button className="way" disabled={!support.serial()} onClick={() => guarded(() => void pick(() => SerialTransport.pick(true, 38400)))}><Bluetooth size={26} /><span><b>{L('Bluetooth clasic', 'Bluetooth Classic')}</b><small>{L('Împerechează întâi adaptorul în sistem, PIN 1234 sau 0000', 'Pair the adapter in your system first, PIN 1234 or 0000')}</small></span></button>
              </li>
              <li>
                <button className="way" disabled={!support.serial()} onClick={() => guarded(() => void pick(() => SerialTransport.pick(false, baud)))}><Usb size={26} /><span><b>{L('Cablu USB sau port serial', 'USB cable or serial port')}</b><small>{L('Viteza se alege alături', 'Pick the speed alongside')}</small></span></button>
                <select aria-label={L('Viteză port', 'Port speed')} value={baud} onChange={(e) => setBaud(Number(e.target.value))}>{BAUDS.map((b) => <option key={b} value={b}>{b}</option>)}</select>
              </li>
              <li><button className="way" onClick={() => setWifi(true)}><WifiHigh size={26} /><span><b>Wi-Fi</b><small>{L('Printr-un mic program local', 'Through a small local program')}</small></span></button></li>
            </ul>
            {!support.serial() && !support.ble() && (
              <Notice tone="warn">{L('Browserul acesta nu poate vorbi cu adaptoare. Folosește Chrome sau Edge pe calculator ori pe Android. Pe iPhone merge Bluefy, cu adaptor Bluetooth LE. Demonstrația funcționează oriunde.', 'This browser cannot talk to adapters. Use Chrome or Edge on a computer or Android. On iPhone, Bluefy works with a Bluetooth LE adapter. The demo runs anywhere.')}</Notice>
            )}
            <h2>{L('Fără adaptor? Încearcă o mașină simulată', 'No adapter? Try a simulated car')}</h2>
            <ul className="demos">
              {SIM_CARS.map((c) => <li key={c.id}><button onClick={() => void demo(c.id)} data-testid={`demo-${c.id}`}><b>{c.name}</b><small>{c.detail[lang]}</small></button></li>)}
            </ul>
            <nav className="guides" aria-label={L('Ghiduri', 'Guides')}>
              {(lang === 'ro'
                ? [['/ro/ghid/adaptoare-obd2', 'Ce adaptor să cumperi'], ['/ro/ghid/masini-compatibile', 'Mașini compatibile'], ['/ro/coduri', 'Coduri de eroare'], ['/ro/ghid/siguranta', 'Cum te protejează aplicația'], ['/ro/ghid/mcp', 'Folosește cu un asistent AI']]
                : [['/guide/obd2-adapters', 'Which adapter to buy'], ['/guide/compatible-cars', 'Compatible cars'], ['/codes', 'Trouble codes'], ['/guide/safety', 'How the app protects your car'], ['/guide/mcp', 'Use with an AI assistant']]
              ).map(([href, t]) => <a key={href} href={href}>{t}</a>)}
            </nav>
          </>
        )}
      </section>
      <Dialog open={wifi} onClose={() => setWifi(false)} title={L('Adaptor Wi-Fi', 'Wi-Fi adapter')}>
        <p>{L('Paginile web nu pot deschide conexiuni directe către adaptoare Wi-Fi. Un program de o pagină, pornit pe calculatorul tău, face legătura.', 'Web pages cannot open direct connections to Wi-Fi adapters. A one-page program on your computer makes the link.')}</p>
        <ol className="steps">
          <li>{L('Conectează calculatorul la rețeaua adaptorului.', 'Join the adapter’s network on your computer.')}</li>
          <li><a href="/bridge.mjs" download>{L('Descarcă bridge.mjs', 'Download bridge.mjs')}</a> {L('și pornește-l cu Node.js:', 'and start it with Node.js:')} <code>node bridge.mjs 192.168.0.10 35000</code></li>
          <li>{L('Apasă Conectează.', 'Press Connect.')}</li>
        </ol>
        <Field label={L('Adresa programului', 'Program address')} error={/^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url) ? null : L('Trebuie să fie pe acest calculator, de exemplu ws://localhost:3535', 'It must be on this computer, for example ws://localhost:3535')}>
          {(id, d) => <input id={id} aria-describedby={d} value={url} onChange={(e) => setUrl(e.target.value)} />}
        </Field>
        <div className="actions"><button className="primary" disabled={!/^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url)} onClick={() => { setWifi(false); guarded(() => void connect(() => new BridgeTransport(url)).then(() => useRuntime.getState().status === 'ready' && nav('/dashboard'))) }}>{L('Conectează', 'Connect')}</button></div>
      </Dialog>
      <Dialog open={!!ask} onClose={() => setAsk(null)} title={L('Înainte de prima conectare', 'Before the first connection')}>
        <ul className="rules">
          <li>{L('Nu te uita la ecran și nu atinge aplicația în timp ce conduci. Lasă un pasager să o facă.', 'Do not watch or touch the app while driving. Let a passenger do it.')}</li>
          <li>{L('Aplicația pornește în modul doar citire. Nimic nu se schimbă în mașină până nu alegi tu alt nivel.', 'The app starts in read-only mode. Nothing changes in the car until you choose another level.')}</li>
          <li>{L('Valorile vin de la mașină și pot fi greșite. Nu înlocuiesc un mecanic sau instrumentele din bord.', 'Values come from the car and may be wrong. They do not replace a mechanic or the car’s own instruments.')}</li>
          <li>{L('Scoate adaptorul când lași mașina parcată mult timp, ca să nu consume bateria.', 'Unplug the adapter when you park for long, so it does not drain the battery.')}</li>
        </ul>
        {/* The device list needs a fresh click, so the choice happens right in this button. */}
        <div className="actions"><button className="primary" onClick={() => { set({ accepted: true }); const run = ask; setAsk(null); run?.() }}>{L('Am înțeles, conectează', 'Understood, connect')}</button></div>
      </Dialog>
    </div>
  )
}

function Progress() {
  const L = useL()
  const { step, status, label } = useRuntime()
  const steps: [string, string][] = [
    ['port', L('Deschid legătura', 'Opening the link')], ['adapter', L('Pregătesc adaptorul', 'Preparing the adapter')],
    ['vehicle', L('Caut protocolul mașinii', 'Finding the car’s protocol')], ['sensors', L('Aflu ce senzori are', 'Learning which sensors it has')],
  ]
  const at = steps.findIndex(([k]) => k === step)
  return (
    <div className="progress" role="status">
      <p><b>{status === 'lost' ? L('Legătura s-a pierdut. Reîncerc.', 'Connection lost. Trying again.') : label}</b></p>
      <ol>{steps.map(([k, t], i) => <li key={k} data-state={i < at ? 'done' : i === at ? 'now' : 'next'}>{t}</li>)}</ol>
      {step === 'vehicle' && <p className="note">{L('La mașini mai vechi durează până la un minut.', 'On older cars this takes up to a minute.')}</p>}
      <button onClick={() => void disconnect()}>{L('Renunță', 'Cancel')}</button>
    </div>
  )
}

function ErrorHelp() {
  const L = useL()
  const error = useRuntime((s) => s.error)!
  const text: Record<string, [string, string]> = {
    'no-adapter': [L('Adaptorul nu răspunde.', 'The adapter does not answer.'), L('Verifică viteza portului și scoate-l zece secunde din mufă. Închide alte aplicații care îl folosesc.', 'Check the port speed and unplug it for ten seconds. Close other apps that use it.')],
    'no-vehicle': [L('Adaptorul merge, dar mașina nu răspunde.', 'The adapter works, but the car does not answer.'), L('Pune contactul. Împinge adaptorul până la capăt. Unele clone nu știu protocolul mașinii tale.', 'Turn the ignition on. Push the adapter fully in. Some clones lack your car’s protocol.')],
    NO_SERIAL_SERVICE: [L('Dispozitivul ales nu pare adaptor OBD.', 'The chosen device does not look like an OBD adapter.'), L('Alege din listă numele adaptorului, de obicei OBDII, V-LINK sau VEEPEAK.', 'Pick the adapter’s name, usually OBDII, V-LINK or VEEPEAK.')],
    BRIDGE_UNREACHABLE: [L('Programul local nu răspunde.', 'The local program does not answer.'), L('Pornește bridge.mjs și lasă fereastra lui deschisă.', 'Start bridge.mjs and keep its window open.')],
    'port-busy': [L('Portul e ocupat sau adaptorul e departe.', 'The port is busy or the adapter is out of reach.'), L('Închide alte aplicații OBD și încearcă din nou.', 'Close other OBD apps and try again.')],
    timeout: [L('Răspunsul a întârziat prea mult.', 'The answer took too long.'), L('Încearcă din nou cu contactul pus.', 'Try again with the ignition on.')],
    closed: [L('Legătura s-a închis în timpul conectării.', 'The link closed while connecting.'), L('Apropie-te de mașină și încearcă din nou.', 'Move closer to the car and try again.')],
  }
  const [title, help] = text[error.code] ?? [L('Conectarea nu a reușit.', 'The connection failed.'), error.detail ?? '']
  return <Notice tone="error"><b>{title}</b> {help}</Notice>
}

function Connected() {
  const L = useL()
  const rt = useRuntime()
  const a = rt.adapter!
  const yes = (v: boolean) => (v ? L('da', 'yes') : L('nu', 'no'))
  return (
    <div className="page">
      <h1>{L('Mașina e conectată', 'The car is connected')}</h1>
      <dl className="facts">
        <div><dt>{L('Legătură', 'Link')}</dt><dd>{rt.label}</dd></div>
        <div><dt>{L('Protocol', 'Protocol')}</dt><dd>{PROTOCOLS[rt.protocol]}</dd></div>
        <div><dt>VIN</dt><dd>{rt.vin || L('mașina nu îl raportează', 'not reported by the car')}</dd></div>
        <div><dt>{L('Citiri pe secundă', 'Readings per second')}</dt><dd>{rt.rate.toFixed(0)}</dd></div>
      </dl>
      <h2>{L('Ce știe adaptorul', 'What the adapter can do')}</h2>
      <dl className="facts">
        <div><dt>{L('Model declarat', 'Declared model')}</dt><dd>{a.id}</dd></div>
        <div><dt>{L('Măsoară tensiunea', 'Measures voltage')}</dt><dd>{yes(a.voltage)}</dd></div>
        <div><dt>{L('Mesaje lungi de la orice modul', 'Long messages from any module')}</dt><dd>{yes(a.flowControl)}</dd></div>
        <div><dt>{L('Adrese extinse (BMW, MINI)', 'Extended addresses (BMW, MINI)')}</dt><dd>{yes(a.extended)}</dd></div>
        <div><dt>{L('Timp de răspuns', 'Response time')}</dt><dd>{a.latency} ms</dd></div>
      </dl>
      {a.copy && <Notice tone="warn">{L('Versiunea 1.5 nu a fost lansată niciodată de producătorul ELM, deci adaptorul e o copie. Erorile și senzorii standard merg de obicei; modulele și scrierile pot să nu meargă.', 'The ELM maker never released version 1.5, so this adapter is a copy. Codes and standard sensors usually work; modules and writes may not.')}</Notice>}
      <div className="actions">
        <Link className="button primary" to="/dashboard">{L('Deschide bordul', 'Open the dashboard')}</Link>
        <Link className="button" to="/diagnosis">{L('Verifică mașina', 'Check the car')}</Link>
        <button onClick={() => void disconnect()}>{L('Deconectează', 'Disconnect')}</button>
      </div>
    </div>
  )
}

/** Live preview instruments, fed by the same simulated drive as the demo. */
function Cluster() {
  const L = useL()
  const sim = useMemo(() => new SimTransport(SIM_CARS[1]), [])
  const [s, set] = useState(() => sim.state())
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => !document.hidden && set(sim.state()), 200)
    return () => clearInterval(t)
  }, [sim])
  const r = (label: string, unit: string, value: number, min: number, max: number, crit?: number, low = false): Reading => ({
    signal: undefined, label, unit, value, text: value.toFixed(0), min, max, frac: Math.max(0, Math.min(1, (value - min) / (max - min))),
    zone: 'ok', crit, low, missing: false, digits: 0,
  })
  const skin = resolveSkin('petrol')
  return (
    <div className="cluster" style={skinVars(skin)} aria-hidden>
      <div className="c-side"><DialView skin={skin} r={r(L('Antigel', 'Coolant'), '°C', s.coolant, 40, 130, 112)} /></div>
      <div className="c-main"><DialView skin={skin} r={r(L('Turație', 'Engine speed'), 'rpm', s.rpm, 0, 7000, 6000)} /></div>
      <div className="c-main"><DialView skin={skin} r={r(L('Viteză', 'Speed'), 'km/h', s.speed, 0, 240)} /></div>
      <div className="c-side"><DialView skin={skin} r={r(L('Combustibil', 'Fuel'), '%', 63, 0, 100, 12, true)} /></div>
    </div>
  )
}
