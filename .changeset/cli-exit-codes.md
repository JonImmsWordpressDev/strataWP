---
'@stratawp/cli': patch
---

`stratawp build --analyze` lists the files in `dist/` by size. `sync:templates` exits 1 whenever it could not sync, and refuses `--all` together with `--template`. `stratawp doctor` and `bake:plan` exit at once when WP-CLI is not installed, instead of after 15 seconds and two minutes. The generated `.env.example` uses the `STRATAWP_DEPLOY_PRODUCTION_` names that `deploy:setup` saves.
