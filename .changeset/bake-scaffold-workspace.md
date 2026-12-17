---
'@stratawp/cli': patch
---

`stratawp bake`, `bake:plan` and `bake:clear` work in themes scaffolded by `create-stratawp` 3.0.0 again. Those themes ship a `pnpm-workspace.yaml` for pnpm's build settings, and bake refused any folder with one as "a monorepo root". Now only a `pnpm-workspace.yaml` whose `packages` list names folders other than the theme itself (`.`) counts as a monorepo root.
