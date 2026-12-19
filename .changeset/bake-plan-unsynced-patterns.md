---
'@stratawp/cli': minor
'@stratawp/mcp': minor
---

`stratawp bake:plan` now lists every unsynced pattern it will not bake, with what to do instead ("unsynced pattern: copy it into patterns/ by hand, or make it synced"), in the text and JSON output, the plan PR comment and the MCP `bake_plan` tool (`notBaked` entries with `kind: "unsynced-pattern"`). Before, unsynced patterns were skipped without a word, so they looked baked.
