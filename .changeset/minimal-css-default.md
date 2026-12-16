---
'@stratawp/cli': patch
'@stratawp/vite-plugin': patch
---

`create-stratawp --template minimal` now sets up the CSS framework it scaffolds for: with `--css unocss` (the default) it adds `unocss` and `@unocss/vite`, `uno.config.ts`, the `UnoCSS()` Vite plugin and `import 'virtual:uno.css'`; with `--css tailwind` it adds Tailwind 4, `tailwind.config.js`, `postcss.config.mjs` and `src/css/design-system.css`. A fresh minimal theme no longer warns "Run: stratawp design-system:setup" on every dev run. Its `@wordpress/*` dependencies move to the current majors. `stratawp design-system:setup unocss` now imports `strataWPUnoPreset` from `@stratawp/vite-plugin` (the old `integrations/unocss-preset` path was not exported), and the UnoCSS preset no longer lists RegExp safelist entries, which made UnoCSS builds fail with `s.trim is not a function`.
