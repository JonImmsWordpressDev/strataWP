---
'@stratawp/cli': patch
---

The advanced and store templates no longer ship `src/css/main.css`. The file held only a comment and nothing loaded it; the themes' styles come from `src/scss/`.
