---
'@stratawp/cli': patch
---

`template:new` keeps the underscores in `single-`, `archive-` and `taxonomy-` names, so `single-case_study` is written as `templates/single-case_study.html`, which is the file WordPress looks for.

`fonts:add` without `--fallback` now takes the generic fallback from the family's category in google/fonts (a serif gets `serif`, not `sans-serif`), and warns when it cannot tell. Families already in `theme.json` keep their stack.
