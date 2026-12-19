---
'@stratawp/cli': minor
'@stratawp/mcp': minor
---

New `stratawp pattern:new <name>` command: writes `patterns/<slug>.php` with a pattern header (Title, Slug `<text domain>/<slug>`, Categories, optional Block Types and `Inserter: no`) and starter markup in native blocks, with every string translated through `esc_html_e()` in the theme's text domain. Options: `--category`, `--block-types`, `--inserter false` and `--force` (it refuses to overwrite an existing pattern without it). The MCP server gets a matching `scaffold_pattern` tool.
