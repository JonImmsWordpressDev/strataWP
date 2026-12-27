---
'@stratawp/vite-plugin': minor
'@stratawp/cli': patch
---

Performance budgets in the build. Every production build now prints the gzip size of what the theme sends to the front end: the `main` entry's scripts, their CSS, and each block's front-end scripts and styles. The new `performance.budgets: { js, css, blocks }` option (bytes, gzip-compressed, off by default) sets limits for them. A size over its budget is a warning, and fails the build in CI unless `STRATAWP_BUDGETS=warn` is set. The basic, advanced and store templates set budgets about 10% above their current sizes.
