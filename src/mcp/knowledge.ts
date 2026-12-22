import { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import { assess, classify, normalize, type SafetyLevel } from '../core/guard'
import { profileSignals, type Profile, type ProfileIndexRow } from '../core/profile'
import { getSignal, SIGNALS, type Signal } from '../core/signals'
import { unitLabel } from '../core/units'
import { freeSpot } from '../gauges/layout'
import { encodeShare, sanitize } from '../gauges/share'
import { SKINS } from '../gauges/skins'
import { fromTemplate, TEMPLATES } from '../gauges/templates'
import { KINDS, kindInfo, type Kind, type Widget } from '../gauges/types'

export const SITE = 'https://obd.ionelul.com'
/** Reads one of the site's public data files, or null when it does not exist. */
export type Load = (path: string) => Promise<unknown>

export const reply = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] })
export const fail = (text: string) => ({ content: [{ type: 'text' as const, text }], isError: true })
export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

const describeSignal = (s: Signal) => ({ id: s.id, name: s.name.en, unit: unitLabel(s.unit, 'metric'), min: s.min, max: s.max, group: s.group, ...(s.unverified ? { unverified: true } : {}) })
const fold = (s: string) => s.normalize('NFD').replace(/[^\w ]/g, '').toLowerCase()

export async function describeCode(load: Load, raw: string) {
  const code = raw.trim().toUpperCase()
  if (!/^[PCBU][0-3][0-9A-F]{3}$/.test(code)) return null
  // Maker ranges mean different things on each brand, so no generic meaning is given.
  const maker = /^(P1|P3[0-3]|[BCU][12])/.test(code)
  const titles = (await load('/data/dtc-titles.json')) as Record<string, string> | null
  const shard = (await load(`/data/dtc/${code.slice(0, 3)}.json`)) as Record<string, { d?: string; c: [string, string][]; s: string[]; r: string[]; l?: number }> | null
  const d = shard?.[code]
  if (maker || (!titles?.[code] && !d)) return { code, title: null, note: maker ? 'Maker-specific code: its meaning depends on the brand.' : 'Not in the generic code database.' }
  return {
    code, title: titles?.[code] ?? null, meaning: d?.d ?? null, causes: d?.c.map(([cause, likelihood]) => ({ cause, likelihood })) ?? [],
    symptoms: d?.s ?? [], related: d?.r ?? [], limpModePossible: !!d?.l,
  }
}

export function addKnowledge(server: McpServer, load: Load) {
  const profile = async (slug: string) => {
    const index = (await load('/data/profiles.json')) as ProfileIndexRow[]
    return index.some((r) => r[0] === slug) ? ((await load(`/data/profiles/${encodeURIComponent(slug)}.json`)) as Profile | null) : null
  }

  server.registerTool('lookup_trouble_code', {
    title: 'Look up a trouble code', annotations: READ_ONLY,
    description: 'Explains OBD2 trouble codes such as P0420: meaning, likely causes, symptoms and related codes.',
    inputSchema: z.object({ codes: z.array(z.string().max(8)).min(1).max(20).describe('Codes such as P0420 or U0100') }),
  }, async ({ codes }) => reply(await Promise.all(codes.map(async (c) => (await describeCode(load, c)) ?? { code: c, error: 'Not a valid code format.' }))))

  server.registerTool('search_car_profiles', {
    title: 'Search car profiles', annotations: READ_ONLY,
    description: 'Finds car models with brand-specific sensors in Bord. Returns slugs for list_car_sensors.',
    inputSchema: z.object({ query: z.string().min(1).max(60).describe('Brand, model or both, for example "Dacia Duster"') }),
  }, async ({ query }) => {
    const words = fold(query).split(/\s+/).filter(Boolean)
    const rows = ((await load('/data/profiles.json')) as ProfileIndexRow[]).filter((r) => words.every((w) => fold(`${r[1]} ${r[2]}`).includes(w)))
    return reply({ total: rows.length, profiles: rows.slice(0, 40).map(([slug, make, model, , sensors]) => ({ slug, make, model: model || 'whole brand', sensors })) })
  })

  server.registerTool('list_car_sensors', {
    title: 'List sensors', annotations: READ_ONLY,
    description: 'Lists sensors with ids, units and ranges. Without a profile it lists the standard OBD2 ones. A sensor in a profile is not a promise that a given car answers it.',
    inputSchema: z.object({
      profile: z.string().max(80).optional().describe('Slug from search_car_profiles'), year: z.number().int().min(1990).max(2040).optional(),
      search: z.string().max(60).optional().describe('Filter by name'), offset: z.number().int().min(0).default(0),
    }),
  }, async ({ profile: slug, year, search, offset }) => {
    const p = slug ? await profile(slug) : null
    if (slug && !p) return fail(`No profile named "${slug}". Use search_car_profiles.`)
    const all = p ? profileSignals(p, year ?? null) : SIGNALS
    const list = search ? all.filter((s) => fold(`${s.id} ${s.name.en}`).includes(fold(search))) : all
    return reply({ total: list.length, offset, sensors: list.slice(offset, offset + 100).map(describeSignal) })
  })

  server.registerTool('check_command_safety', {
    title: 'Check a diagnostic command', annotations: READ_ONLY,
    description: 'Says how Bord classifies an OBD, UDS, KWP or AT command and whether it would allow it. Nothing is sent to a car.',
    inputSchema: z.object({ command: z.string().min(1).max(300).describe('For example 22F190, 04 or ATRV'), level: z.enum(['read', 'service', 'expert']).default('read') }),
  }, async ({ command, level }) => {
    const { risk, reason } = classify(command)
    const parked = assess(command, level as SafetyLevel, { speed: 0, rpm: 0, voltage: 12.6 })
    return reply({ command: normalize(command), risk, ...(risk === 'forbidden' ? { blockedBecause: reason } : {}), allowedWhenParkedWithEngineOff: parked.allow, needsConfirmation: parked.confirm, reason: parked.reason })
  })

  server.registerTool('list_dashboard_options', {
    title: 'List dashboard templates, gauges and skins', annotations: READ_ONLY,
    description: 'Lists what create_dashboard accepts: templates, gauge kinds with their sensor counts, and skins.',
    inputSchema: z.object({}),
  }, async () => reply({
    columns: 12, templates: TEMPLATES.map((t) => ({ id: t.id, name: t.name.en, about: t.about.en })),
    gauges: KINDS.map((k) => ({ kind: k.kind, name: k.name.en, minSensors: k.signals[0], maxSensors: k.signals[1], defaultSize: k.size })),
    skins: SKINS.map((s) => ({ id: s.id, name: s.name.en })),
  }))

  server.registerTool('create_dashboard', {
    title: 'Create a dashboard link', annotations: READ_ONLY,
    description: 'Builds a Bord dashboard and returns a link that opens it. The whole dashboard is inside the link; nothing is stored. Start from a template, or give gauges, or both.',
    inputSchema: z.object({
      name: z.string().min(1).max(40), template: z.string().max(40).optional(), skin: z.string().max(40).optional(),
      gauges: z.array(z.object({
        kind: z.enum(KINDS.map((k) => k.kind) as [Kind, ...Kind[]]), sensors: z.array(z.string().max(89)).max(8).default([]).describe('Sensor ids from list_car_sensors'),
        width: z.number().int().min(1).max(12).optional().describe('In 12 columns'), height: z.number().int().min(1).max(24).optional().describe('In half-column rows'),
        label: z.string().max(30).optional(), min: z.number().optional(), max: z.number().optional(), warn: z.number().optional(), crit: z.number().optional(),
      })).max(40).default([]),
    }),
  }, async ({ name, template, skin, gauges }) => {
    const base = template ? TEMPLATES.find((t) => t.id === template) : undefined
    if (template && !base) return fail(`No template "${template}". Use list_dashboard_options.`)
    if (skin && !SKINS.some((s) => s.id === skin)) return fail(`No skin "${skin}". Use list_dashboard_options.`)
    if (!base && !gauges.length) return fail('Give a template or at least one gauge.')
    const start = base ? fromTemplate(base) : null
    const widgets: Widget[] = start ? [...start.widgets] : []
    for (const g of gauges) {
      const info = kindInfo(g.kind)
      if (g.sensors.length < info.signals[0] || g.sensors.length > info.signals[1]) return fail(`"${g.kind}" needs ${info.signals.join(' to ')} sensors, got ${g.sensors.length}.`)
      const unknown = g.sensors.filter((id) => !getSignal(id) && !/^[xm]:/.test(id))
      if (unknown.length) return fail(`Unknown sensors: ${unknown.join(', ')}. Use list_car_sensors.`)
      const w = Math.max(info.min[0], g.width ?? info.size[0])
      const h = Math.max(info.min[1], g.height ?? info.size[1])
      widgets.push({ id: crypto.randomUUID().slice(0, 8), kind: g.kind, signals: g.sensors, ...freeSpot(widgets, w, h), w, h, opts: { label: g.label, min: g.min, max: g.max, warn: g.warn, crit: g.crit } })
    }
    const board = sanitize({ name, skin: skin ?? start?.skin, widgets })
    if (!board) return fail('The dashboard could not be built.')
    return reply({ name: board.name, gauges: board.widgets.length, url: `${SITE}/dashboard#d=${encodeShare(board)}` })
  })
}
