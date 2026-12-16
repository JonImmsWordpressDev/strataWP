---
'@stratawp/testing': minor
'@stratawp/cli': patch
---

**Breaking:** `@stratawp/testing` no longer installs `vitest`, `happy-dom`, `jsdom` or `@vitest/ui`. They are peer dependencies now, so a project's own test runner versions win: `vitest` is required (`^3.2.6`) when you use the main entry or `@stratawp/testing/vitest`, and `happy-dom`, `jsdom` and `@vitest/ui` are optional. Add the ones you use to your `devDependencies`. The Playwright entries (`/playwright`, `/config`, `/parity`, `/screenshots`) need none of them. Scaffolded themes declare `vitest` in their `devDependencies`.
