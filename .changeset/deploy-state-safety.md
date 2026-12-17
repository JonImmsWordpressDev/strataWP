---
'@stratawp/cli': patch
---

`stratawp deploy` no longer skips files, uploads secrets or crashes on the documented config.

- **Per-project state.** The record of what was last deployed is now kept per theme folder and remote (`~/.stratawp/deployments/<environment>--<hash>.json`), not per environment name. Before, every project on a machine shared one record per environment name, so a second theme deploying to "production" compared against the first theme's files and could skip most of its own, including `vendor/stratawp/core`. The first deploy after updating uploads every file once.
- **Failed deploys are not a baseline.** A failed deploy is kept in the history but no longer becomes the record the next deploy compares against, so the next deploy uploads everything the failed one did not.
- **Secrets never deploy.** `.env` files, StrataWP's config and state files (`.stratawp-*.json`), `.stratawp-snapshots/`, `.stratawp-backups/`, SQL dumps and `auth.json` are refused at any depth, whatever the include patterns say.
- **A config without a `defaults` block works.** Missing `buildCommand`, `deployInclude` and `deployIgnore` now come from the defaults `deploy:setup` writes, instead of crashing (no `defaults` block) or uploading every file (a `defaults` block without `deployInclude`).
- **FTP and SFTP say they take no backup.** They created an empty folder that `deploy` reported as a backup; they now report no backup and say to redeploy an earlier commit to roll back.
