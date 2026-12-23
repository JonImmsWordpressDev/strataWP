---
'@stratawp/cli': patch
---

`design-system:setup` really updates `vite.config.ts` (it said it did, but left `designSystem` out), and says what to add when it cannot. UnoCSS now reads classes from templates, parts, patterns and PHP, and the next steps name `virtual:uno.css`.
