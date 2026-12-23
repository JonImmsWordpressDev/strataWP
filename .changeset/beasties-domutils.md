---
'@stratawp/cli': patch
---

`stratawp critical` uses beasties 0.5, whose `domutils` has the fixes for GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr. Rules whose whole selector is a `:where()` or `:is()` list, or a `:not()`, are always kept in the critical CSS, because beasties 0.5 would drop them.
