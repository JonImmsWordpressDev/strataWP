---
'@stratawp/cli': patch
---

The deployment agent skill in generated themes (`.ai/skills/deployment/SKILL.md`) now covers bake: `bake:plan` and `bake --dry-run` are safe to run, `bake:clear` changes the live site and needs the user's explicit ask, and bake answers (including `--accept-suggested`) are the user's to give.
