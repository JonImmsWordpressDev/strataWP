---
'@stratawp/cli': patch
'create-stratawp': patch
---

Scaffolded themes install with pnpm 11 and later. Every template, minimal included, ships a `pnpm-workspace.yaml` that approves the build scripts of `esbuild`, `sharp`, `@parcel/watcher` and `better-sqlite3` (which `@stratawp/cli` brings in) and declines the optional `ssh2` and `cpu-features` add-ons (`allowBuilds` for pnpm 11+, `onlyBuiltDependencies` for pnpm 10); without it pnpm 11+ fails the install with `ERR_PNPM_IGNORED_BUILDS`. Deploys and the default `.deployignore` leave the file out.
