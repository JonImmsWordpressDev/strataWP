import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { strataWP } from '@stratawp/vite-plugin'

export default defineConfig({
  plugins: [
    react(),
    strataWP({
      blocks: {
        dir: 'src/blocks',
        autoRegister: true,
        namespace: 'strata-basic',
        exportTypes: true,
      },
      phpHmr: {
        enabled: true,
        watch: ['**/*.php', 'theme.json', 'templates/**/*', 'parts/**/*'],
      },
      // Front-end size limits in bytes, gzip-compressed: the main entry's scripts, its
      // CSS, and each block's front-end files. The build prints the sizes and, in CI,
      // fails when one is over its limit. Raise them as the theme grows.
      performance: {
        budgets: { js: 1000, css: 1150, blocks: 550 },
      },
      // tokens/*.json (W3C DTCG) generate theme.json's palette, gradients, shadows, font
      // sizes, font families and spacing sizes; the build also writes dist/tokens.json and tokens.css.
      tokens: { source: true },
    }),
  ],

  build: {
    rollupOptions: {
      input: {
        main: './src/js/main.ts',
        editor: './src/js/editor.ts',
      },
    },
  },

  server: {
    port: 3000,
    strictPort: true,
    // Only this machine can reach the dev server. To reach it from another
    // device or a container, set host: '0.0.0.0' (or run `pnpm dev --host`).
    host: 'localhost',
    hmr: {
      host: 'localhost',
      protocol: 'ws',
    },
  },
})
