# @stratawp/sync

## 1.1.0

### Minor Changes

- 4600f50: Compare the theme files in two snapshots with `SnapshotManager.getThemeFileHashes()` and `DiffEngine.compareFileHashes()`.

## 1.0.1

### Patch Changes

- c0eec7d: Cleaner scaffold defaults.

  - **Pinned CLI.** Themes created with `create-stratawp` have `@stratawp/cli` in their dev dependencies at the exact version that created them, so `pnpm stratawp` (and `npx stratawp`) runs the same CLI on every machine and in CI. The README and getting-started guide no longer tell you to install it globally.
  - **No stale build files.** A Vite build removes the hashed files in `dist/js`, `dist/css` and `dist/fonts` that it no longer emits, so `stratawp bundle` stops shipping every earlier build. `dist/blocks`, images, icons, `dist/hot` and unhashed files are untouched.
  - **Valid block names.** `block:new` (and the MCP block tool) refuse a name or namespace WordPress would silently skip, and `block:new` takes the namespace from the theme's `Text Domain`, then its package name without an npm scope, then its folder name. A scoped package name (`@acme/theme`) no longer produces an invalid block namespace.
  - **`@stratawp/sync` drops five dependencies it never used**, including the native `better-sqlite3` every theme installed through the CLI, and `chalk`, `ora`, `php-serialize` and `ssh2`.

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

- 7250e84: `sync:db:push` can no longer leave a remote database half-written or unbacked-up.

  - **Backup first:** the remote database is backed up to `.stratawp-snapshots/` before anything is written. If the backup fails, the push stops with nothing changed.
  - **Atomic restore:** every table loads into a staging copy, and the copies are swapped in with one `RENAME TABLE`. Before, each table was dropped and refilled in place, so a failure midway left the remote half-restored. If anything fails before the swap, the staging copies are dropped and the remote is unchanged. `sync:db:pull` restores locally the same way.
  - **Confirmation:** every push asks first, not only pushes to an environment named `production`. `--force` skips the question. An environment with `"protected": true` must have its name typed, and `--force` cannot skip that.
  - **Exit codes:** push and pull exit with code 1 when they do not complete. Before, failures exited 0.

  `@stratawp/sync`: `DatabaseRestorer.restoreFromSQL()` takes `atomic: true` and now returns `{ statements, leftoverTables }`. `createBackup()` takes an optional label.

- 3e4318d: SSH and SFTP connections now verify the server's host key against `~/.ssh/known_hosts`, the way OpenSSH does. Before this, `deploy`, `deploy:test`, `sync:templates`, bake over SSH and `sync:db:pull` accepted any host key, and rsync ran with `StrictHostKeyChecking=no`, so a man-in-the-middle could take the deploy credentials and the upload.

  **Unknown hosts are now refused** with the key's SHA256 fingerprint and the command to trust it. `deploy:setup` shows the fingerprint and offers to add the key. A host whose key has changed is always refused. To record new hosts on first connect instead, set `"hostKeyChecking": "accept-new"` on the environment; set `"knownHostsPath"` to use another known_hosts file. rsync now runs with `StrictHostKeyChecking=yes` (or `accept-new`).

  `@stratawp/sync` exports the verifier: `verifyHostKey`, `createHostVerifier`, `trustHostKey`, `fingerprintSha256` and `HostKeyError`.

- 7fa9bd7: `sync:db:push` no longer sends the database in plaintext. An environment with `ssh` is pushed over the verified SSH connection and loaded on the server with WP-CLI (`wp db query`), into the same staging tables and atomic swap, after a `wp db export` backup. A direct push to a host other than `localhost`, `127.0.0.1`, `::1` or a `socketPath` now requires verified TLS (`ssl: { ca, rejectUnauthorized }` in the environment's `database`); `"ssl": false` opts out with a warning on every push. The restore also refuses a `/*! ... */` comment holding a `;` and no longer enables `multipleStatements`.

### Patch Changes

- 9452bef: `SSHDatabaseDumper` (used by `stratawp sync:db:pull` over SSH) now exports to a private `mktemp` file in the remote user's home directory (mode 0600) instead of a predictable file in `/tmp`, and removes it even when the export or download fails. The WordPress path, the dump file and the `--tables` / `--exclude_tables` values are shell-quoted, and table names that are not plain MySQL identifiers are rejected before anything runs.

## 0.1.3

### Patch Changes

- dc3b52e: Database dumps now write BINARY, VARBINARY and BLOB columns as hex literals (for example `X'ffffc0a8010a'`) instead of decoding the bytes as UTF-8 text, so binary data such as Wordfence's stored IP addresses survives `sync:db:pull`, `sync:db:push` and pre-restore backups unchanged.
- 8e1d35c: Database restores now skip `--`, `#` and plain `/* */` comments when splitting a dump into statements, so the trailing `-- Dump completed on ...` line of a `wp db export` file is no longer sent as a query, and an apostrophe inside a comment can no longer swallow the statements after it. `/*!` versioned comments and `/*+` optimizer hints are kept.

## 0.1.2

### Patch Changes

- 14e6129: Snapshots now keep `src` directories below the theme root, such as `vendor/stratawp/core/src`, and skip only the theme's own `src` and `e2e`.
- 207404a: Database dumps now write DATE, DATETIME and TIMESTAMP columns as the stored text (for example `2026-11-27 10:30:00`, and WordPress zero dates as `0000-00-00 00:00:00`) instead of JavaScript date strings that MySQL rejects, so `sync:db:push` and pre-restore backups import cleanly.
- d1cdfdf: URL replacement in synced databases now keeps PHP serialized lengths correct for values that contain an apostrophe or a backslash.
- 40d4488: Database restore no longer splits a statement inside a string literal when an earlier value ends in an escaped backslash (for example a Windows upload path), which made `sync:db:push` and `sync:db:pull` abort with a syntax error.
- 3bb469c: URL replacement in synced databases now finds URLs inside PHP serialized strings that contain double quotes (HTML in widgets, block and theme options), and fixes lengths in serialized data stored inside a string.
- afef176: Upgrade tar to 7.5 and mysql2 to 3.23 to pick up fixes for published security advisories (tar extraction path traversal and parse denial of service, mysql2 auth-plugin downgrade that could leak the database password).

## 0.1.1

### Patch Changes

- Republish `@stratawp/sync` as 0.1.1 — 0.1.0 was burned by an earlier unpublish and npm forbids reusing it, which left `@stratawp/cli@2.0.2`'s exact pin unresolvable. Internal workspace pins now publish as caret ranges (`workspace:^`) so a single republished dependency no longer forces a lockstep chain.
