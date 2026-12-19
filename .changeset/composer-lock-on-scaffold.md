---
'@stratawp/cli': patch
---

`composer update stratawp/core` now works on a fresh scaffold. `create-stratawp` runs `composer install` after `pnpm install` when Composer is available, which writes the `composer.lock` the update needs (Composer refuses to update a single package without one). When Composer is missing, the install fails, or `--skip-install` is passed, the next steps print `composer install`. `stratawp doctor` has a new Composer lock check that warns when `composer.json` requires `stratawp/core` but there is no `composer.lock`, with the command to fix it.
