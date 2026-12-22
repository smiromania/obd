// Compiles the OBDb signal sets (CC BY-SA 4.0) into compact per-model files.
// Usage: node scripts/build-profiles.mjs <names.txt> [cacheDir]
import fs from 'node:fs'
import path from 'node:path'

const [namesFile, cache = '.cache/obdb'] = process.argv.slice(2)
if (!namesFile) throw new Error('names file required (one OBDb repo name per line)')
const out = 'public/data/profiles'
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
fs.mkdirSync(cache, { recursive: true })

const MAKES = ['Alfa-Romeo', 'Aston-Martin', 'Land-Rover', 'Mercedes-Benz', 'Rolls-Royce', 'Great-Wall', 'Lynk-&-Co', 'Lynk-Co', 'DS-Automobiles']
const NAMES = { 'Mercedes-Benz': 'Mercedes-Benz', FIAT: 'Fiat', SEAT: 'Seat', INFINITI: 'Infiniti', VauxhallOpel: 'Opel / Vauxhall', NissanInfiniti: 'Nissan / Infiniti', smart: 'Smart', Citroen: 'Citroën', Skoda: 'Škoda' }
const split = (name) => {
  const make = MAKES.find((m) => name === m || name.startsWith(m + '-')) ?? name.split('-')[0]
  return [NAMES[make] ?? make.replaceAll('-', ' '), name.slice(make.length + 1).replaceAll('-', ' ')]
}

async function load(name) {
  const file = path.join(cache, `${name}.json`)
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://raw.githubusercontent.com/OBDb/${name}/HEAD/signalsets/v3/default.json`)
    if (!res.ok) return null
    fs.writeFileSync(file, await res.text())
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

const filt = (f) => (f ? [f.from ?? 0, f.to ?? 0, ...(f.years ?? [])] : undefined)
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false))

const names = fs.readFileSync(namesFile, 'utf8').split('\n').map((s) => s.trim()).filter((n) => n && n !== 'SAEJ1979')
const index = []
for (const name of names) {
  const src = await load(name)
  if (!src?.commands?.length) continue
  let signals = 0
  const commands = []
  for (const c of src.commands) {
    const [svc, pid] = Object.entries(c.cmd)[0]
    if (!['01', '21', '22'].includes(svc) || c.proto?.startsWith('14230')) continue
    const list = c.signals.filter((s) => !s.hidden && s.fmt?.len).map((s) => {
      const f = s.fmt
      const map = f.map && Object.fromEntries(Object.entries(f.map).map(([k, v]) => [k, typeof v === 'object' ? v.description ?? v.value : String(v)]))
      return clean({
        i: s.id, n: s.name, p: s.path || undefined, b: f.bix || undefined, l: f.len,
        m: f.mul, d: f.div, a: f.add, s: f.sign ? 1 : undefined, r: f.blsb ? 1 : undefined,
        lo: f.min, hi: f.max, z: f.nullmin, x: f.nullmax, u: map ? 'enum' : f.unit, e: map, k: s.suggestedMetric,
      })
    })
    if (!list.length) continue
    signals += list.length
    commands.push(clean({
      h: c.hdr, r: c.rax, x: c.eax, p: c.pri, t: c.tst, q: svc + pid, f: c.freq,
      y: filt(c.filter), g: c.dbg ? 1 : undefined, w: filt(c.dbgfilter), o: c.din, c: list,
    }))
  }
  if (!commands.length) continue
  const [make, model] = split(name)
  const ecus = (src.ecu ?? []).map((e) => clean({ h: e.hdr, x: e.eax, r: e.rax, t: e.type, y: filt(e.filter) }))
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ make, model, ecus, commands }))
  index.push([name, make, model, commands.length, signals])
}
index.sort((a, b) => a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]))
fs.writeFileSync('public/data/profiles.json', JSON.stringify(index))
fs.writeFileSync(path.join(out, 'LICENSE.txt'), `Vehicle signal definitions by the OBDb contributors, https://github.com/OBDb\nLicensed under CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/\nChanges: compacted field names, removed hidden signals and K-line commands.\n`)
console.log(index.length, 'profiles')
