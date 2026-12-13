---
'@stratawp/cli': minor
---

The bundled themes are now pure block themes. `header.php`, `footer.php`, `parts/*.php`, the Customizer and Navigation components and the classic menu script are removed, along with the classic-only SCSS.

Derived themes are unaffected until they copy the change.

Editors now see only the theme's patterns in the inserter. The filter `stratawp_theme_patterns_only` turns this off.
