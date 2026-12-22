// Lists the built files in the service worker, so the app opens in a car without signal.
import { createHash } from 'node:crypto'
import fs from 'node:fs'

const assets = fs.readdirSync('dist/assets').filter((f) => /\.(js|css|woff2)$/.test(f)).map((f) => `/assets/${f}`)
const shell = ['/', '/ro', '/dashboard', '/diagnosis', '/sensors', '/modules', '/recordings', '/console', '/settings', '/icon.svg', '/manifest.webmanifest', '/data/profiles.json', '/data/dtc-titles.json', ...assets]
const later = fs.readdirSync('dist/data/dtc').map((f) => `/data/dtc/${f}`)
const hash = createHash('sha256')
for (const f of shell) hash.update(f)
hash.update(fs.readFileSync('dist/index.html'))
hash.update(fs.readFileSync('public/data/dtc-titles.json'))
const src = fs.readFileSync('scripts/sw.js', 'utf8')
fs.writeFileSync('dist/sw.js', src.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace("'__SHELL__'", JSON.stringify(shell)).replace("'__LATER__'", JSON.stringify(later)))
console.log(shell.length, 'files precached')
