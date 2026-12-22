// Compiles the OBDex generic trouble codes (CC0) into shards the app loads on demand.
// Usage: node scripts/build-dtc.mjs <path to OBDex checkout>
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'

const root = process.argv[2]
if (!root) throw new Error('OBDex checkout path required')
const dir = path.join(root, 'data/generic')
const out = 'public/data/dtc'
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
const titles = {}
const shards = {}
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.yaml'))) {
  for (const d of parse(fs.readFileSync(path.join(dir, file), 'utf8'))) {
    titles[d.code] = d.title.en
    const shard = (shards[d.code.slice(0, 3)] ??= {})
    shard[d.code] = {
      d: d.description?.en,
      c: (d.common_causes ?? []).map((c) => [c.label.en, c.likelihood]),
      s: (d.symptoms ?? []).map((s) => s.en),
      r: d.related_codes ?? [],
      x: d.repair ? [d.repair.difficulty, d.repair.diy_possible ? 1 : 0] : undefined,
      l: d.flags?.limp_mode_possible ? 1 : undefined,
    }
  }
}
fs.writeFileSync('public/data/dtc-titles.json', JSON.stringify(titles))
for (const [k, v] of Object.entries(shards)) fs.writeFileSync(path.join(out, `${k}.json`), JSON.stringify(v))
console.log(Object.keys(titles).length, 'codes in', Object.keys(shards).length, 'shards')
