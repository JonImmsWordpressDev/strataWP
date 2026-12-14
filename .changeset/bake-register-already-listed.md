---
'@stratawp/cli': patch
---

`stratawp bake` no longer reports (or, with `--dry-run`, says it "would register") a new template part or template in `theme.json` when `theme.json` already lists it with the same name, title and area. It leaves that entry and the rest of `theme.json` as they are, so extra fields such as a template's `postTypes` are kept. An entry with a different title or area is still updated and reported.
