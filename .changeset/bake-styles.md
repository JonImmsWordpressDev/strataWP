---
'@stratawp/cli': minor
---

`stratawp bake` now bakes Global Styles into `theme.json` (`--only styles`) and the fonts the theme uses into `assets/fonts/`. Font Library files are read from the site and hosted fonts are downloaded over https; font sources never carry a remote URL, and fonts that cannot be copied are flagged, left out and listed again by the next `bake:plan`. Other URLs in the styles, such as background images or a `url()` in custom CSS, are flagged and tracked until fixed. Settings that `theme.json` cannot hold are reported, and `--dry-run` lists each font copy and its source without fetching anything.
