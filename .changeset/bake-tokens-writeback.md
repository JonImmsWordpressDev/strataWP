---
'@stratawp/cli': minor
---

`stratawp bake --only styles` writes Global Styles changes to token-owned preset lists (palette, font sizes, font families, spacing sizes) back to the theme's `tokens/` files and regenerates `theme.json` from them, so the next `stratawp tokens` keeps them. Aliased tokens are reported as conflicts instead of overwritten, and `bake:plan` shows the token files a bake would write.
