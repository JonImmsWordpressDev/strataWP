import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    vitest: 'src/vitest.ts',
    setup: 'src/setup.ts',
    playwright: 'src/playwright.ts',
    config: 'src/config.ts',
    'global-setup': 'src/global-setup.ts',
    parity: 'src/parity/index.ts',
    'parity-global-setup': 'src/parity-global-setup.ts',
    'parity-global-teardown': 'src/parity-global-teardown.ts',
    screenshots: 'src/screenshots.ts',
    'screenshots-cli': 'src/screenshots-cli.ts',
  },
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: [
    'react',
    'react-dom',
    '@wordpress/*',
    '@playwright/test',
    'playwright',
    'playwright-core',
    '@axe-core/playwright',
  ],
})
