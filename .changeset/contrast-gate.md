---
'@stratawp/cli': minor
'@stratawp/vite-plugin': minor
---

Contrast below WCAG AA now fails CI builds and `stratawp bundle` for themes with `tokens/`. The check also covers the pairs theme.json `styles` implies (root text on background, and element text such as links, buttons and headings on their background), and composites translucent colors instead of skipping them. Set `STRATAWP_CONTRAST=warn` to report failures as warnings.
