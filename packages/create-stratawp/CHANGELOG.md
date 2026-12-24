# create-stratawp

## 3.2.2

### Patch Changes

- Updated dependencies [1052f47]
- Updated dependencies [6d62fc2]
- Updated dependencies [6d62fc2]
- Updated dependencies [c42797e]
- Updated dependencies [c42797e]
- Updated dependencies [9edf505]
- Updated dependencies [c42797e]
- Updated dependencies [c42797e]
  - @stratawp/cli@3.2.2

## 3.2.1

### Patch Changes

- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
- Updated dependencies [4600f50]
  - @stratawp/cli@3.2.1

## 3.2.0

### Patch Changes

- Updated dependencies [98935c1]
- Updated dependencies [8903725]
- Updated dependencies [aa46b24]
- Updated dependencies [79ee54c]
- Updated dependencies [21f7b31]
- Updated dependencies [e50f4a1]
- Updated dependencies [43a8345]
  - @stratawp/cli@3.2.0

## 3.1.0

### Minor Changes

- c122aad: `bake`, `deploy` (with `deploy:*` and `rollback`) and `sync` are now labelled beta: their `--help` descriptions start with `[beta]`, and each prints one line on stderr the first time it runs in a theme, saying it is beta and where to report problems (remembered in the theme's `.stratawp/beta-notices.json`; scaffolded themes ignore `.stratawp/` in git). `create-stratawp` labels the headless site type beta and prints the same line for it. The README has a new Stability section.

### Patch Changes

- Updated dependencies [a4ff193]
- Updated dependencies [b207e0d]
- Updated dependencies [c122aad]
- Updated dependencies [61e5177]
- Updated dependencies [5832b77]
- Updated dependencies [0cdb9b6]
- Updated dependencies [f8fc307]
- Updated dependencies [d9d7177]
- Updated dependencies [05f2b63]
- Updated dependencies [eac5250]
- Updated dependencies [b5b1c8d]
- Updated dependencies [c0d21b9]
- Updated dependencies [db6c424]
- Updated dependencies [ade620e]
- Updated dependencies [7309f74]
  - @stratawp/cli@3.1.0

## 3.0.3

### Patch Changes

- Updated dependencies [dd6660e]
  - @stratawp/cli@3.0.3

## 3.0.2

### Patch Changes

- d5638a0: Headless scaffolding works again when the CLI is installed from npm. `create-stratawp <slug> --site-type headless` (and choosing "Headless WordPress" at the prompt) failed with `ENOENT … <slug>-frontend/package.json`, because the copy of the Next.js starter skipped every file whose path contained `node_modules`, which is every file of an installed CLI. The starter is now copied in full, and only `node_modules` and `.next` folders inside the starter itself are left out.
- 2672319: A new theme no longer names the StrataWP author as its own. Scaffolding without `--author` (for example with `--yes`, or by pressing Enter at the author prompt) kept the template's `Author: Jon Imms`, its `Author URI` and the `Contributors: jonimms` line in `readme.txt`. The author now defaults to your `git config user.name` (also offered as the prompt's default), or the placeholder `Your Name` when git has none, and is written to `style.css`, `readme.txt` (`Contributors`), and `package.json`. The template's `Author URI` line is removed.
- Updated dependencies [51c7338]
- Updated dependencies [d5638a0]
- Updated dependencies [642d893]
- Updated dependencies [2672319]
  - @stratawp/cli@3.0.2

## 3.0.1

### Patch Changes

- Updated dependencies [863fb10]
- Updated dependencies [b0252d3]
- Updated dependencies [41312d5]
- Updated dependencies [7994960]
- Updated dependencies [f335855]
- Updated dependencies [c0eec7d]
- Updated dependencies [5f3448a]
  - @stratawp/cli@3.0.1

## 3.0.0

### Major Changes

- f49b790: **Breaking:** Node.js 22.12 or later is required (`engines.node` is `>=22.12`). Node 18 and 20 are end of life, and `tar` 8, which fixes the path-traversal advisories in snapshots, needs Node 22.

  `pnpm audit --prod --audit-level high` now reports no high or critical advisories for `@stratawp/cli`, `@stratawp/sync` and `@stratawp/mcp`:

  - `@stratawp/sync` uses `tar` 8.
  - `@stratawp/explorer` is now an optional peer dependency of `@stratawp/cli`, loaded only when `stratawp explorer` runs, so the CLI no longer installs Express and Vite. Install it with `pnpm add -D @stratawp/explorer` to use the explorer; without it the command says how to install it.
  - `@stratawp/explorer` exports `ComponentDiscovery` on its own from `@stratawp/explorer/discovery`, without the dev server. Its Express and `ws` ranges move to patched versions.
  - `@stratawp/mcp` no longer depends on `@stratawp/testing` (Vitest, happy-dom, jsdom) or `@stratawp/explorer` at runtime: component discovery and the screenshot helper are bundled into the server at build time. It moves to `zod` 4 and `@modelcontextprotocol/sdk` 1.32. Tool input schemas no longer advertise `additionalProperties: false` (zod 4's JSON Schema output); unknown arguments are still stripped as before.
  - `@stratawp/cli` raises `minimatch` and `postcss` to patched versions.

### Minor Changes

- 6cf0286: Scaffolded themes now get StrataWP core updates through Composer (issue #159). `composer.json` requires `stratawp/core` (`^2.5`), from the read-only `stratawp-core` mirror through a `vcs` repository entry until the package is on Packagist, so `composer update stratawp/core` updates core. The vendored copy in `vendor/stratawp/core` stays, so a theme still boots without Composer: `functions.php` loads `vendor/autoload.php` when it exists and core's own `autoload.php` when that exists. `stratawp bundle` runs `composer install` when core is required but missing, and writes the Composer-free autoloader into the bundle when the installed core has none (v2.5.0 and earlier). `stratawp doctor` accepts a core installed by Composer. The core README documents installing it and the parent/child theme limitation.
- 6fe694c: Core loads the theme's front-end entry (`src/js/main.ts`) as a script module (`wp_enqueue_script_module`, WordPress 6.5+) instead of a classic script, so a `main.ts` that imports an npm package or uses `import()` no longer throws "Cannot use import statement outside a module". Every chunk the entry imports is registered as a module dependency (WordPress prints `modulepreload` links for them), and CSS on those chunks is enqueued too. The templates' Vite dev-server check now dequeues the built entry with `wp_dequeue_script_module( 'stratawp-main' )`; a theme that still calls `wp_dequeue_script( 'stratawp-main' )` should switch, or the built entry loads next to the dev server's.
- 5e35e48: Themes scaffolded from the published CLI boot again. They fatal-errored on activation: `functions.php` required `vendor/autoload.php`, which the package never shipped, and `composer install` failed on a path repository that only resolves inside the StrataWP monorepo. Core now ships a Composer-free autoloader (`vendor/stratawp/core/autoload.php`) that the templates load. The template `composer.json` files no longer point into the monorepo or repeat the `require` key, and scaffolding rewrites the package name to the theme slug.

  `create-stratawp` takes flags for every prompt, the theme slug as a positional argument, and `--yes` to run unattended with defaults (no WordPress linking). Run `create-stratawp --help` for the list.

- f5989c6: The core `Updates` component now verifies theme updates. It downloads the release zip and a `<zip>.sha256` asset through the WordPress HTTP API instead of raw curl, and refuses the update with a clear error when the checksum does not match or the release has no checksum asset. `STRATAWP_GITHUB_TOKEN` is only sent to `api.github.com`. Releases must now attach `<zip>.sha256` next to the zip (`sha256sum theme.zip > theme.zip.sha256`). The basic example theme no longer checks the StrataWP framework repository for theme updates: its `Updates` component is an empty placeholder until you name your own repository.
- 5be9fe7: `@stratawp/vite-plugin` supports Vite 5, 6 and 7 (`peerDependencies.vite` is `^5.0.0 || ^6.0.0 || ^7.0.0`). It no longer installs its own copy of Vite: block scripts compile with the theme's Vite. Block compilation also works in a theme whose `package.json` has no `name`, which Vite 6 and later otherwise require for library builds.

  New themes from `create-stratawp` and the bundled templates (basic, advanced, store and minimal) use Vite 7 and `@vitejs/plugin-react` 4.7. Vite 7 needs Node 20.19 or 22.12 and later.

### Patch Changes

- fc7137a: The core PHP framework bundled in the templates now prints ConditionalStyles' preload links after the enqueued stylesheets (`wp_head` priority 10 instead of 2). A preloaded sheet applies where its `<link>` sits, so at 2 the conditional sheets came before the global sheets in the cascade and lost style ties to them. The new `stratawp_conditional_styles_preload_priority` filter changes the priority.
- 0c7e8f1: The core PHP framework bundled in the templates fixes two font bugs (issue #154). The Google Fonts preconnect hints now cover fonts added with `set_google_fonts()` or `add_google_font()` after the Assets component initializes: they are added when the hints print on `wp_head`, so before they were never added. The optional `stratawp_google_fonts_api_key` is now URL-encoded in the Google Fonts list request. The Fonts component is split into `Fonts\GoogleFonts`, `Fonts\AdminPage` and `Fonts\ThemeJson`, with the settings page markup, styles and script in view files under `Fonts/views/`; its public methods, hooks, filters and option names are unchanged.
- b484f00: The core PHP framework bundled in the templates now passes PHPStan 2 at level 8 with no baseline. Asset versions are always strings (the built file's modification time, or `1.0.0`), a Vite manifest that cannot be read is treated as missing, and the theme update check no longer follows a redirect that has several `Location` headers.
- fd12444: The core PHP framework bundled in the templates now serves the AVIF and WebP copies the Vite image step builds (issue #155). The ImageSizes component adds the `strata_picture( 'images/hero.jpg', array( 'alt' => ... ) )` template tag, which prints `<picture>` with an AVIF and a WebP `<source>` for each copy that exists in `dist/images` and the original as the `<img>`, with `width` and `height` read from the file. It also wraps a `core/image` block's `<img>` in the same `<picture>` on output when the image is in the theme's `dist/images/`, without changing the saved block markup.
- caf0477: The core PHP framework bundled in the templates now passes the `WordPress-Extra` coding standard, which adds the `WordPress.Security` escaping and input sniffs. The Fonts settings screen escapes its translated labels with `esc_html_e()`, and the advanced template's meta boxes unslash `$_POST` values with `wp_unslash()` before sanitizing them, so saved values no longer keep added backslashes.
- adfd158: Dev-server detection no longer makes an HTTP request on every page load. While `vite` serves, the Vite plugin writes the dev-server URL to `dist/hot` and deletes it on exit; core's `Assets` component reads it in a `local` environment and loads the Vite client and `src/js/main.ts` from the dev server instead of the built entries and their CSS. The new `devServer.url` option sets the URL the browser uses (for Docker setups), and `devServer.hotFile` moves the file. The theme templates drop their own dev-detection code from `functions.php`, and their `vite.config.ts` binds the dev server to `localhost` instead of `0.0.0.0` (set `server.host` or run `pnpm dev --host` to expose it).
- c11ff2e: Scaffolded themes install with pnpm 11 and later. Every template, minimal included, ships a `pnpm-workspace.yaml` that approves the build scripts of `esbuild`, `sharp`, `@parcel/watcher` and `better-sqlite3` (which `@stratawp/cli` brings in) and declines the optional `ssh2` and `cpu-features` add-ons (`allowBuilds` for pnpm 11+, `onlyBuiltDependencies` for pnpm 10); without it pnpm 11+ fails the install with `ERR_PNPM_IGNORED_BUILDS`. Deploys and the default `.deployignore` leave the file out.
- 2319904: New review rule THEME-015 checks the block comments in `templates/`, `parts/` and `patterns/` against core and theme block definitions: unknown or misspelled block names, attributes that are not valid JSON, values of the wrong type or outside an `enum`, and comments WordPress would keep as HTML are errors; attributes a block does not define are warnings; plugin blocks are reported as info and not checked. Core blocks come from a snapshot generated from the pinned `@wordpress/block-library` (10.2.1, WordPress 7.1), so the package keeps zero runtime dependencies; the report prints that version and includes it as `coreBlocks` in the JSON report and in the MCP `review_theme` result. Run `pnpm --filter @stratawp/theme-review blocks:snapshot` to refresh it after bumping the dev dependency. The templates' `home-content` pattern no longer repeats the button `url` in the block comment, where WordPress ignores it.
- Updated dependencies [bc20b1d]
- Updated dependencies [d0f498f]
- Updated dependencies [53042a0]
- Updated dependencies [2960bb0]
- Updated dependencies [5b3e189]
- Updated dependencies [6cc30a8]
- Updated dependencies [fc7137a]
- Updated dependencies
- Updated dependencies [0c7e8f1]
- Updated dependencies [6cf0286]
- Updated dependencies [b484f00]
- Updated dependencies [fd12444]
- Updated dependencies [caf0477]
- Updated dependencies [f0e637c]
- Updated dependencies [51d7f1a]
- Updated dependencies [adfd158]
- Updated dependencies [7173095]
- Updated dependencies [6fe694c]
- Updated dependencies [e65c202]
- Updated dependencies [c11ff2e]
- Updated dependencies [f49b790]
- Updated dependencies [1dfbe97]
- Updated dependencies [7250e84]
- Updated dependencies [5e35e48]
- Updated dependencies [3e4318d]
- Updated dependencies [c9caa47]
- Updated dependencies [aad982d]
- Updated dependencies [287bcc6]
- Updated dependencies [1808f5a]
- Updated dependencies [0755bfd]
- Updated dependencies [2319904]
- Updated dependencies [f5989c6]
- Updated dependencies [5be9fe7]
- Updated dependencies [96f9a13]
  - @stratawp/cli@3.0.0

## 2.5.0

### Minor Changes

- 9dc5716: `create-stratawp` now asks whether the site is a standard WordPress site or headless. Headless keeps the theme as the CMS (with the core `Headless` component and the design token export turned on) and creates a Next.js App Router frontend next to it in `<slug>-frontend/`: pages and posts from the REST API with a block renderer that falls back to WordPress's HTML, draft preview from the editor's Preview button, signed on-publish revalidation, `sitemap.xml`, `robots.txt`, per-page metadata, and `pnpm tokens` to copy the theme's design tokens.

### Patch Changes

- c90e1c0: The headless Next.js frontend now matches a URL against the whole permalink, not only its last segment. Child pages that share a slug under different parents (`/about-us/team` and `/services/team`) each render their own page, and a path that only ends in a real slug (`/no-such-parent/team`, `/anything/hello-world`) is a 404 instead of a duplicate of that page with its own canonical URL.
- Updated dependencies [ec55014]
- Updated dependencies [b82d016]
- Updated dependencies [541d550]
- Updated dependencies [6d5f2cf]
- Updated dependencies [68f0d6a]
- Updated dependencies [d0f3874]
- Updated dependencies [3ae861e]
- Updated dependencies [9dc5716]
- Updated dependencies [12b350b]
- Updated dependencies [45e5936]
- Updated dependencies [4dd58cf]
- Updated dependencies [4dbc46b]
- Updated dependencies [c90e1c0]
- Updated dependencies [91c01b5]
- Updated dependencies [019234d]
- Updated dependencies [d198455]
  - @stratawp/cli@2.5.0

## 2.4.2

### Patch Changes

- Updated dependencies [dd36d3d]
- Updated dependencies [718a510]
  - @stratawp/cli@2.4.2

## 2.4.1

### Patch Changes

- 8889e8a: Generated themes now declare Requires at least 6.7 and Tested up to 7.1.
- Updated dependencies [8889e8a]
  - @stratawp/cli@2.4.1

## 2.4.0

### Minor Changes

- 0a5b59c: Generated themes ship a 1200x900 screenshot and a readme.txt; the advanced template's custom post types move into a companion plugin that create-stratawp offers to install; example themes use their own namespace and text domain.

### Patch Changes

- Updated dependencies [0a5b59c]
  - @stratawp/cli@2.4.0

## 2.3.0

### Minor Changes

- bf392c0: Add `@stratawp/theme-review`, a theme checker that approximates the WordPress.org theme guidelines and detects whether a theme is block, classic, or hybrid. The CLI gains `stratawp theme:review`, and generated themes ship the checker with a `review` script. `pnpm ai:setup` records the detected theme type for agents.
- b77730d: Add `stratawp-screenshots` (viewport screenshots of a running site, also via `stratawp screenshots`) and `createVisualConfig`, an opt-in Chromium visual compare preset. Generated themes ship a `test:visual` script, a visual spec and the `visual-checks` agent skill.

### Patch Changes

- Updated dependencies [bf392c0]
- Updated dependencies [b77730d]
  - @stratawp/cli@2.3.0

## 2.2.0

### Minor Changes

- 9754d46: Add AVIF output to the image pipeline, a strict shared Stylelint preset, and a cross-browser smoke-test preset, and ship all three in generated themes. The `playwright.config.ts` shipped by `@stratawp/testing` now uses the shared config factory: Chromium locally, Chromium, Firefox and WebKit in CI, with the `webServer` block removed and reporters changed to `list` locally and `github` plus `html` in CI. `@playwright/test` is now an optional peer dependency of `@stratawp/testing`.

### Patch Changes

- Updated dependencies [9754d46]
  - @stratawp/cli@2.2.0

## 2.1.1

### Patch Changes

- Updated dependencies [3651be2]
  - @stratawp/cli@2.1.1

## 2.1.0

### Patch Changes

- Updated dependencies [c959673]
  - @stratawp/cli@2.1.0

## 2.0.4

### Patch Changes

- Export `./dist/create.js` from `@stratawp/cli` — the package's `exports` field blocked the subpath the `create-stratawp` wrapper resolves, so `npx create-stratawp` failed at launch with ERR_PACKAGE_PATH_NOT_EXPORTED.
- Updated dependencies
  - @stratawp/cli@2.0.4

## 2.0.3

### Patch Changes

- Republish `@stratawp/sync` as 0.1.1 — 0.1.0 was burned by an earlier unpublish and npm forbids reusing it, which left `@stratawp/cli@2.0.2`'s exact pin unresolvable. Internal workspace pins now publish as caret ranges (`workspace:^`) so a single republished dependency no longer forces a lockstep chain.
- Updated dependencies
  - @stratawp/cli@2.0.3

## 2.0.2

### Patch Changes

- Ship the iframed-editor CSS registration fix (#42) in the bundled template cores, replace the scaffolder's hardcoded `@stratawp/vite-plugin` pin with a version stamped at pack time (`templateDependencies`), and document `npx create-stratawp@latest` so returning users bypass the npx cache.
- Updated dependencies
  - @stratawp/cli@2.0.2
