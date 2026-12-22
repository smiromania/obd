// Text of the static pages. Each entry has the same page in Romanian and English.
export const SITE = 'https://obd.ionelul.com'

const adaptersRo = `
<p class="lead">Un adaptor bun contează mai mult decât aplicația. Iată cum îl alegi și cum îl legi la Bord.</p>
<h2>Ce tip să iei</h2>
<div class="wrap"><table><thead><tr><th>Tip</th><th>Merge cu Bord pe</th><th>De știut</th></tr></thead><tbody>
<tr><th>Bluetooth LE (4.0+)</th><td>Android, Windows, macOS, Linux în Chrome sau Edge. iPhone prin browserul Bluefy.</td><td>Nu se împerechează din setările sistemului. Îl alegi direct din aplicație.</td></tr>
<tr><th>Bluetooth clasic (SPP)</th><td>Chrome sau Edge pe calculator și versiunile noi de Chrome pe Android</td><td>Se împerechează întâi din sistem, cu PIN 1234 sau 0000.</td></tr>
<tr><th>Cablu USB</th><td>Chrome sau Edge pe calculator</td><td>Cel mai stabil. Viteza obișnuită a portului este 38400 sau 115200.</td></tr>
<tr><th>Wi-Fi</th><td>Calculator, cu programul <a href="/bridge.mjs">bridge.mjs</a></td><td>Browserele nu pot deschide direct conexiuni către astfel de adaptoare.</td></tr>
</tbody></table></div>
<h2>ELM327 original, clonă sau STN</h2>
<p>Aproape toate adaptoarele ieftine sunt copii ale cipului ELM327. Citesc de obicei erorile și senzorii standard, dar unele nu acceptă mesajele lungi de care au nevoie modulele de confort, ABS sau airbag. Dacă adaptorul spune că are versiunea 1.5, e sigur o copie: producătorul ELM nu a lansat-o niciodată.</p>
<p>Pentru scanarea tuturor modulelor, alege un adaptor cu cip STN (de exemplu gama OBDLink) sau o copie verificată care acceptă comenzile AT FC SH și AT CRA. După conectare, Bord îți arată exact ce știe adaptorul tău.</p>
<h2>Când nu se conectează</h2>
<ul><li>Pune contactul. Multe mașini nu răspund cu el luat.</li><li>Închide alte aplicații OBD. Adaptorul vorbește cu una singură.</li><li>Scoate adaptorul zece secunde din mufă și încearcă din nou.</li><li>La cablurile USB, încearcă altă viteză de port.</li></ul>`

const adaptersEn = `
<p class="lead">A good adapter matters more than the app. Here is how to choose one and link it to Bord.</p>
<h2>Which type to get</h2>
<div class="wrap"><table><thead><tr><th>Type</th><th>Works with Bord on</th><th>Good to know</th></tr></thead><tbody>
<tr><th>Bluetooth LE (4.0+)</th><td>Android, Windows, macOS, Linux in Chrome or Edge. iPhone through the Bluefy browser.</td><td>Do not pair it in system settings. You pick it inside the app.</td></tr>
<tr><th>Bluetooth Classic (SPP)</th><td>Chrome or Edge on a computer, and recent Chrome versions on Android</td><td>Pair it in system settings first, with PIN 1234 or 0000.</td></tr>
<tr><th>USB cable</th><td>Chrome or Edge on a computer</td><td>The most stable option. Usual port speeds are 38400 and 115200.</td></tr>
<tr><th>Wi-Fi</th><td>A computer, with the <a href="/bridge.mjs">bridge.mjs</a> program</td><td>Browsers cannot open direct connections to these adapters.</td></tr>
</tbody></table></div>
<h2>Original ELM327, clone or STN</h2>
<p>Nearly all cheap adapters copy the ELM327 chip. They usually read codes and standard sensors, but some cannot handle the long messages that comfort, ABS or airbag modules need. An adapter that reports version 1.5 is certainly a copy: ELM never released it.</p>
<p>To scan every module, choose an adapter with an STN chip (the OBDLink range, for example) or a proven copy that accepts the AT FC SH and AT CRA commands. Once connected, Bord shows exactly what your adapter can do.</p>
<h2>When it does not connect</h2>
<ul><li>Turn the ignition on. Many cars stay silent without it.</li><li>Close other OBD apps. The adapter talks to one at a time.</li><li>Unplug the adapter for ten seconds and try again.</li><li>With USB cables, try another port speed.</li></ul>`

const safetyRo = `
<p class="lead">Un program care poate scrie într-un calculator de mașină poate și să îl strice. Bord pornește de la ideea că nu are voie nimic, apoi îi dai tu permisiuni.</p>
<h2>Trei niveluri</h2>
<h3>Doar citire</h3><p>Nivelul de pornire. Sunt permise doar serviciile de citire. Orice altă comandă e oprită înainte să ajungă la adaptor, inclusiv din consolă.</p>
<h3>Service</h3><p>Permite ștergerea erorilor, după ce aplicația confirmă că viteza și turația sunt zero și tu ții apăsat butonul.</p>
<h3>Expert</h3><p>Permite scrierea unei valori într-un modul și teste de componente. Se oprește singur la reîncărcarea paginii.</p>
<h2>Înainte de fiecare scriere</h2>
<ul><li>Viteza, turația și tensiunea sunt citite din nou chiar în clipa trimiterii. Dacă nu pot fi confirmate, comanda nu pleacă.</li><li>Bateria trebuie să aibă cel puțin 12 V.</li><li>Valoarea veche e citită și salvată în jurnal, de unde poate fi pusă la loc.</li><li>Confirmarea e valabilă o singură dată, 30 de secunde, doar pentru comanda și modulul alese.</li><li>După scriere, valoarea e citită înapoi și comparată.</li></ul>
<h2>Ce nu face niciodată</h2>
<p>Programarea modulelor, accesul securizat, schimbarea seriei de șasiu, oprirea comunicației între module și setările permanente ale adaptorului sunt blocate la orice nivel.</p>
<h2>Ce nu poate garanta</h2>
<p>Aplicația nu știe ce înseamnă fiecare valoare pentru fiecare mașină. La nivelul Expert, o valoare acceptată de modul poate fi totuși greșită. Dacă nu ești sigur, rămâi pe citire și mergi la un service.</p>
<h2>Datele tale</h2>
<p>Nu există cont și nu există server care primește datele mașinii. Rapoartele, înregistrările și seria de șasiu rămân în browserul tău.</p>`

const safetyEn = `
<p class="lead">Software that can write to a car’s computer can also break it. Bord starts with permission to do nothing, and you grant more.</p>
<h2>Three levels</h2>
<h3>Read only</h3><p>The starting level. Only reading services are allowed. Any other command is stopped before it reaches the adapter, the console included.</p>
<h3>Service</h3><p>Allows clearing trouble codes, after the app confirms that speed and engine speed are zero and you hold the button.</p>
<h3>Expert</h3><p>Allows writing a value to a module and component tests. It turns itself off when the page reloads.</p>
<h2>Before every write</h2>
<ul><li>Speed, engine speed and voltage are read again at the moment of sending. If they cannot be confirmed, the command does not leave.</li><li>The battery must have at least 12 V.</li><li>The old value is read and saved in a log, from which it can be restored.</li><li>A confirmation works once, for 30 seconds, for that exact command and module.</li><li>After writing, the value is read back and compared.</li></ul>
<h2>What it never does</h2>
<p>Module programming, security access, VIN changes, disabling communication between modules and permanent adapter settings are blocked at every level.</p>
<h2>What it cannot guarantee</h2>
<p>The app does not know what each value means for each car. At Expert level, a value the module accepts can still be wrong. If you are not sure, stay on reading and visit a workshop.</p>
<h2>Your data</h2>
<p>There is no account and no server that receives your car’s data. Reports, recordings and the VIN stay in your browser.</p>`

const mcpTools = (l) => l.map(([t, d]) => `<li><code>${t}</code>: ${d}</li>`).join('')
const mcpEn = `<p class="lead">MCP lets an AI assistant such as Claude use Bord. There are two servers: one online with reference data, and one on your computer that reads your car.</p>
<h2>Online: codes, sensors and dashboards</h2>
<p>Add this address as a remote MCP server or custom connector. It needs no account and has no access to any car.</p>
<pre><code>https://obd.ionelul.com/mcp</code></pre>
<p>In Claude Code:</p>
<pre><code>claude mcp add --transport http bord https://obd.ionelul.com/mcp</code></pre>
<ul>${mcpTools([['lookup_trouble_code', 'what a code means, its causes and symptoms'], ['search_car_profiles', 'car models with extra sensors'], ['list_car_sensors', 'sensor names, units and ranges'], ['check_command_safety', 'how the guard treats a command'], ['list_dashboard_options', 'templates, gauges and skins'], ['create_dashboard', 'a link that opens a finished dashboard']])}</ul>
<h2>On your computer: reading the car</h2>
<p>The program is on npm as <a href="https://www.npmjs.com/package/bord-mcp">bord-mcp</a>. It needs Node.js 20 or newer. Try the simulated car first:</p>
<pre><code>claude mcp add bord-car -- npx -y bord-mcp --demo duster</code></pre>
<p>For a real adapter, replace <code>--demo duster</code> with <code>--wifi 192.168.0.10:35000</code>, or on macOS and Linux with <code>--serial /dev/cu.OBDII</code>. On Windows only Wi-Fi adapters work here. Close the Bord tab first: an adapter accepts one program at a time.</p>
<p>Without npm, download <a href="/bord-mcp.mjs" download>bord-mcp.mjs</a> and start it with <code>node bord-mcp.mjs</code> and the same options.</p>
<ul>${mcpTools([['get_car_info', 'protocol, adapter, battery and brand'], ['read_trouble_codes', 'codes, saved conditions and emission tests'], ['read_sensors', 'live values'], ['scan_modules', 'every module on a CAN car, only while parked']])}</ul>
<h2>What it cannot do</h2>
<p>The local program only reads. It has no command for clearing codes, writing or moving parts, and the assistant cannot choose another adapter address. It has been tested with simulated adapters, not yet on a real car.</p>
<h2>Your data</h2>
<p>Whatever the local program reads goes to the AI assistant you connect, under that service’s terms. The last six characters of the serial number are always hidden. The online server stores nothing you send.</p>`
const mcpRo = `<p class="lead">MCP lasă un asistent AI, de exemplu Claude, să folosească Bord. Sunt două servere: unul online cu date de referință și unul pe calculatorul tău, care citește mașina.</p>
<h2>Online: coduri, senzori și borduri</h2>
<p>Adaugă adresa ca server MCP la distanță sau conector personalizat. Nu cere cont și nu are acces la nicio mașină.</p>
<pre><code>https://obd.ionelul.com/mcp</code></pre>
<p>În Claude Code:</p>
<pre><code>claude mcp add --transport http bord https://obd.ionelul.com/mcp</code></pre>
<ul>${mcpTools([['lookup_trouble_code', 'ce înseamnă un cod, cauze și simptome'], ['search_car_profiles', 'modele cu senzori proprii'], ['list_car_sensors', 'numele, unitățile și limitele senzorilor'], ['check_command_safety', 'cum tratează gardul o comandă'], ['list_dashboard_options', 'șabloane, indicatoare și aspecte'], ['create_dashboard', 'un link care deschide un bord gata făcut']])}</ul>
<h2>Pe calculatorul tău: citirea mașinii</h2>
<p>Programul e pe npm, sub numele <a href="https://www.npmjs.com/package/bord-mcp">bord-mcp</a>. Are nevoie de Node.js 20 sau mai nou. Încearcă întâi mașina simulată:</p>
<pre><code>claude mcp add bord-car -- npx -y bord-mcp --demo duster</code></pre>
<p>Pentru un adaptor real, înlocuiește <code>--demo duster</code> cu <code>--wifi 192.168.0.10:35000</code> sau, pe macOS și Linux, cu <code>--serial /dev/cu.OBDII</code>. Pe Windows merg aici doar adaptoarele Wi-Fi. Închide întâi fila Bord: adaptorul acceptă un singur program odată.</p>
<p>Fără npm, descarcă <a href="/bord-mcp.mjs" download>bord-mcp.mjs</a> și pornește-l cu <code>node bord-mcp.mjs</code> și aceleași opțiuni.</p>
<ul>${mcpTools([['get_car_info', 'protocol, adaptor, baterie și marcă'], ['read_trouble_codes', 'coduri, condițiile salvate și testele de emisii'], ['read_sensors', 'valori curente'], ['scan_modules', 'toate modulele de pe o mașină cu CAN, doar pe loc']])}</ul>
<h2>Ce nu poate face</h2>
<p>Programul local doar citește. Nu are comenzi pentru ștergerea codurilor, scriere sau mișcarea pieselor, iar asistentul nu poate alege altă adresă de adaptor. A fost testat cu adaptoare simulate, încă nu pe o mașină reală.</p>
<h2>Datele tale</h2>
<p>Ce citește programul local ajunge la asistentul AI pe care îl conectezi, în condițiile acelui serviciu. Ultimele șase caractere din seria mașinii sunt mereu ascunse. Serverul online nu păstrează ce îi trimiți.</p>`

export const PAGES = [
  {
    ro: { path: '/ro/ghid/mcp', title: 'Server MCP pentru diagnoză OBD2: Bord în asistentul tău AI', desc: 'Conectează Claude sau alt asistent AI la Bord prin MCP: explică erori OBD2, creează borduri și citește mașina, strict în citire.', h1: 'Bord în asistentul tău AI', body: mcpRo },
    en: { path: '/guide/mcp', title: 'OBD2 MCP server: use Bord from your AI assistant', desc: 'Connect Claude or another AI assistant to Bord over MCP: explain OBD2 trouble codes, build dashboards and read your car, read-only.', h1: 'Use Bord from your AI assistant', body: mcpEn },
  },
  {
    ro: { path: '/ro/ghid/adaptoare-obd2', title: 'Ce adaptor OBD2 să cumperi: Bluetooth, USB sau Wi-Fi', desc: 'Diferențele dintre adaptoarele ELM327 Bluetooth, BLE, USB și Wi-Fi, cum recunoști o clonă și cum le conectezi din browser.', h1: 'Ce adaptor OBD2 să cumperi', body: adaptersRo },
    en: { path: '/guide/obd2-adapters', title: 'Which OBD2 adapter to buy: Bluetooth, USB or Wi-Fi', desc: 'How ELM327 Bluetooth, BLE, USB and Wi-Fi adapters differ, how to spot a clone, and how to connect them from a browser.', h1: 'Which OBD2 adapter to buy', body: adaptersEn },
  },
  {
    ro: { path: '/ro/ghid/siguranta', title: 'Diagnoză OBD2 sigură: ce poate și ce nu poate face Bord', desc: 'Cum protejează Bord mașina: pornire doar în citire, verificarea vitezei și a bateriei, copie înainte de scriere și comenzi blocate definitiv.', h1: 'Cum îți protejează Bord mașina', body: safetyRo },
    en: { path: '/guide/safety', title: 'Safe OBD2 diagnostics: what Bord can and cannot do', desc: 'How Bord protects your car: read-only start, speed and battery checks, a backup before every write, and commands that are always blocked.', h1: 'How Bord protects your car', body: safetyEn },
  },
]

export const HOME = {
  ro: {
    path: '/ro', title: 'Bord: diagnoză OBD2 și bord digital în browser, gratuit',
    desc: 'Conectează un adaptor ELM327 prin Bluetooth sau USB și vezi turația, temperaturile și erorile mașinii direct în browser. Fără instalare, fără cont.',
    body: `<h1>Diagnoză OBD2 și bord digital, direct în browser</h1>
<p>Bord citește mașina printr-un adaptor ELM327 sau STN, prin Bluetooth, Bluetooth LE, cablu USB sau Wi-Fi. Nu se instalează nimic și nu îți cere cont.</p>
<h2>Ce poți face</h2>
<ul><li>Construiești un bord din cadrane, arcuri, bare și grafice, pornind de la 21 de șabloane și 10 aspecte.</li><li>Citești erorile mașinii, cu explicații pentru peste 9.500 de coduri generice.</li><li>Verifici dacă testele de emisii sunt gata înainte de ITP.</li><li>Scanezi modulele de pe mașinile cu CAN: ABS, airbag, caroserie, ceasuri.</li><li>Înregistrezi un drum și îl exporți în CSV.</li></ul>
<h2>Pe ce mașini merge</h2>
<p>Pe cele cu OBD2 standard, adică majoritatea mașinilor pe benzină din UE din 2001 și diesel din 2004. Pentru peste 700 de modele există și profiluri cu senzori proprii.</p>`,
  },
  en: {
    path: '/', title: 'Bord: free OBD2 diagnostics and digital dashboard in your browser',
    desc: 'Connect an ELM327 adapter over Bluetooth or USB and see engine speed, temperatures and trouble codes right in your browser. No install, no account.',
    body: `<h1>OBD2 diagnostics and a digital dashboard, right in your browser</h1>
<p>Bord reads your car through an ELM327 or STN adapter over Bluetooth, Bluetooth LE, USB cable or Wi-Fi. There is nothing to install and no account to create.</p>
<h2>What you can do</h2>
<ul><li>Build a dashboard from dials, arcs, bars and graphs, starting from 21 templates and 10 looks.</li><li>Read trouble codes, with explanations for more than 9,500 generic codes.</li><li>Check that emission tests are finished before an inspection.</li><li>Scan the modules of cars that use CAN: ABS, airbag, body, cluster.</li><li>Record a drive and export it as CSV.</li></ul>
<h2>Which cars work</h2>
<p>Those with standard OBD2: most US cars since 1996, and in the EU most petrol cars since 2001 and diesels since 2004. More than 700 models also have profiles with extra sensors.</p>`,
  },
}
