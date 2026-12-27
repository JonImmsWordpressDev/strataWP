---
'@stratawp/mcp': minor
---

The `scaffold_block` tool now makes every block variant `stratawp block:new` makes: `js`, `static`, `interactive`, `viewScript`, and `phpOnly` with `attributes`. An invalid combination returns the generator's message as a tool error and writes nothing. Its description no longer says static blocks do not exist.
