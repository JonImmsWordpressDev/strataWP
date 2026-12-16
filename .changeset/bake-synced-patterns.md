---
'@stratawp/cli': minor
'@stratawp/mcp': patch
---

`stratawp bake` now bakes synced patterns (`wp_block`) into `patterns/<slug>.php`, with a `Baked from: wp_block <id>` header. In the templates, parts and patterns it writes, a `<!-- wp:block {"ref":N} /-->` whose pattern the theme now holds becomes `<!-- wp:pattern {"slug":"<text domain>/<slug>"} /-->`. `--only patterns` selects them. `bake:clear` and `deploy` trash the synced pattern only when nothing else on the site still uses it, and they clear it after the templates that used it. `bake:plan` gives a reason for each synced pattern it can't bake, and the MCP `bake_plan` tool reports the new `pattern` items, `patterns` and `notBaked[].reason`.
