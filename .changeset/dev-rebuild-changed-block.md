---
'@stratawp/vite-plugin': patch
---

In `pnpm dev`, editing a block rebuilds only that block instead of every block (about 20 ms instead of about 300 ms with 30 small blocks). A change to code outside `src/blocks` that blocks or the editor script import is now watched, and rebuilds only the blocks that import it. Adding or removing a block, or changing a file no block owns or imports, still rebuilds everything.
