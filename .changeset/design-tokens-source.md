---
'@stratawp/cli': minor
'@stratawp/vite-plugin': minor
---

Generate theme.json from design tokens. W3C DTCG files in a theme's `tokens/` folder (`color`, `fontSize`, `fontFamily` and `spacing` groups, which Tokens Studio can open) now produce theme.json's palette, font sizes, font families and spacing sizes. WordPress-only data sits in `$extensions["org.wordpress"]`: fluid sizes, raw `clamp()` sizes, `fontFace` lists and the color group's `contrastPairs`. Only those four preset lists are rewritten, in place; every other byte of theme.json is kept, and an unchanged theme is a no-op.

- New `stratawp tokens` command writes theme.json and `dist/tokens.css` (`--check` for CI, `--strict`, `--css <file>`, `--no-css`, `--tokens <dir>`, `--theme-json <file>`). The generator is also exported from `@stratawp/cli/tokens`.
- New `tokens.source` option in `@stratawp/vite-plugin` runs the same generation at build and dev start, and again in dev when a token file changes. A broken token file fails the build.
- Both warn when a declared contrast pair is below WCAG AA (4.5:1 for text, 3:1 for large text and UI), and when a preset slug matches a WordPress core default while that section's defaults are on, since WordPress then drops the theme's preset.

The basic example theme now keeps its presets in `tokens/`. See `docs/design-tokens.md`.
