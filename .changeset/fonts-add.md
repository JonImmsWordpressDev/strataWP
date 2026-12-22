---
'@stratawp/cli': minor
---

Add `stratawp fonts:add <family>`: self-host a Google Fonts family. It downloads the woff2 files into `assets/fonts/` with the names core's self-hosted Fonts mode looks for, saves the family's licence (OFL, Apache or UFL) next to them, and adds the family with `fontFace` entries to `theme.json`, or to the font family token when the theme has `tokens/`.
