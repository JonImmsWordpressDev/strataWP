# @stratawp/vite-plugin

## 1.0.2

### Patch Changes

- c42797e: New themes install with pnpm without the critical and high security advisories that came with their build and test tools: `pnpm-workspace.yaml` asks for the fixed versions, and image optimization uses svgo 4. `@stratawp/testing` no longer installs `@wordpress/jest-preset-default`, which it did not use.

## 1.0.1

### Patch Changes

- 4600f50: The dev server now rewrites `block-attributes.ts` when `block.json` changes (only builds did).

## 1.0.0

### Major Changes

- aba70cd: 1.0: the public API is documented in `docs/api/vite-plugin.md` and pinned by a test, so the package exports nothing that page does not name. Every current export stays. The sub-plugins (`strataWPBlocks`, `strataWPPhpHmr`, `strataWPAssets`, `strataWPDesignSystem`, `strataWPPerformance`, `strataWPTokens`, `strataWPHotFile`, `strataWPTokenSource`) and `resolveDevServerUrl` are deprecated: they still work, and print a Node `DeprecationWarning` (`STRATAWP_VITE_PLUGIN_DEPRECATED`) the first time each is called. Use `strataWP()` and its options instead, which add those plugins for you.

### Minor Changes

- 79ee54c: Images: the build writes narrower copies of each `src/images` raster for `srcset` (`images.widths`, default `[320, 640, 960, 1280, 1920]`, only widths below the image's own; `hero-640w.jpg`, `.avif` and `.webp`), and core's `strata_picture()` and the `core/image` filter serve them with `w` descriptors, a `sizes` and the image's `width` and `height`. The basic and store templates keep their sample images in `src/images` and their patterns use the built `dist/images` copies, like the advanced template.

## 0.7.2

### Patch Changes

- 61e5177: `stratawp block:new <name> --php-only` scaffolds a block with no JavaScript: `block.json` (apiVersion 3, `render`, `supports.autoRegister`), `render.php` and `style.css`. `--attr name:type` (string, number, integer or boolean, repeatable) adds its attributes. WordPress 7.0 or later registers such a block in the editor from the server and adds controls for its attributes; older versions register it on the server only. The Vite plugin builds it into `dist/blocks` like any other block and no longer writes a `block-attributes.ts` for a block without an `editorScript`.
- 5832b77: A block deleted from `src/blocks` no longer ships. The build now removes `dist/blocks/<name>` folders with no matching block, and rewrites `inc/blocks-generated.php` to an empty list when the last block is deleted (a theme that never had blocks still gets no file). `stratawp bundle` copies only the `dist/blocks` folders that `inc/blocks-generated.php` lists, so a stale `dist/` from an older build (for example with `--no-build`) cannot ship a deleted block either; a generated file in the old function format keeps every folder.
- 3c7bd15: In `pnpm dev`, editing a block rebuilds only that block instead of every block (about 20 ms instead of about 300 ms with 30 small blocks). A change to code outside `src/blocks` that blocks or the editor script import is now watched, and rebuilds only the blocks that import it. Adding or removing a block, or changing a file no block owns or imports, still rebuilds everything.

## 0.7.1

### Patch Changes

- 53ce614: The dev server no longer warns `Failed to resolve dependency: @wordpress/data`. The plugin asked Vite to pre-bundle a fixed list of WordPress packages, including ones the StrataWP templates do not install. It now lists only the packages the theme can resolve.

## 0.7.0

### Minor Changes

- f335855: The dev server no longer lets other websites read theme files. With `server.cors: true`, which every scaffolded and example theme set, any page open in the browser while `pnpm dev` ran could read files from the theme folder, including `.stratawp-deploy.json` and `.stratawp-sync.json`.

  - `@stratawp/vite-plugin` sets `server.cors` to local WordPress origins (`localhost`, `*.localhost`, `*.local`, `*.test`, `*.ddev.site`, `*.lndo.site` and loopback addresses) when the theme sets none, exported as `LOCAL_DEV_ORIGIN`. A site on another local domain sets `server.cors: { origin: [LOCAL_DEV_ORIGIN, 'https://my-site.dev'] }`.
  - It never serves StrataWP's config files (`.stratawp-*.json`), `.env` files, `auth.json` or SQL dumps, even with `server.cors: true`, and warns when `server.cors` is `true`.
  - The templates no longer set `server.cors: true`. Existing themes should remove that line from `vite.config.ts`.

### Patch Changes

- c0eec7d: Cleaner scaffold defaults.

  - **Pinned CLI.** Themes created with `create-stratawp` have `@stratawp/cli` in their dev dependencies at the exact version that created them, so `pnpm stratawp` (and `npx stratawp`) runs the same CLI on every machine and in CI. The README and getting-started guide no longer tell you to install it globally.
  - **No stale build files.** A Vite build removes the hashed files in `dist/js`, `dist/css` and `dist/fonts` that it no longer emits, so `stratawp bundle` stops shipping every earlier build. `dist/blocks`, images, icons, `dist/hot` and unhashed files are untouched.
  - **Valid block names.** `block:new` (and the MCP block tool) refuse a name or namespace WordPress would silently skip, and `block:new` takes the namespace from the theme's `Text Domain`, then its package name without an npm scope, then its folder name. A scoped package name (`@acme/theme`) no longer produces an invalid block namespace.
  - **`@stratawp/sync` drops five dependencies it never used**, including the native `better-sqlite3` every theme installed through the CLI, and `chalk`, `ora`, `php-serialize` and `ssh2`.

## 0.6.0

### Minor Changes

- 6cc30a8: Blocks can use the Interactivity API: a `file:` source in block.json `viewScriptModule` (for example `"file:./view.ts"`) now builds as an ES module instead of failing the build. `@wordpress/*` packages such as `@wordpress/interactivity` stay external as module imports, and a `view.asset.php` lists their module ids (dynamic imports as `'import' => 'dynamic'`) with a content-hash version, the way `wp-scripts` writes it. `stratawp block:new <name> --interactive` scaffolds a `view.ts` store and a `render.php` with `data-wp-*` directives, and the advanced theme ships a Toggle Panel example block.
- 51d7f1a: Generate theme.json from design tokens. W3C DTCG files in a theme's `tokens/` folder (`color`, `fontSize`, `fontFamily` and `spacing` groups, which Tokens Studio can open) now produce theme.json's palette, font sizes, font families and spacing sizes. WordPress-only data sits in `$extensions["org.wordpress"]`: fluid sizes, raw `clamp()` sizes, `fontFace` lists and the color group's `contrastPairs`. Only those four preset lists are rewritten, in place; every other byte of theme.json is kept, and an unchanged theme is a no-op.

  - New `stratawp tokens` command writes theme.json and `dist/tokens.css` (`--check` for CI, `--strict`, `--css <file>`, `--no-css`, `--tokens <dir>`, `--theme-json <file>`). The generator is also exported from `@stratawp/cli/tokens`.
  - New `tokens.source` option in `@stratawp/vite-plugin` runs the same generation at build and dev start, and again in dev when a token file changes. A broken token file fails the build.
  - Both warn when a declared contrast pair is below WCAG AA (4.5:1 for text, 3:1 for large text and UI), and when a preset slug matches a WordPress core default while that section's defaults are on, since WordPress then drops the theme's preset.

  The basic example theme now keeps its presets in `tokens/`. See `docs/design-tokens.md`.

- adfd158: Dev-server detection no longer makes an HTTP request on every page load. While `vite` serves, the Vite plugin writes the dev-server URL to `dist/hot` and deletes it on exit; core's `Assets` component reads it in a `local` environment and loads the Vite client and `src/js/main.ts` from the dev server instead of the built entries and their CSS. The new `devServer.url` option sets the URL the browser uses (for Docker setups), and `devServer.hotFile` moves the file. The theme templates drop their own dev-detection code from `functions.php`, and their `vite.config.ts` binds the dev server to `localhost` instead of `0.0.0.0` (set `server.host` or run `pnpm dev --host` to expose it).
- aad982d: Add `stratawp bundle [--out <dir>] [--zip] [--no-build]`: builds the theme and copies only the files WordPress needs (no `src/`, `node_modules/`, tests, configs, dotfiles or `.map` files, plus `vendor/stratawp/core` with its Composer-free autoloader) into `<out>/<slug>/`, writes `bundle-manifest.json` with each file's SHA-256, and optionally zips it. `@stratawp/vite-plugin` no longer forces `build.sourcemap: true`, so production builds ship no source maps unless the theme sets `build.sourcemap`.
- 5be9fe7: `@stratawp/vite-plugin` supports Vite 5, 6 and 7 (`peerDependencies.vite` is `^5.0.0 || ^6.0.0 || ^7.0.0`). It no longer installs its own copy of Vite: block scripts compile with the theme's Vite. Block compilation also works in a theme whose `package.json` has no `name`, which Vite 6 and later otherwise require for library builds.

  New themes from `create-stratawp` and the bundled templates (basic, advanced, store and minimal) use Vite 7 and `@vitejs/plugin-react` 4.7. Vite 7 needs Node 20.19 or 22.12 and later.

- 96f9a13: Remove the vite-plugin's dead custom manifest and its broken critical CSS extractor, and load Tailwind with `import()`. The `manifest` and `performance.criticalCSS` options are deprecated and ignored (`criticalCSS` prints a warning). The Tailwind integration now resolves Tailwind 4's `@tailwindcss/postcss` (or Tailwind 3's `tailwindcss` plus `autoprefixer`) from the theme, and steps aside when the theme has its own PostCSS config. `stratawp design-system:setup tailwind` installs a pinned Tailwind 4 and writes `postcss.config.mjs`.
- 562efaf: Contrast below WCAG AA now fails CI builds and `stratawp bundle` for themes with `tokens/`. The check also covers the pairs theme.json `styles` implies (root text on background, and element text such as links, buttons and headings on their background), and composites translucent colors instead of skipping them. Set `STRATAWP_CONTRAST=warn` to report failures as warnings.
- e909587: Design tokens now generate theme.json gradients. A `gradient` group of DTCG gradient tokens becomes `settings.color.gradients` as `linear-gradient()` values, at the angle in `$extensions["org.wordpress"].angle` (default `180deg`); a stop that aliases a color token is written as `var(--wp--preset--color--<slug>)`, so palette changes reach the gradient. `stratawp bake` writes Global Styles gradient changes back to the gradient tokens, and `dist/tokens.css` includes `--wp--preset--gradient--*`. The basic example's gradient now comes from `tokens/gradient.json`.
- 886e2a1: Design tokens now generate theme.json shadows. A `shadow` group of DTCG shadow tokens (one layer, or a list of layers) becomes `settings.shadow.presets` as `[inset] <x> <y> <blur> [<spread>] <color>` values; a color that aliases a color token is written as `var(--wp--preset--color--<slug>)`. `stratawp bake` writes Global Styles shadow changes back to the shadow tokens, `dist/tokens.css` includes `--wp--preset--shadow--*`, and a shadow slug that matches a WordPress default (`natural`, `deep`, `sharp`, `outlined`, `crisp`) is warned about while `settings.shadow.defaultPresets` is on. The basic example's shadows now come from `tokens/shadow.json`.

### Patch Changes

- 6f16b59: `create-stratawp --template minimal` now sets up the CSS framework it scaffolds for: with `--css unocss` (the default) it adds `unocss` and `@unocss/vite`, `uno.config.ts`, the `UnoCSS()` Vite plugin and `import 'virtual:uno.css'`; with `--css tailwind` it adds Tailwind 4, `tailwind.config.js`, `postcss.config.mjs` and `src/css/design-system.css`. A fresh minimal theme no longer warns "Run: stratawp design-system:setup" on every dev run. Its `@wordpress/*` dependencies move to the current majors. `stratawp design-system:setup unocss` now imports `strataWPUnoPreset` from `@stratawp/vite-plugin` (the old `integrations/unocss-preset` path was not exported), and the UnoCSS preset no longer lists RegExp safelist entries, which made UnoCSS builds fail with `s.trim is not a function`.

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
