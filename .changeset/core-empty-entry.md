---
'@stratawp/cli': patch
---

StrataWP core no longer loads a theme's `main.ts` build when it holds no code, only imported styles. That saves a request on every page.
