---
'@stratawp/theme-review': minor
---

THEME-011 now reads stylesheets too. A remote `@import` in a `.css`, `.scss`, `.sass` or `.less` file (`@import url('https://…')`, `@import "https://…"` or a protocol-relative URL) is reported as a warning with its file and line. Commented-out imports are ignored. Other remote `url()` values in a stylesheet are still not checked.
