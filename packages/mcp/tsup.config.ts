import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    snapshot: 'src/snapshot.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  shims: true,
  banner: {
    js: '#!/usr/bin/env node',
  },
  // Only StrataWP's own code is bundled. Playwright (screenshots) and chokidar
  // (ComponentDiscovery.watch, which the server never calls) load on demand.
  external: ['@modelcontextprotocol/sdk', '@playwright/test', 'chokidar'],
  // Bundled at build time, so installing the server does not pull in the
  // explorer's dev server (Express, Vite) or the testing package's test runners.
  noExternal: ['@stratawp/explorer', '@stratawp/testing'],
})
