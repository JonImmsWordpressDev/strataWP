---
'@stratawp/cli': minor
'@stratawp/sync': minor
---

`sync:db:push` can no longer leave a remote database half-written or unbacked-up.

- **Backup first:** the remote database is backed up to `.stratawp-snapshots/` before anything is written. If the backup fails, the push stops with nothing changed.
- **Atomic restore:** every table loads into a staging copy, and the copies are swapped in with one `RENAME TABLE`. Before, each table was dropped and refilled in place, so a failure midway left the remote half-restored. If anything fails before the swap, the staging copies are dropped and the remote is unchanged. `sync:db:pull` restores locally the same way.
- **Confirmation:** every push asks first, not only pushes to an environment named `production`. `--force` skips the question. An environment with `"protected": true` must have its name typed, and `--force` cannot skip that.
- **Exit codes:** push and pull exit with code 1 when they do not complete. Before, failures exited 0.

`@stratawp/sync`: `DatabaseRestorer.restoreFromSQL()` takes `atomic: true` and now returns `{ statements, leftoverTables }`. `createBackup()` takes an optional label.
