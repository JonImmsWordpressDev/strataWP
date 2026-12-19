---
'@stratawp/cli': patch
---

`stratawp deploy:test` now exits 1 when the connection fails, throws, or the environment does not exist, so scripts and CI can rely on it. `deploy`, `deploy:test`, `rollback`, `sync:templates` and `sync:templates:list` stop before connecting (or building) when a `${VAR}` reference in the environment is not set in the environment or `.env`, name every unresolved variable, and exit 1, instead of sending the reference itself as the password or passphrase.
