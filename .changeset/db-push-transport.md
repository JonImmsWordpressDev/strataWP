---
'@stratawp/sync': minor
'@stratawp/cli': minor
---

`sync:db:push` no longer sends the database in plaintext. An environment with `ssh` is pushed over the verified SSH connection and loaded on the server with WP-CLI (`wp db query`), into the same staging tables and atomic swap, after a `wp db export` backup. A direct push to a host other than `localhost`, `127.0.0.1`, `::1` or a `socketPath` now requires verified TLS (`ssl: { ca, rejectUnauthorized }` in the environment's `database`); `"ssl": false` opts out with a warning on every push. The restore also refuses a `/*! ... */` comment holding a `;` and no longer enables `multipleStatements`.
