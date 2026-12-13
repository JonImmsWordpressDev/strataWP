---
'@stratawp/cli': minor
---

`stratawp bake` now bakes Global Styles into `theme.json` (`--only styles`) and the fonts the theme uses into `assets/fonts/`. Font Library files are read from the site and hosted fonts are downloaded over https; fonts that cannot be copied are flagged and left out, never written as a remote URL. Settings that `theme.json` cannot hold are reported, and `--dry-run` lists each font copy and its source without fetching anything.
