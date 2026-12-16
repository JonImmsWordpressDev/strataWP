import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    create: 'src/create.ts',
    'generators/index': 'src/generators/index.ts',
    'bake/index': 'src/bake/index.ts',
    'tokens/index': 'src/tokens/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  shims: true,
  banner: {
    js: '#!/usr/bin/env node',
  },
})
