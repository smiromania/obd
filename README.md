# Bord

A digital dashboard and OBD2 diagnostics that run in the browser, through ELM327 and STN adapters. Live at https://obd.ionelul.com

> Bord has been tested with simulated cars and adapters, not yet on a real car. Start on "Read only". You use it at your own risk.

## Features

- Dashboards: 16 gauge kinds, 21 templates, 10 skins, custom colors, full screen, windshield mirror mode, share links.
- Diagnostics: stored, pending and permanent codes, freeze frame, emission readiness, on-board tests, module scan on CAN.
- Sensors: standard OBD2, profiles for more than 700 models, custom sensors with formulas, Torque list import.
- ECU definition files in the ddt4all format (JSON, XML, ZIP), supplied by the user.
- Recordings with CSV export, a console, CAN bus monitoring.
- Works offline after the first visit. English and Romanian.

## Connecting

| Adapter | How |
|---|---|
| Bluetooth LE | Web Bluetooth |
| Bluetooth Classic, USB | Web Serial |
| Wi-Fi | `node bridge.mjs`, the small local program in `public/` |

Works in Chrome and Edge. Safari and Firefox do not offer these interfaces. On iPhone, Bluetooth LE works only in a browser with Web Bluetooth, such as Bluefy.

## Safety

Every command goes through `src/core/guard.ts`, including those typed in the console. The app starts in "Read only". Writing needs the Expert level, a parked car, good battery voltage, a backup of the old value and a confirmation that works once. Module programming and security access are blocked at every level.

## MCP server

AI assistants can use Bord over MCP. Setup: https://obd.ionelul.com/guide/mcp

- `https://obd.ionelul.com/mcp`: trouble codes, sensors, command safety and dashboard links. No access to any car. Code in `src/mcp/worker.ts`.
- [`bord-mcp`](https://www.npmjs.com/package/bord-mcp) on npm: a local program that reads a car through a Wi-Fi or serial adapter. It cannot write. Code in `src/mcp/local.ts`.

```
claude mcp add --transport http bord https://obd.ionelul.com/mcp
claude mcp add bord-car -- npx -y bord-mcp --demo duster
```

## Development

```
npm install
npm run dev          # development server
npm test             # unit tests, including a mock ELM327 on nine protocols
npm run test:e2e     # build and Playwright tests on port 4327
npm run deploy       # build and publish to Cloudflare
```

To publish your own copy, change the domain in `wrangler.jsonc`, `scripts/guides.mjs`, `src/mcp/knowledge.ts` and `public/bridge.mjs`.

## Data and licenses

- The code is under the [MIT license](LICENSE). The data below keeps its own licenses.
- `public/data/profiles` and `public/data/profiles.json` are adapted from [OBDb](https://github.com/OBDb) and its contributors, converted to a compact format. They are under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), also in this repository.
- `public/data/dtc` and `public/data/dtc-titles.json` come from [OBDex](https://github.com/foerbsnavi/OBDex), CC0.
- `tests/fixtures/ddt-vectors.json` holds random values computed with ddt4all as a test reference. No ddt4all code or database is included.
- The Barlow, B612 and DSEG fonts are under the SIL Open Font License. Licenses of the bundled libraries are published in `/licenses.md` and `/licenses-mcp.md`.

ELM327, STN and car brand names belong to their owners. Bord is not affiliated with them.
