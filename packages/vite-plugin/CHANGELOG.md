# @stratawp/vite-plugin

## 0.5.0

### Minor Changes

- d0f3874: Compile custom blocks as IIFE bundles into `dist/blocks`, map `@wordpress/*` imports to the `wp.*` globals, generate `inc/blocks-generated.php` as a data file registered by core on `init`, and load the theme's editor script in the block editor. Block scaffolds and the minimal template now register and build.

  The minimal template now pins `@stratawp/vite-plugin` and `@stratawp/cli` to the versions this CLI release was built against. A `file:` source in `viewScriptModule` fails the build with a "not supported yet" error instead of compiling to a classic script that breaks on the front end; use `viewScript`.

### Patch Changes

- 91c01b5: Add the editor parity harness: `./parity` comparison modules and `createParityConfig`, which log in once, compare computed styles of seeded patterns between the front end and the block editor, and write a merged report. It is report-only unless `STRATAWP_PARITY_STRICT=1` is set.

  The dev block build now logs and skips a block that fails to compile, keeps building the others and the editor script, and no longer sends a full reload after a failed build.

  The bundled templates limit hero button formats to bold and italic, drop the editor console log, and the basic template no longer ships the stale `block-editor.spec.ts`.

## 0.4.0

### Minor Changes

- New opt-in `tokens` option: at build, read `theme.json` and write `tokens.json` and `tokens.css` (palette, gradients, font families, font sizes, spacing sizes, content and wide widths) using WordPress's own `--wp--preset--*` variable names, so a headless frontend can use the theme's design tokens. Off by default. The `themeJsonToTokens` and `tokensToCss` helpers and the `DesignTokens` type are exported.

## 0.3.0

### Minor Changes

- 9754d46: Add AVIF output to the image pipeline, a strict shared Stylelint preset, and a cross-browser smoke-test preset, and ship all three in generated themes. The `playwright.config.ts` shipped by `@stratawp/testing` now uses the shared config factory: Chromium locally, Chromium, Firefox and WebKit in CI, with the `webServer` block removed and reporters changed to `list` locally and `github` plus `html` in CI. `@playwright/test` is now an optional peer dependency of `@stratawp/testing`.
