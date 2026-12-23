---
'@stratawp/cli': minor
---

The basic theme's pages are about a third lighter: a single post goes from 75 KB to 50 KB gzip. Core's Performance component can load WordPress's navigation script and the Interactivity runtime when a visitor reaches for the menu button instead of on every page (`stratawp_lazy_navigation` filter, off by default, WordPress 7.0 and later; menus with submenus and pages where another module needs the runtime are unchanged). The basic template turns it on, and splits its Outfit font into a Latin file and one that loads only for extended Latin letters.
