---
'@stratawp/cli': patch
'@stratawp/vite-plugin': patch
---

A new block type-checks as soon as you type its attributes: `block:new` writes `block-attributes.ts` and an `index.tsx` that uses it, and the dev server now rewrites `block-attributes.ts` when `block.json` changes (only builds did).
