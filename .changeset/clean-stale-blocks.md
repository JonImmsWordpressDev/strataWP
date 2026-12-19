---
'@stratawp/vite-plugin': patch
'@stratawp/cli': patch
---

A block deleted from `src/blocks` no longer ships. The build now removes `dist/blocks/<name>` folders with no matching block, and rewrites `inc/blocks-generated.php` to an empty list when the last block is deleted (a theme that never had blocks still gets no file). `stratawp bundle` copies only the `dist/blocks` folders that `inc/blocks-generated.php` lists, so a stale `dist/` from an older build (for example with `--no-build`) cannot ship a deleted block either; a generated file in the old function format keeps every folder.
