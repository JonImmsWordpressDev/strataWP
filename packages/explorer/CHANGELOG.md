# @stratawp/explorer

## 0.8.0

### Minor Changes

- f49b790: **Breaking:** Node.js 22.12 or later is required (`engines.node` is `>=22.12`). Node 18 and 20 are end of life, and `tar` 8, which fixes the path-traversal advisories in snapshots, needs Node 22.

  `pnpm audit --prod --audit-level high` now reports no high or critical advisories for `@stratawp/cli`, `@stratawp/sync` and `@stratawp/mcp`:

  - `@stratawp/sync` uses `tar` 8.
  - `@stratawp/explorer` is now an optional peer dependency of `@stratawp/cli`, loaded only when `stratawp explorer` runs, so the CLI no longer installs Express and Vite. Install it with `pnpm add -D @stratawp/explorer` to use the explorer; without it the command says how to install it.
  - `@stratawp/explorer` exports `ComponentDiscovery` on its own from `@stratawp/explorer/discovery`, without the dev server. Its Express and `ws` ranges move to patched versions.
  - `@stratawp/mcp` no longer depends on `@stratawp/testing` (Vitest, happy-dom, jsdom) or `@stratawp/explorer` at runtime: component discovery and the screenshot helper are bundled into the server at build time. It moves to `zod` 4 and `@modelcontextprotocol/sdk` 1.32. Tool input schemas no longer advertise `additionalProperties: false` (zod 4's JSON Schema output); unknown arguments are still stripped as before.
  - `@stratawp/cli` raises `minimatch` and `postcss` to patched versions.

- 49d7385: Explorer is now described as what it is, a browser for a theme's blocks, components, patterns, templates and parts. The placeholder preview pane (viewport buttons, attribute inputs and "preview will be rendered here" text) is removed, and so is the `stratawp storybook` alias: run `stratawp explorer` instead.
