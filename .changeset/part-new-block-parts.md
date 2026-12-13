---
'@stratawp/cli': minor
---

`stratawp part:new` now generates block template parts only. It writes `parts/<slug>.html` in native blocks (site logo, site title, navigation, search, latest posts and so on) and registers the part in `theme.json` `templateParts`, with the `header` or `footer` area for those types and `uncategorized` for the rest. The `--markup` option and the classic PHP parts are gone: they called `wp_nav_menu()` with menu locations the bundled themes no longer register, and a PHP part made theme review detect the theme as hybrid. The footer part no longer nests a post-date block inside a paragraph, and the custom part no longer contains a bare HTML comment.
