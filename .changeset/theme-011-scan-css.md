---
'@stratawp/theme-review': minor
'@stratawp/cli': patch
---

THEME-011 now reads stylesheets (`.css`, `.scss`, `.sass`, `.less`) and warns about a remote `@import` or a remote `url()`, such as a Google Fonts import or a font file on another host. Comments, `data:` URLs, `@namespace` URLs and local paths are not flagged. The theme-review skill in scaffolded themes describes the wider rule.
