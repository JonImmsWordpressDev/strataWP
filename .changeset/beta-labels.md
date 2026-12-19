---
'@stratawp/cli': minor
'create-stratawp': minor
---

`bake`, `deploy` (with `deploy:*` and `rollback`) and `sync` are now labelled beta: their `--help` descriptions start with `[beta]`, and each prints one line on stderr the first time it runs in a theme, saying it is beta and where to report problems (remembered in the theme's `.stratawp/beta-notices.json`; scaffolded themes ignore `.stratawp/` in git). `create-stratawp` labels the headless site type beta and prints the same line for it. The README has a new Stability section.
