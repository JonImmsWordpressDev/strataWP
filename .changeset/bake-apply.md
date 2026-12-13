---
'@stratawp/cli': minor
---

Add `stratawp bake <environment>`, which bakes Site Editor templates and template parts into the theme's `templates/` and `parts/` files. It decides each item (safe items with `--yes-to-safe`, suggestions with `--accept-suggested`, conflicts always by prompt), refuses to overwrite files with uncommitted changes unless `--force`, writes all files or none, records what it did in `.stratawp-bake.json`, and runs the theme review on the written files. `--dry-run` previews everything. It never writes to the site.
