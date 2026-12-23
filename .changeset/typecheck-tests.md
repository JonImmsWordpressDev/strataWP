---
'@stratawp/testing': minor
'@stratawp/cli': patch
---

`@stratawp/testing/setup` declares the jest-dom matchers on Vitest's `expect`, so a theme that adds it to `types` in `tsconfig.json` can type-check its tests. The basic template does, and its `typecheck` script now covers `__tests__` as well as `src`.
