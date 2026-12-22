// Writes the static, indexable pages, the app route files and the sitemap into dist/.
import fs from 'node:fs'
import path from 'node:path'
import { DTC_RO } from '../src/data/dtc-ro.ts'
import { HOME, PAGES, SITE } from './guides.mjs'

const dist = 'dist'
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const write = (p, html) => {
  const file = path.join(dist, p === '/' ? 'index.html' : `${p}.html`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, html)
}
const json = (o) => `<script type="application/ld+json">${JSON.stringify(o).replaceAll('<', '\\u003c')}</script>`

function head({ path: p, title, desc, lang, alt, data = [], noindex }) {
  const pair = alt ? { [lang]: p, [lang === 'ro' ? 'en' : 'ro']: alt } : null
  return [
    `<meta name="description" content="${esc(desc)}" />`,
    noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${SITE}${p}" />`,
    ...(pair ? [`<link rel="alternate" hreflang="ro" href="${SITE}${pair.ro}" />`, `<link rel="alternate" hreflang="en" href="${SITE}${pair.en}" />`, `<link rel="alternate" hreflang="x-default" href="${SITE}${pair.en}" />`] : []),
    `<meta property="og:type" content="website" /><meta property="og:site_name" content="Bord" /><meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${SITE}${p}" /><meta property="og:image" content="${SITE}/og.png" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta property="og:locale" content="${lang === 'ro' ? 'ro_RO' : 'en_US'}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    ...data.map(json),
  ].join('\n    ')
}

const NAV = {
  ro: [['/ghid/adaptoare-obd2', 'Adaptoare'], ['/ghid/masini-compatibile', 'Mașini'], ['/coduri', 'Coduri'], ['/ghid/siguranta', 'Siguranță']],
  en: [['/en/guide/obd2-adapters', 'Adapters'], ['/en/guide/compatible-cars', 'Cars'], ['/en/codes', 'Codes'], ['/en/guide/safety', 'Safety']],
}
const urls = []

function page(lang, { path: p, title, desc, h1, body, alt, data = [] }) {
  const home = lang === 'ro' ? '/' : '/en'
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Bord', item: SITE + home }, { '@type': 'ListItem', position: 2, name: h1, item: SITE + p }] }
  urls.push({ p, lang, alt })
  write(p, `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(title)}</title>
    <link rel="icon" href="/icon.svg" type="image/svg+xml" />
    <link rel="preload" href="/fonts/barlow-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/guide.css" />
    <meta name="theme-color" content="#10272d" />
    ${head({ path: p, title, desc, lang, alt, data: [crumbs, ...data] })}
  </head>
  <body>
    <header><div><a href="${home}">Bord</a>${NAV[lang].map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}${alt ? `<a href="${alt}" hreflang="${lang === 'ro' ? 'en' : 'ro'}" lang="${lang === 'ro' ? 'en' : 'ro'}">${lang === 'ro' ? 'English' : 'Română'}</a>` : ''}</div></header>
    <main><h1>${esc(h1)}</h1>${body}
    <p><a class="go" href="${home}">${lang === 'ro' ? 'Conectează mașina' : 'Connect your car'}</a></p></main>
    <footer>${lang === 'ro' ? 'Descrierile codurilor vin din' : 'Code descriptions come from'} <a href="https://github.com/foerbsnavi/OBDex">OBDex</a> (CC0). ${lang === 'ro' ? 'Profilurile de mașini vin de la contribuitorii' : 'Car profiles come from the contributors of'} <a href="https://github.com/OBDb">OBDb</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>).</footer>
  </body>
</html>
`)
}

fs.mkdirSync(`${dist}/fonts`, { recursive: true })
for (const f of ['latin-400', 'latin-600', 'latin-ext-400', 'latin-ext-600']) fs.copyFileSync(`node_modules/@fontsource/barlow/files/barlow-${f}-normal.woff2`, `${dist}/fonts/barlow-${f}-normal.woff2`)

// App shell: real text for the first paint and for crawlers, replaced once the app starts.
const shell = fs.readFileSync(`${dist}/index.html`, 'utf8')
const app = (lang) => ({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Bord', url: SITE + HOME[lang].path, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Android, Windows, macOS, Linux', browserRequirements: 'Web Serial or Web Bluetooth', inLanguage: ['ro', 'en'], description: HOME[lang].desc, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' } })
const render = (lang, title, headHtml, body) => shell.replace('<html lang="ro">', `<html lang="${lang}">`).replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`).replace('<!--head-->', () => headHtml).replace('<!--content-->', () => body)
for (const lang of ['ro', 'en']) {
  const h = HOME[lang]
  const alt = HOME[lang === 'ro' ? 'en' : 'ro'].path
  urls.push({ p: h.path, lang, alt })
  const links = NAV[lang].map(([u, t]) => `<li><a href="${u}">${t}</a></li>`).join('')
  write(h.path, render(lang, h.title, head({ ...h, lang, alt, data: [app(lang)] }), `<div class="page">${h.body}<ul>${links}</ul></div>`))
}
const ROUTES = { bord: 'Bord', diagnoza: 'Diagnoză', senzori: 'Senzori', module: 'Module', inregistrari: 'Înregistrări', consola: 'Consolă', setari: 'Setări' }
for (const [r, t] of Object.entries(ROUTES)) write(`/${r}`, render('ro', `${t} | Bord`, head({ path: `/${r}`, title: t, desc: HOME.ro.desc, lang: 'ro', noindex: true }), ''))
write('/404', `<!doctype html><html lang="ro"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /><title>Pagina nu există | Bord</title><link rel="stylesheet" href="/guide.css" /></head><body><header><div><a href="/">Bord</a></div></header><main><h1>Pagina nu există</h1><p>Adresa e greșită sau pagina s-a mutat.</p><p lang="en">This page does not exist.</p><p><a class="go" href="/">Înapoi la Bord</a></p></main></body></html>`)

for (const { ro, en } of PAGES) {
  page('ro', { ...ro, alt: en.path })
  page('en', { ...en, alt: ro.path })
}

// Compatible cars, straight from the profile index the app uses.
const index = JSON.parse(fs.readFileSync('public/data/profiles.json', 'utf8'))
const makes = Map.groupBy(index, (r) => r[1])
const models = index.filter((r) => r[2]).length
const cars = (lang) => `<div class="cars">${[...makes].map(([m, rows]) => { const list = rows.filter((r) => r[2]).map((r) => esc(r[2])); return `<section><h3>${esc(m)}</h3><p>${list.length ? list.join(', ') : lang === 'ro' ? 'Profil general al mărcii' : 'General brand profile'}</p></section>` }).join('')}</div>`
page('ro', {
  path: '/ghid/masini-compatibile', alt: '/en/guide/compatible-cars', title: 'Mașini compatibile OBD2: mărci și modele cu profil în Bord', h1: 'Mașini compatibile',
  desc: `Pe ce mașini merge diagnoza OBD2 din browser și lista celor ${models} de modele cu senzori proprii: Dacia, Renault, Volkswagen, Škoda, Ford, BMW și altele.`,
  body: `<p class="lead">Funcțiile standard merg pe mașinile cu OBD2. Modelele de mai jos au în plus un profil cu senzori ai mărcii.</p>
<h2>Are mașina mea OBD2?</h2><p>În Uniunea Europeană, OBD2 a devenit obligatoriu la mașinile pe benzină din 2001 și la cele diesel din 2004. În Statele Unite, din 1996. Mufa are 16 pini și stă de obicei sub volan. Mașinile electrice nu sunt obligate să raporteze senzorii standard, așa că la ele contează profilul.</p>
<h2>Protocoale</h2><p>CAN la 250 și 500 kbit/s cu adrese de 11 și 29 de biți, ISO 14230 (KWP2000), ISO 9141-2 și SAE J1850. Scanarea modulelor merge doar pe CAN.</p>
<h2>${models} de modele cu profil</h2><p>Un profil nu garantează că mașina ta răspunde la toate cererile din el: depinde de an, motor și dotări.</p>${cars('ro')}`,
})
page('en', {
  path: '/en/guide/compatible-cars', alt: '/ghid/masini-compatibile', title: 'OBD2 compatible cars: brands and models with a Bord profile', h1: 'Compatible cars',
  desc: `Which cars work with OBD2 diagnostics in the browser, and the list of ${models} models with extra sensors: Ford, Toyota, Volkswagen, BMW, Hyundai and more.`,
  body: `<p class="lead">Standard features work on cars with OBD2. The models below also have a profile with brand-specific sensors.</p>
<h2>Does my car have OBD2?</h2><p>The United States required it from 1996. The European Union required it for petrol cars from 2001 and for diesels from 2004. The socket has 16 pins and usually sits under the steering wheel. Electric cars do not have to report the standard sensors, so the profile matters there.</p>
<h2>Protocols</h2><p>CAN at 250 and 500 kbit/s with 11 and 29 bit addresses, ISO 14230 (KWP2000), ISO 9141-2 and SAE J1850. Module scans need CAN.</p>
<h2>${models} models with a profile</h2><p>A profile does not guarantee that your car answers every request in it. That depends on year, engine and equipment.</p>${cars('en')}`,
})

// Trouble codes: one Romanian index, and full English pages for the frequent ones.
const titles = JSON.parse(fs.readFileSync('public/data/dtc-titles.json', 'utf8'))
const codes = Object.keys(DTC_RO).filter((c) => titles[c]).sort()
const FAMILY = { P: ['Motor și transmisie', 'Engine and transmission'], C: ['Șasiu', 'Chassis'], U: ['Comunicație', 'Communication'], B: ['Caroserie', 'Body'] }
const table = (i, cell) => ['P', 'C', 'U', 'B'].map((f) => [f, codes.filter((c) => c[0] === f)]).filter(([, l]) => l.length).map(([f, l]) => `<h2>${FAMILY[f][i]}</h2><div class="wrap"><table><tbody>${l.map((c) => `<tr id="${c}"><th>${cell(c)}</th><td>${esc(i ? titles[c] : DTC_RO[c])}</td></tr>`).join('')}</tbody></table></div>`).join('')
page('ro', {
  path: '/coduri', alt: '/en/codes', title: 'Coduri de eroare OBD2 în română: ce înseamnă P0420, P0171, P2463', h1: 'Coduri de eroare OBD2',
  desc: `Lista celor mai întâlnite ${codes.length} de coduri de eroare OBD2 explicate în română: motor, catalizator, EGR, turbo, injecție și filtru de particule.`,
  body: `<p class="lead">Cele mai întâlnite ${codes.length} de coduri. Aplicația cunoaște ${Object.keys(titles).length.toLocaleString('ro')} de coduri generice și le citește direct din mașină.</p>
<h2>Cum se citește un cod</h2><p>Litera arată zona: P pentru motor și transmisie, C pentru șasiu, B pentru caroserie, U pentru comunicație. Prima cifră 0 înseamnă cod generic, același la toate mărcile. Codurile care încep cu P1 aparțin producătorului, deci același cod poate însemna altceva la altă marcă.</p>
<p>Un cod arată unde a văzut calculatorul problema, nu ce piesă trebuie schimbată. P0171, de exemplu, spune că amestecul e sărac; cauza poate fi un furtun crăpat, debitmetrul sau presiunea de benzină.</p>${table(0, (c) => c)}`,
})
page('en', {
  path: '/en/codes', alt: '/coduri', title: 'OBD2 trouble codes explained: causes and symptoms', h1: 'OBD2 trouble codes',
  desc: `Meaning, likely causes and symptoms for ${codes.length} frequent OBD2 trouble codes, from P0420 and P0171 to turbo, EGR and particulate filter faults.`,
  body: `<p class="lead">The ${codes.length} most frequent codes. The app knows ${Object.keys(titles).length.toLocaleString('en')} generic codes and reads them straight from your car.</p>
<h2>How to read a code</h2><p>The letter shows the area: P for engine and transmission, C for chassis, B for body, U for communication. A first digit of 0 means a generic code, the same for all brands. Codes starting with P1 belong to the maker, so the same code can mean something else on another brand.</p>
<p>A code shows where the computer noticed the problem, not which part to replace.</p>${table(1, (c) => `<a href="/en/codes/${c.toLowerCase()}">${c}</a>`)}`,
})
const LIKELY = { high: 'likely', medium: 'possible', low: 'less often' }
for (const c of codes) {
  const d = JSON.parse(fs.readFileSync(`public/data/dtc/${c.slice(0, 3)}.json`, 'utf8'))[c]
  if (!d?.d) continue
  const related = d.r.filter((x) => codes.includes(x))
  page('en', {
    path: `/en/codes/${c.toLowerCase()}`, title: `${c}: ${titles[c]}`.slice(0, 68), h1: `${c}: ${titles[c]}`,
    desc: `${c} means: ${titles[c]}. Likely causes, symptoms and how to read it from your car in the browser.`.slice(0, 158),
    body: `<p class="lead">${esc(d.d)}</p>${d.l ? '<p>The car may enter limp mode with this fault.</p>' : ''}
${d.c.length ? `<h2>Causes</h2><ul>${d.c.map(([t, k]) => `<li>${esc(t)}${LIKELY[k] ? ` (${LIKELY[k]})` : ''}</li>`).join('')}</ul>` : ''}
${d.s.length ? `<h2>Symptoms</h2><ul>${d.s.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
<h2>Check it yourself</h2><p>Connect an ELM327 adapter and open the Diagnosis page. Bord reads the code together with the conditions saved when it appeared, such as engine speed, load and temperature. Clearing the code repairs nothing: if the fault is real, it returns.</p>
${related.length ? `<h2>Related codes</h2><ul>${related.map((x) => `<li><a href="/en/codes/${x.toLowerCase()}">${x}</a>: ${esc(titles[x])}</li>`).join('')}</ul>` : ''}
<p><a href="/en/codes">All frequent codes</a></p>`,
  })
}

const link = (l, p) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE}${p}"/>`
fs.writeFileSync(`${dist}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.map(({ p, lang, alt }) => `<url><loc>${SITE}${p}</loc>${alt ? link(lang, p) + link(lang === 'ro' ? 'en' : 'ro', alt) : ''}</url>`).join('\n')}
</urlset>
`)
fs.writeFileSync(`${dist}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(urls.length, 'indexable pages')
