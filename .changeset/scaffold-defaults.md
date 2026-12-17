---
'@stratawp/cli': patch
'@stratawp/vite-plugin': patch
'@stratawp/sync': patch
---

Cleaner scaffold defaults.

- **Pinned CLI.** Themes created with `create-stratawp` have `@stratawp/cli` in their dev dependencies at the exact version that created them, so `pnpm stratawp` (and `npx stratawp`) runs the same CLI on every machine and in CI. The README and getting-started guide no longer tell you to install it globally.
- **No stale build files.** A Vite build removes the hashed files in `dist/js`, `dist/css` and `dist/fonts` that it no longer emits, so `stratawp bundle` stops shipping every earlier build. `dist/blocks`, images, icons, `dist/hot` and unhashed files are untouched.
- **Valid block names.** `block:new` (and the MCP block tool) refuse a name or namespace WordPress would silently skip, and `block:new` takes the namespace from the theme's `Text Domain`, then its package name without an npm scope, then its folder name. A scoped package name (`@acme/theme`) no longer produces an invalid block namespace.
- **`@stratawp/sync` drops five dependencies it never used**, including the native `better-sqlite3` every theme installed through the CLI, and `chalk`, `ora`, `php-serialize` and `ssh2`.
