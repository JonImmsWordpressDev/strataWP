---
'@stratawp/cli': minor
---

New `stratawp critical --url <url> [--url ...]` command. Run it in a theme after `pnpm build`, against a local or staging site: it fetches each page, extracts the rules of the built stylesheet that the page uses with beasties, merges the pages in source order and writes the minified result to `dist/critical/critical.css`, which the core `CriticalCss` component inlines. `--dist` and `--out` change the build directory and output file. This replaces the repo-only `scripts/extract-critical.mjs`.
