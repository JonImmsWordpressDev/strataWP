# @stratawp/mcp

## 1.1.3

### Patch Changes

- c42797e: `template:new` and the MCP `scaffold_template` tool write templates that are ready to use: one `h1`, a target for the skip link, and header and footer parts that keep working when the theme folder is renamed. A template that editors choose is added to `customTemplates` in `theme.json`. `part:new --type header` no longer adds a second `h1`, and `block:new opening-hours` titles the block "Opening Hours".
- Updated dependencies [1052f47]
- Updated dependencies [6d62fc2]
- Updated dependencies [6d62fc2]
- Updated dependencies [c42797e]
- Updated dependencies [c42797e]
- Updated dependencies [9edf505]
- Updated dependencies [c42797e]
- Updated dependencies [c42797e]
  - @stratawp/cli@3.2.2

## 1.1.2

### Patch Changes

- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
  - @stratawp/cli@3.2.1

## 1.1.1

### Patch Changes

- Updated dependencies [98935c1]
- Updated dependencies [8903725]
- Updated dependencies [aa46b24]
- Updated dependencies [79ee54c]
- Updated dependencies [21f7b31]
- Updated dependencies [e50f4a1]
- Updated dependencies [43a8345]
  - @stratawp/cli@3.2.0

## 1.1.0

### Minor Changes

- b207e0d: `stratawp bake:plan` now lists every unsynced pattern it will not bake, with what to do instead ("unsynced pattern: copy it into patterns/ by hand, or make it synced"), in the text and JSON output, the plan PR comment and the MCP `bake_plan` tool (`notBaked` entries with `kind: "unsynced-pattern"`). Before, unsynced patterns were skipped without a word, so they looked baked.
- c0d21b9: New `stratawp pattern:new <name>` command: writes `patterns/<slug>.php` with a pattern header (Title, Slug `<text domain>/<slug>`, Categories, optional Block Types and `Inserter: no`) and starter markup in native blocks, with every string translated through `esc_html_e()` in the theme's text domain. Options: `--category`, `--block-types`, `--inserter false` and `--force` (it refuses to overwrite an existing pattern without it). The MCP server gets a matching `scaffold_pattern` tool.

### Patch Changes

- Updated dependencies [a4ff193]
- Updated dependencies [b207e0d]
- Updated dependencies [c122aad]
- Updated dependencies [61e5177]
- Updated dependencies [5832b77]
- Updated dependencies [0cdb9b6]
- Updated dependencies [f8fc307]
- Updated dependencies [d9d7177]
- Updated dependencies [05f2b63]
- Updated dependencies [eac5250]
- Updated dependencies [b5b1c8d]
- Updated dependencies [c0d21b9]
- Updated dependencies [db6c424]
- Updated dependencies [ade620e]
- Updated dependencies [7309f74]
  - @stratawp/cli@3.1.0

## 1.0.3

### Patch Changes

- Updated dependencies [dd6660e]
  - @stratawp/cli@3.0.3

## 1.0.2

### Patch Changes

- Updated dependencies [51c7338]
- Updated dependencies [d5638a0]
- Updated dependencies [642d893]
- Updated dependencies [2672319]
  - @stratawp/cli@3.0.2

## 1.0.1

### Patch Changes

- Updated dependencies [863fb10]
- Updated dependencies [b0252d3]
- Updated dependencies [41312d5]
- Updated dependencies [7994960]
- Updated dependencies [f335855]
- Updated dependencies [c0eec7d]
- Updated dependencies [5f3448a]
  - @stratawp/cli@3.0.1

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

- c550631: Scaffold tools refuse a `targetDir` outside the workspace root (`STRATAWP_MCP_ROOT`, or the server's working directory) and refuse to overwrite existing files unless `force: true` is passed. `bake_plan` only runs a `wpCli` of exactly `wp`, or a command listed in `STRATAWP_MCP_ALLOWED_WP_CLI`.
- 2319904: New review rule THEME-015 checks the block comments in `templates/`, `parts/` and `patterns/` against core and theme block definitions: unknown or misspelled block names, attributes that are not valid JSON, values of the wrong type or outside an `enum`, and comments WordPress would keep as HTML are errors; attributes a block does not define are warnings; plugin blocks are reported as info and not checked. Core blocks come from a snapshot generated from the pinned `@wordpress/block-library` (10.2.1, WordPress 7.1), so the package keeps zero runtime dependencies; the report prints that version and includes it as `coreBlocks` in the JSON report and in the MCP `review_theme` result. Run `pnpm --filter @stratawp/theme-review blocks:snapshot` to refresh it after bumping the dev dependency. The templates' `home-content` pattern no longer repeats the button `url` in the block comment, where WordPress ignores it.

### Patch Changes

- 2960bb0: `stratawp bake` now bakes synced patterns (`wp_block`) into `patterns/<slug>.php`, with a `Baked from: wp_block <id>` header. In the templates, parts and patterns it writes, a `<!-- wp:block {"ref":N} /-->` whose pattern the theme now holds becomes `<!-- wp:pattern {"slug":"<text domain>/<slug>"} /-->`. `--only patterns` selects them. `bake:clear` and `deploy` trash the synced pattern only when nothing else on the site still uses it, and they clear it after the templates that used it. `bake:plan` gives a reason for each synced pattern it can't bake, and the MCP `bake_plan` tool reports the new `pattern` items, `patterns` and `notBaked[].reason`.
- `@stratawp/mcp` is published to npm for the first time (it was private). Run it with `npx @stratawp/mcp` or install it and run `stratawp-mcp`.
- Updated dependencies [bc20b1d]
- Updated dependencies [d0f498f]
- Updated dependencies [53042a0]
- Updated dependencies [2960bb0]
- Updated dependencies [5b3e189]
- Updated dependencies [6cc30a8]
- Updated dependencies [fc7137a]
- Updated dependencies
- Updated dependencies [0c7e8f1]
- Updated dependencies [6cf0286]
- Updated dependencies [b484f00]
- Updated dependencies [fd12444]
- Updated dependencies [caf0477]
- Updated dependencies [f0e637c]
- Updated dependencies [51d7f1a]
- Updated dependencies [adfd158]
- Updated dependencies [7173095]
- Updated dependencies [6fe694c]
- Updated dependencies [e65c202]
- Updated dependencies [c11ff2e]
- Updated dependencies [f49b790]
- Updated dependencies [1dfbe97]
- Updated dependencies [7250e84]
- Updated dependencies [5e35e48]
- Updated dependencies [3e4318d]
- Updated dependencies [c9caa47]
- Updated dependencies [aad982d]
- Updated dependencies [287bcc6]
- Updated dependencies [1808f5a]
- Updated dependencies [0755bfd]
- Updated dependencies [2319904]
- Updated dependencies [f5989c6]
- Updated dependencies [5be9fe7]
- Updated dependencies [96f9a13]
  - @stratawp/cli@3.0.0
  - @stratawp/theme-review@1.0.0

## 0.1.11

### Patch Changes

- Updated dependencies [ec55014]
- Updated dependencies [b82d016]
- Updated dependencies [541d550]
- Updated dependencies [6d5f2cf]
- Updated dependencies [68f0d6a]
- Updated dependencies [d0f3874]
- Updated dependencies [3ae861e]
- Updated dependencies [9dc5716]
- Updated dependencies [12b350b]
- Updated dependencies [45e5936]
- Updated dependencies [4dd58cf]
- Updated dependencies [4dbc46b]
- Updated dependencies [c90e1c0]
- Updated dependencies [91c01b5]
- Updated dependencies [019234d]
- Updated dependencies [d198455]
  - @stratawp/cli@2.5.0
  - @stratawp/testing@0.4.0
  - @stratawp/theme-review@0.2.0

## 0.1.10

### Patch Changes

- Updated dependencies [dd36d3d]
- Updated dependencies [718a510]
  - @stratawp/cli@2.4.2

## 0.1.9

### Patch Changes

- Updated dependencies [8889e8a]
  - @stratawp/cli@2.4.1

## 0.1.8

### Patch Changes

- Updated dependencies [0a5b59c]
  - @stratawp/cli@2.4.0

## 0.1.7

### Patch Changes

- Updated dependencies [bf392c0]
- Updated dependencies [b77730d]
  - @stratawp/theme-review@0.1.0
  - @stratawp/cli@2.3.0
  - @stratawp/testing@0.3.0

## 0.1.6

### Patch Changes

- Updated dependencies [9754d46]
  - @stratawp/cli@2.2.0

## 0.1.5

### Patch Changes

- Updated dependencies [3651be2]
  - @stratawp/cli@2.1.1

## 0.1.4

### Patch Changes

- Updated dependencies [c959673]
  - @stratawp/cli@2.1.0

## 0.1.3

### Patch Changes

- Updated dependencies
  - @stratawp/cli@2.0.4

## 0.1.2

### Patch Changes

- Updated dependencies
  - @stratawp/cli@2.0.3

## 0.1.1

### Patch Changes

- Updated dependencies
  - @stratawp/cli@2.0.2
