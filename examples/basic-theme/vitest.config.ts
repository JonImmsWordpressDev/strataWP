import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Unit tests for blocks and components in __tests__ (the e2e/ folder holds Playwright specs).
// The build compiles JSX against @wordpress/element (tsconfig's jsxImportSource), which has no
// development runtime, so tests compile it against React instead. @stratawp/testing/setup adds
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
