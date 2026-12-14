---
'@stratawp/cli': minor
'@stratawp/vite-plugin': minor
---

Add `stratawp bundle [--out <dir>] [--zip] [--no-build]`: builds the theme and copies only the files WordPress needs (no `src/`, `node_modules/`, tests, configs, dotfiles or `.map` files, plus `vendor/stratawp/core` with its Composer-free autoloader) into `<out>/<slug>/`, writes `bundle-manifest.json` with each file's SHA-256, and optionally zips it. `@stratawp/vite-plugin` no longer forces `build.sourcemap: true`, so production builds ship no source maps unless the theme sets `build.sourcemap`.
