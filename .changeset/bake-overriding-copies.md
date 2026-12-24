---
'@stratawp/cli': patch
---

`bake:plan` now lists templates, parts and Global Styles that match the theme but still have a copy on the site, because that copy hides later edits to the file. `bake` offers to queue those copies for clearing, and `--yes-to-safe` queues them without asking. A copy that comes back after it was cleared, and differs from the file, is now a conflict instead of "in step".
