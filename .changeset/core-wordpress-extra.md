---
'@stratawp/cli': patch
'create-stratawp': patch
---

The core PHP framework bundled in the templates now passes the `WordPress-Extra` coding standard, which adds the `WordPress.Security` escaping and input sniffs. The Fonts settings screen escapes its translated labels with `esc_html_e()`, and the advanced template's meta boxes unslash `$_POST` values with `wp_unslash()` before sanitizing them, so saved values no longer keep added backslashes.
