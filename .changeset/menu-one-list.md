---
'@stratawp/cli': patch
---

A menu made from the site's pages is now one valid list. WordPress puts the Page List block's `<ul>` directly inside the menu's `<ul>`, which fails accessibility checks and can confuse screen readers. StrataWP core's Setup component leaves the inner one out.
