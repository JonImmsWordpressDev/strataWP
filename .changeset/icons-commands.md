---
'@stratawp/cli': patch
---

`icons:setup`, `icons:update` and `icons:list` work again: they stopped with `readFile is not a function`. `icons:update` opens the new ZIP before it clears the old icons, so a wrong path no longer deletes them.
