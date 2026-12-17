---
'@stratawp/cli': patch
---

`stratawp block:new <name>` no longer overwrites a block that already exists. When `src/blocks/<slug>` is there it writes nothing and exits with code 1; pass `--force` to replace the block.
