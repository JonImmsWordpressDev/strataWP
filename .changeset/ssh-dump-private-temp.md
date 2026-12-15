---
'@stratawp/sync': patch
---

`SSHDatabaseDumper` (used by `stratawp sync:db:pull` over SSH) now exports to a private `mktemp` file in the remote user's home directory (mode 0600) instead of a predictable file in `/tmp`, and removes it even when the export or download fails. The WordPress path, the dump file and the `--tables` / `--exclude_tables` values are shell-quoted, and table names that are not plain MySQL identifiers are rejected before anything runs.
