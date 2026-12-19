---
'@stratawp/cli': patch
---

The basic template's unit tests now render the theme's real `hero` and `feature-card` edit components instead of stub components defined in the test file, and check that each block registers under its `block.json` name. Breaking a shipped block's `edit.tsx` now fails `pnpm test` in a fresh scaffold.
