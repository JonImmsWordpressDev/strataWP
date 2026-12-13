---
'@stratawp/cli': patch
---

Fix flags that were silently ignored because handlers read kebab-case keys while commander passes camelCase ones. `sync:templates --dry-run` no longer writes to the remote database, `deploy --dry-run` no longer deploys after the prompt or takes a snapshot, `deploy --no-backup` skips the snapshot and the remote backup, `sync:db:pull/push --no-url-replace` now skips URL replacement, and `sync:templates --wp-path/--wp-cli` (and `sync:templates:list`) now take effect, with `--wp-cli` winning over `localWpCli`. Dry runs of `sync:db:pull` and `sync:db:push` no longer ask for confirmation.
