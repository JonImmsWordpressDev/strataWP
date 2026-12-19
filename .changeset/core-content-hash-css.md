---
'@stratawp/cli': patch
---

Core: stylesheets are versioned by their contents instead of their modification time, so an unchanged file keeps its URL after a rebuild and browsers keep their cached copy. Each stylesheet in a manifest entry's `css` list now gets its own version (before, it borrowed the entry script's), and the same applies to the icon font stylesheet and the per-block core CSS in `assets/css/blocks/core/`. The version is the first 12 hex characters of the file's SHA-256, from the new `StrataWP\AssetVersion::of()`.
