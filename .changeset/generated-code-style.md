---
'@stratawp/cli': patch
---

Files from `block:new`, `component:new`, `template:new` and `part:new` pass a new theme's own checks (`lint:js`, `lint:php`, `format:check`). They had mixed indentation, and `template:new` spread short lists in `theme.json` over several lines.
