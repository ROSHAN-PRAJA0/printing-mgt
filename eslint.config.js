import tseslint from 'typescript-eslint'
import globals from 'globals'
export default [
  { ignores: ['dist', 'node_modules', 'playwright-report', 'test-results', '.npm-cache', '.playwright-browsers', '.agents'] },
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
]
