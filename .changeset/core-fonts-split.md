---
'@stratawp/cli': patch
'create-stratawp': patch
---

The core PHP framework bundled in the templates fixes two font bugs (issue #154). The Google Fonts preconnect hints now cover fonts added with `set_google_fonts()` or `add_google_font()` after the Assets component initializes: they are added when the hints print on `wp_head`, so before they were never added. The optional `stratawp_google_fonts_api_key` is now URL-encoded in the Google Fonts list request. The Fonts component is split into `Fonts\GoogleFonts`, `Fonts\AdminPage` and `Fonts\ThemeJson`, with the settings page markup, styles and script in view files under `Fonts/views/`; its public methods, hooks, filters and option names are unchanged.
