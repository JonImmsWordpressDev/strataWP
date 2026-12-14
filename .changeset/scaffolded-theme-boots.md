---
'@stratawp/cli': minor
'create-stratawp': minor
---

Themes scaffolded from the published CLI boot again. They fatal-errored on activation: `functions.php` required `vendor/autoload.php`, which the package never shipped, and `composer install` failed on a path repository that only resolves inside the StrataWP monorepo. Core now ships a Composer-free autoloader (`vendor/stratawp/core/autoload.php`) that the templates load. The template `composer.json` files no longer point into the monorepo or repeat the `require` key, and scaffolding rewrites the package name to the theme slug.

`create-stratawp` takes flags for every prompt, the theme slug as a positional argument, and `--yes` to run unattended with defaults (no WordPress linking). Run `create-stratawp --help` for the list.
