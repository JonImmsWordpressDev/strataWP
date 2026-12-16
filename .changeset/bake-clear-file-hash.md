---
'@stratawp/cli': patch
---

`bake:clear` and the `deploy` clear step now skip a template or part whose theme file changed since the bake, and keep it queued. The file is compared with the hash `bake` recorded in `.stratawp-bake.json`; run `bake` again to record the new file.
