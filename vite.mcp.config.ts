import { defineConfig } from 'vite'

// One file with everything inside, so people download it and run it with Node.
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: 'src/mcp/local.ts', outDir: 'dist', emptyOutDir: false, target: 'node20', license: { fileName: 'licenses-mcp.md' }, rollupOptions: { output: { entryFileNames: 'bord-mcp.mjs', format: 'es' } } },
})
