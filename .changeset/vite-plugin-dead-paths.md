---
'@stratawp/vite-plugin': minor
'@stratawp/cli': minor
---

Remove the vite-plugin's dead custom manifest and its broken critical CSS extractor, and load Tailwind with `import()`. The `manifest` and `performance.criticalCSS` options are deprecated and ignored (`criticalCSS` prints a warning). The Tailwind integration now resolves Tailwind 4's `@tailwindcss/postcss` (or Tailwind 3's `tailwindcss` plus `autoprefixer`) from the theme, and steps aside when the theme has its own PostCSS config. `stratawp design-system:setup tailwind` installs a pinned Tailwind 4 and writes `postcss.config.mjs`.
