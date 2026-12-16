# @stratawp/theme-review

## 1.0.0

### Major Changes

- f49b790: **Breaking:** Node.js 22.12 or later is required (`engines.node` is `>=22.12`). Node 18 and 20 are end of life, and `tar` 8, which fixes the path-traversal advisories in snapshots, needs Node 22.

  `pnpm audit --prod --audit-level high` now reports no high or critical advisories for `@stratawp/cli`, `@stratawp/sync` and `@stratawp/mcp`:

  - `@stratawp/sync` uses `tar` 8.
  - `@stratawp/explorer` is now an optional peer dependency of `@stratawp/cli`, loaded only when `stratawp explorer` runs, so the CLI no longer installs Express and Vite. Install it with `pnpm add -D @stratawp/explorer` to use the explorer; without it the command says how to install it.
  - `@stratawp/explorer` exports `ComponentDiscovery` on its own from `@stratawp/explorer/discovery`, without the dev server. Its Express and `ws` ranges move to patched versions.
  - `@stratawp/mcp` no longer depends on `@stratawp/testing` (Vitest, happy-dom, jsdom) or `@stratawp/explorer` at runtime: component discovery and the screenshot helper are bundled into the server at build time. It moves to `zod` 4 and `@modelcontextprotocol/sdk` 1.32. Tool input schemas no longer advertise `additionalProperties: false` (zod 4's JSON Schema output); unknown arguments are still stripped as before.
  - `@stratawp/cli` raises `minimatch` and `postcss` to patched versions.

### Minor Changes

- 2319904: New review rule THEME-015 checks the block comments in `templates/`, `parts/` and `patterns/` against core and theme block definitions: unknown or misspelled block names, attributes that are not valid JSON, values of the wrong type or outside an `enum`, and comments WordPress would keep as HTML are errors; attributes a block does not define are warnings; plugin blocks are reported as info and not checked. Core blocks come from a snapshot generated from the pinned `@wordpress/block-library` (10.2.1, WordPress 7.1), so the package keeps zero runtime dependencies; the report prints that version and includes it as `coreBlocks` in the JSON report and in the MCP `review_theme` result. Run `pnpm --filter @stratawp/theme-review blocks:snapshot` to refresh it after bumping the dev dependency. The templates' `home-content` pattern no longer repeats the button `url` in the block comment, where WordPress ignores it.

## 0.2.0

### Minor Changes

- 4dd58cf: The parity check now compares at a wider 1920px viewport, measures the header and footer groups, and reports blocks the editor marks invalid. Theme review adds THEME-014, which warns when block markup references a preset slug that theme.json does not define.

  The CLI theme templates gain styling parity between the editor and the front end: a shared base stylesheet, header and footer built from blocks, block CSS, a Dark section style, and fixes to the query and other patterns.

  The minimal template gets theme.json v3 typography and editor styles.

  The default deploy config now includes `styles/**`, so Dark section style files ship with a deploy.

  The vendored core in the templates adds the BlockStyles component and delivers the chosen font pairing through theme.json.

## 0.1.0

### Minor Changes

- bf392c0: Add `@stratawp/theme-review`, a theme checker that approximates the WordPress.org theme guidelines and detects whether a theme is block, classic, or hybrid. The CLI gains `stratawp theme:review`, and generated themes ship the checker with a `review` script. `pnpm ai:setup` records the detected theme type for agents.
