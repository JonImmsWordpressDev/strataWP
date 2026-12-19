---
'@stratawp/cli': patch
---

`stratawp update` now moves each `@stratawp/*` package to the latest version on npm, including across 0.x minors and majors, by rewriting its range in `package.json` (`pnpm add <pkg>@^<latest>`, in the section it was in). Before, it ran `pnpm update`, which stays inside a caret range, so a theme on `^0.6.0` never got 0.7 while the command reported success. It now prints each package's installed version before and after, and exits 1 when the install fails or a package did not reach the version it reported. `--check` shows the installed version, not the range, and `workspace:`, `file:` and git dependencies are left alone.
