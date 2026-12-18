---
'@stratawp/cli': patch
---

Security: `stratawp bake` no longer lets a synced pattern's title inject PHP into the theme. The title is written into the header comment of `patterns/<slug>.php`, and the sanitiser removed `*/`, `?>` and `<?` only once, so a title such as `**//` became `*/` after removal, closed the comment and ran the rest of the title as PHP on the site after the next deploy. Any user who can edit a synced pattern's title (Authors and up) could do it. The sanitiser now removes those sequences until none is left. If you baked synced patterns with an earlier version, check each `patterns/*.php` that has a `Baked from: wp_block` header: its `Title:` line must stay inside the `/** ... */` comment.
