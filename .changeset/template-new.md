---
'@stratawp/cli': patch
'@stratawp/mcp': patch
---

`template:new` and the MCP `scaffold_template` tool write templates that are ready to use: one `h1`, a target for the skip link, and header and footer parts that keep working when the theme folder is renamed. A template that editors choose is added to `customTemplates` in `theme.json`. `part:new --type header` no longer adds a second `h1`, and `block:new opening-hours` titles the block "Opening Hours".
