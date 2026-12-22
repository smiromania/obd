import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', assetsInlineLimit: 0, license: { fileName: 'licenses.md' } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
})
