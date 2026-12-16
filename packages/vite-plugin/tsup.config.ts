import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  external: ['vite', 'tailwindcss', 'autoprefixer', 'critical', '@unocss/vite', 'unocss'],
  // The token generator ships inside this package, so themes do not install the CLI.
  noExternal: ['@stratawp/cli'],
})
