// Fills packages/mcp with the built program, ready for npm publish.
import fs from 'node:fs'
import { build } from 'vite'

await build({ configFile: 'vite.mcp.config.ts', logLevel: 'error', build: { outDir: 'packages/mcp' } })
fs.copyFileSync('LICENSE', 'packages/mcp/LICENSE')
fs.chmodSync('packages/mcp/bord-mcp.mjs', 0o755)
