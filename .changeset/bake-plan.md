---
'@stratawp/cli': minor
---

Add `stratawp bake:plan <environment>`, a read-only command that reads a site's Site Editor templates, template parts and Global Styles and reports how they differ from the theme files. It accepts `--only`, `--json` and `--theme`. Deploy environments gain a `local` type (a `wpCli` command and an optional `wpPath`) for reading a local site, and the bake building blocks are exported from `@stratawp/cli/bake`.
