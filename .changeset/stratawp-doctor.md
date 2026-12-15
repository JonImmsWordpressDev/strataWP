---
'@stratawp/cli': minor
---

New `stratawp doctor [--json]` command, run from a theme directory. It reports pass, warn or fail for the Node and pnpm versions, the `style.css` `Requires PHP` and `Requires at least` headers, `vendor/stratawp/core/autoload.php`, `theme.json` against the bundled schema, a production build, WP-CLI, plaintext secrets in the deploy config and the mode of `~/.stratawp/deploy-config.json`, and exits 1 when any check fails.
