---
'@stratawp/cli': patch
---

The basic template no longer ships `src/css/main.css`. Nothing loaded the file, and it imported Inter and Fira Code from Google Fonts by URL. The theme's fonts are unchanged: Outfit, self-hosted in `assets/fonts/`.
