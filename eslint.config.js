import js from '@eslint/js'
import globals from 'globals'
import hooks from 'eslint-plugin-react-hooks'
import ts from 'typescript-eslint'

export default ts.config(
  { ignores: ['dist', '.cache', 'public/data', 'playwright-report', 'test-results', '.wrangler', 'packages/mcp/*.mjs'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ['src/**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks }, rules: hooks.configs['recommended-latest']?.rules ?? hooks.configs.recommended.rules, languageOptions: { globals: globals.browser } },
  { files: ['scripts/**', 'public/*.mjs', '*.js'], languageOptions: { globals: globals.node } },
  { files: ['scripts/sw.js'], languageOptions: { globals: globals.serviceworker } },
)
