---
'@stratawp/cli': minor
'create-stratawp': minor
---

Scaffolded themes now get StrataWP core updates through Composer (issue #159). `composer.json` requires `stratawp/core` (`^2.5`), from the read-only `stratawp-core` mirror through a `vcs` repository entry until the package is on Packagist, so `composer update stratawp/core` updates core. The vendored copy in `vendor/stratawp/core` stays, so a theme still boots without Composer: `functions.php` loads `vendor/autoload.php` when it exists and core's own `autoload.php` when that exists. `stratawp bundle` runs `composer install` when core is required but missing, and writes the Composer-free autoloader into the bundle when the installed core has none (v2.5.0 and earlier). `stratawp doctor` accepts a core installed by Composer. The core README documents installing it and the parent/child theme limitation.
