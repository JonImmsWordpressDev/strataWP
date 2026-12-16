---
'@stratawp/theme-review': minor
'@stratawp/mcp': minor
'@stratawp/cli': patch
'create-stratawp': patch
---

New review rule THEME-015 checks the block comments in `templates/`, `parts/` and `patterns/` against core and theme block definitions: unknown or misspelled block names, attributes that are not valid JSON, values of the wrong type or outside an `enum`, and comments WordPress would keep as HTML are errors; attributes a block does not define are warnings; plugin blocks are reported as info and not checked. Core blocks come from a snapshot generated from the pinned `@wordpress/block-library` (10.2.1, WordPress 7.1), so the package keeps zero runtime dependencies; the report prints that version and includes it as `coreBlocks` in the JSON report and in the MCP `review_theme` result. Run `pnpm --filter @stratawp/theme-review blocks:snapshot` to refresh it after bumping the dev dependency. The templates' `home-content` pattern no longer repeats the button `url` in the block comment, where WordPress ignores it.
