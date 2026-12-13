---
'@stratawp/cli': patch
---

`create-stratawp` now rejects a theme slug that does not start with a letter or that uses characters other than lowercase letters, numbers and hyphens (for example `2025-studio`), with a clear message. Before, such a slug was accepted and the scaffolded `functions.php` declared `function 2025_studio_init()`, a PHP parse error that took the site down on activation. As a safeguard, the PHP function prefix derived from a slug now gets a leading underscore when the slug starts with a digit.
