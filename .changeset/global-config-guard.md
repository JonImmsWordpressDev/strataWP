---
'@stratawp/cli': patch
---

A theme with no `.stratawp-deploy.json` no longer silently uses another theme's environment from `~/.stratawp/deploy-config.json`. `deploy`, `rollback`, `sync:templates` and `bake:clear` refuse a global environment whose `remotePath` does not end in the theme's folder name, print the path they would have used and how to create a project config with `deploy:setup`, and exit 1. `--use-global-config` overrides.
