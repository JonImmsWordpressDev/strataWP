---
'@stratawp/testing': minor
---

**Breaking:** `@stratawp/testing` now depends on Vitest 3 (was Vitest 1), with `@vitest/ui` 3 to match. Tests that import `vitest` through `@stratawp/testing/vitest` run on Vitest 3; see the Vitest 2 and 3 migration guides for changes such as the single type argument of `MockInstance`.
