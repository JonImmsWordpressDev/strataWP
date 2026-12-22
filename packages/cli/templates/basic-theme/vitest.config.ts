import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Unit tests for blocks and components in __tests__ (the e2e/ folder holds Playwright specs).
// Block scripts compile JSX against React's automatic runtime (tsconfig's jsxImportSource),
// and so do the tests. @stratawp/testing/setup adds
// the jest-dom matchers and WordPress mocks its helpers expect; it is resolved from this file,
// so it always comes from the theme's own node_modules.
export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'react' },
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: [fileURLToPath(import.meta.resolve('@stratawp/testing/setup'))],
    include: ['__tests__/**/*.test.{ts,tsx}'],
  },
})
