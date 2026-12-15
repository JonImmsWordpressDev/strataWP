---
'@stratawp/cli': minor
---

Remove create and CLI options that did nothing. `create-stratawp` asks the CSS framework question only for the minimal template and no longer offers Panda; `--css` with another template is an error. The TypeScript and testing questions and the `--typescript`, `--no-typescript`, `--testing` and `--no-testing` flags are gone. The placeholder `stratawp test` command is removed, `stratawp dev` no longer claims to type-check in the background, and the `--host` short flag of `dev`, `explorer` and `storybook` is now `-H`, so `-h` shows help.
