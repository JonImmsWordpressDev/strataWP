# CLAUDE.md

> **Asked to build a website with StrataWP?** Do not work in this repository. Read [docs/guide/build-a-site-with-ai.md](docs/guide/build-a-site-with-ai.md) and follow it.
> **Asked to change StrataWP itself?** Keep reading.

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

StrataWP is a modern WordPress theme framework featuring TypeScript-first development, Vite-powered builds, and Full Site Editing (FSE) support. This is a monorepo managed with Turborepo and pnpm workspaces.

## Build System & Commands

### Monorepo Management

```bash
# Install all dependencies
pnpm install

# Run all packages in dev mode with HMR
pnpm dev

# Build all packages for production
pnpm build

# Run tests across all packages
pnpm test

# Format code
pnpm format

# Clean all build artifacts
pnpm clean
```

### Working with Individual Packages

```bash
# Navigate to specific package
cd packages/cli           # CLI tool
cd packages/vite-plugin   # Vite integration
cd packages/core          # PHP framework
cd examples/basic-theme   # Example theme

# Package-specific commands
pnpm dev          # Development mode with watch
pnpm build        # Build for production
pnpm test         # Run tests (where applicable)
```

### CLI Development

After making changes to the CLI package:

```bash
cd packages/cli
pnpm build
npm install -g .    # Updates global stratawp command
stratawp --help     # Verify changes
```

### Testing Example Themes

```bash
cd examples/basic-theme
pnpm dev           # Start Vite dev server on port 3000

# In WordPress, activate the theme and visit site
# HMR will be active for both JS/TS and PHP files
```

## Architecture

### Monorepo Structure

- **packages/cli**: CLI tool for scaffolding themes and components
- **packages/vite-plugin**: Vite integration with WordPress, block auto-registration, PHP HMR
- **packages/core**: PHP framework with component architecture
- **packages/explorer**: Interactive component browser (Storybook-like)
- **packages/sync**: Environment sync, snapshots, and rollback
- **packages/stylelint-config**: Shared Stylelint preset (nesting, specificity, custom-property rules)
- **packages/testing**: Vitest and Playwright testing utilities, screenshots and visual compare
- **packages/theme-review**: Theme review checks and theme-type detection (`pnpm review`). THEME-015 checks block markup in templates, parts and patterns against `src/data/core-blocks.json`, a snapshot generated from the pinned `@wordpress/block-library` dev dependency (refresh with `pnpm --filter @stratawp/theme-review blocks:snapshot` after bumping it)
- **packages/headless**: REST API client, React hooks, Next.js utilities
- **packages/create-stratawp**: Theme creation CLI (bundled templates)
- **packages/mcp**: MCP server exposing generators (block, component, template, part and pattern), the component catalog and read-only review, screenshot and `bake_plan` tools (`bake_plan` reads local sites only; it never opens an SSH session)
- **plugins/strata-advanced-content**: Companion plugin that registers the advanced theme's portfolio, team, testimonial and case-study content types (themes must not register content types; the review's THEME-010 flags it). A byte-identical copy is bundled at `packages/cli/templates/plugins/strata-advanced-content`, and `create-stratawp` offers to copy it into a linked WordPress site. Edit the `plugins/` copy and mirror it to the bundled one (a test enforces they match)
- **examples/**: Production-ready theme examples (basic, advanced, store). They are the source of the CLI's bundled templates: `packages/cli/scripts/sync-templates.mjs` (`pnpm --filter @stratawp/cli sync:templates`, also run on `prepack`) generates `packages/cli/templates/{basic,advanced,store}-theme` from them, keeping only the templates' own AI protocol files, `.wp-env.json` and pnpm settings (`TEMPLATE_ONLY` in that script). Edit the example, then run the sync; CI fails when a template differs from what the sync writes

### PHP Component Architecture

StrataWP uses a component-based architecture inspired by a prior-art WordPress starter theme (GPL):

1. **Theme class** (`packages/core/src/Theme.php`):
   - Singleton pattern managing all components
   - Validates components implement `ComponentInterface`
   - Initializes components via `initialize()` method

2. **Component pattern**:
   - All components implement `ComponentInterface` with `get_slug()` and `initialize()`
   - Optional `TemplatingComponentInterface` for components with template tags
   - Located in `packages/core/src/Components/` and theme-specific `inc/Components/`

3. **Default components**:
   - **Setup**: Theme supports, post thumbnails, theme-only patterns, content width from theme.json, one valid list for a menu of pages
   - **Assets**: Enqueue scripts/styles, manifest integration
   - **Blocks**: Block registration and patterns
   - **BlockStyles**: The `columns-reverse`, `shadow-light`, `shadow-solid` and `hidden-mobile` block styles, plus per-block core CSS, in both the editor canvas and the front end
   - **Performance**: Resource hints (filter-driven), async/defer scripts, WP bloat removal
   - **Accessibility**: Skip link focus fix, aria-current on nav items, screen-reader styles
   - **ImageSizes**: Responsive image `sizes` tuning for better LCP/CLS, plus the `strata_picture()` template tag and `<picture>` output for `core/image` blocks pointing at the theme's `dist/images/`, which serve the AVIF/WebP siblings and the `srcset` width variants the Vite image step builds from `src/images`
   - **Updates**: GitHub-based theme update notifications in WordPress dashboard

4. **Theme initialization** (in `functions.php`):

   ```php
   // Core ships in the theme; its autoloader needs no Composer.
   require_once __DIR__ . '/vendor/stratawp/core/autoload.php';
   stratawp_autoload_psr4( 'MyTheme\\', __DIR__ . '/inc/' );
   $theme = new \StrataWP\Theme([
       new \StrataWP\Components\Setup(),
       new \MyTheme\Components\CustomComponent(),
   ]);
   $theme->initialize();
   ```

5. **Block styles and per-block core CSS** (`packages/core/src/Components/BlockStyles.php`): plain CSS for a core block goes in `assets/css/blocks/core/<block>.css` (for example `navigation.css` styles `core/navigation`). BlockStyles enqueues each file with `wp_enqueue_block_style` (handle `stratawp-core-<block>`, or `stratawp-child-core-<block>` for a child theme's copy, which loads after the parent's), so WordPress loads it only with the block and in the editor canvas as well as on the front end. The four block styles carry their CSS inline through `register_block_style`; add, change or remove styles with the `stratawp_block_styles` filter, which receives a list of `blocks`, `name`, `label` and `inline_style` entries. The built editor stylesheet reaches the canvas only through `add_editor_style` (Assets); nothing is enqueued page-level in wp-admin.

### Core Filters and Content Width

- `stratawp_theme_patterns_only` (default `true`): editors see only the theme's patterns. Return `false` to bring back core and Pattern Directory patterns.
- `$content_width` comes from `theme.json` `contentSize` when it is in pixels (640px in the bundled themes), and falls back to 1200 otherwise. It is still filterable with `stratawp_content_width`.
- `stratawp_console_credit` (default `false`): return `true` and StrataWP prints "This site proudly runs on the StrataWP theme framework" to the browser console on the front end (through `wp_print_inline_script_tag`, so CSP nonce filters apply), whatever components the theme lists. It names no version, so visitors cannot match a site to a release. `StrataWP\Theme::VERSION` is kept equal to the `@stratawp/cli` package version by a test, so bump both together.

### Component Extensibility

The Theme constructor applies a `stratawp_theme_components` filter, allowing child themes and plugins to add, remove, or replace components:

```php
// In a child theme's functions.php
add_filter('stratawp_theme_components', function(array $components): array {
    // Add a custom component
    $components[] = new My_Custom_Component();

    // Remove a component
    $components = array_filter($components, fn($c) => $c->get_slug() !== 'analytics');

    return $components;
});
```

### Accessibility Component

Located in `packages/core/src/Components/Accessibility.php`. Included in default components.

Features:

- **Skip link focus fix**: Inlined JavaScript in footer for older-browser focus management
- **aria-current="page"**: Added to current items in classic `wp_nav_menu`/`page_menu` navigation via `nav_menu_link_attributes` and `page_menu_link_attributes` filters (the `core/navigation` block sets `aria-current` on the active item itself)
- **Screen reader styles**: Inlined `.screen-reader-text` CSS utility (available before stylesheets load)

Front-end accessibility is enforced in CI: the `a11y.yml` workflow runs axe-core via Playwright against each built example theme (basic, advanced and store, one matrix job per theme), plus a basic theme scaffolded from the packed CLI and checked with basic-theme's specs (`scaffold-basic`, set up by `.github/actions/scaffold-site`), on wp-env and fails on any WCAG 2.1 A/AA violation (run locally with `pnpm test:e2e`).

### Updates Component (GitHub-Based Theme Updates)

Located in `packages/core/src/Components/Updates.php`.

Checks a GitHub repository for new releases and integrates with WordPress's built-in theme update system. When a newer version is found, WordPress displays an update notification in the dashboard with a one-click "Update Now" button.

Usage in `functions.php`:

```php
use StrataWP\Components\Updates;

new Updates('owner/repo', 'theme-name.zip');
```

Parameters:

- `$repository`: GitHub repository in "owner/repo" format
- `$zip_asset_name`: Expected zip filename in release assets (optional, falls back to any .zip)

How it works:

1. Hooks into `pre_set_site_transient_update_themes` to check GitHub releases
2. Compares release tag version against `style.css` Version header
3. If newer, injects update data into WordPress transient
4. WordPress shows standard "Update available" UI
5. One-click update downloads the zip and its `<zip>.sha256` asset through the WordPress HTTP API (`upgrader_pre_download`), and refuses the update with a `WP_Error` if the SHA-256 does not match or the checksum asset is missing
6. Signed releases (opt-in): with a base64 Ed25519 public key (third constructor argument, or the `stratawp_update_public_key` filter), the zip must also have a valid `<zip>.sig` (base64 detached signature, `sodium_crypto_sign_verify_detached`), failing closed. Releases missing the checksum, or the signature while a key is set, are not offered. Without a key the update notice says the update is checksum-only. `scripts/release-sign.mjs` (`keygen`, `sign <zip>`) makes keys and signatures

Cache: Results cached for 6 hours in one WordPress transient per repository (`Updates::cache_key_for()`, `stratawp_github_release_<md5>`).

Requirements:

- GitHub releases must use semantic version tags (e.g., `v1.0.0` or `1.0.0`)
- A built theme `.zip` must be attached as a release asset, with its checksum as `<zip name>.sha256` (`sha256sum` output or a bare digest)
- Themes that configure a public key also need `<zip name>.sig`; `release-theme.yml` signs with the `STRATAWP_RELEASE_SIGNING_KEY` secret and skips signing, with a warning, until it exists
- Private repositories: define `STRATAWP_GITHUB_TOKEN` (sent to `api.github.com` only)
- See the GitHub Actions release workflow section below for automating zip creation

### Vite Plugin Architecture

The `@stratawp/vite-plugin` provides WordPress-specific features:

1. **Block auto-registration**:
   - Scans `src/blocks/` for `block.json` files
   - Generates `inc/blocks-generated.php` as a data file (a returned array of block directories under `dist/blocks`), which core registers inside the `init` callback; an old-style generated file that registers blocks itself keeps working
   - Matches entry points to block.json files
   - Maps `@wordpress/*` imports to the `wp.*` globals with an in-house externals mapping, and builds each block as an IIFE into `dist/blocks/[block-name]/`
   - Removes `dist/blocks/<name>` folders with no block in the build, so a deleted block stops shipping; `stratawp bundle` also copies only the `dist/blocks` folders `inc/blocks-generated.php` lists
   - In `pnpm dev`, a change rebuilds only the blocks (and the editor script) whose folder holds the changed file or whose last build imported it (`planRebuild`, from the source files each `compileWpScript` returns); files outside `src/blocks` that a build imported are watched too. Everything is rebuilt when a block is added or removed, or the changed file belongs to no block

2. **PHP Hot Module Replacement**:
   - WebSocket server in Vite dev mode
   - Watches PHP files, templates, theme.json
   - Client-side script reloads page on PHP changes

3. **WordPress manifest**:
   - Generates WordPress-compatible asset manifest
   - Maps Vite assets to WordPress `wp_enqueue_*` calls
   - Includes dependency and version information

4. **Design tokens** (`tokens` option, off by default):
   - `tokens: true` writes the theme.json presets to `dist/tokens.json` and `dist/tokens.css` for a headless frontend
   - `tokens: { source: true }` first generates theme.json's palette, gradients, shadows, font sizes, font families and spacing sizes from W3C DTCG files in `tokens/` (at build and dev start, and on change in dev), with WCAG AA contrast and core-slug warnings; a broken token file fails the build, and so does contrast below AA when `CI` is set (opt out with `STRATAWP_CONTRAST=warn`). The generator comes from `@stratawp/cli/tokens`, bundled at build time (a devDependency), so themes do not install the CLI

5. **Performance optimization**:
   - Build-time image optimization (sharp): raster compression + sibling AVIF/WebP + SVGO, plus narrower copies for `srcset` in every format (`images.widths`, default `[320, 640, 960, 1280, 1920]`, only widths below the image's own; `hero-640w.avif`), which core's `strata_picture()` and the `core/image` filter list with `w` descriptors and a `sizes`. The examples keep their sample images in `src/images` and their patterns point at `dist/images`
   - Vendor/WordPress chunk splitting (manualChunks)
   - Performance budgets (`plugins/budgets.ts`): every production build prints the gzip size of the `main` entry's scripts (with their static imports), their CSS and each `dist/blocks/<name>`'s front-end files; `performance.budgets: { js, css, blocks }` (bytes) sets limits, and a size over its limit is a warning, or a build failure in CI unless `STRATAWP_BUDGETS=warn`
   - Dev-server pre-bundling: `optimizeDeps.include` lists only the WordPress packages the theme can resolve (`resolvableDependencies` in `utils/optimize-deps.ts`), so a package the theme does not install (the templates have no `@wordpress/data`) causes no "Failed to resolve dependency" warning
   - Resource hints are filter-driven:
     - `stratawp_dns_prefetch_hints`: Array of URLs for DNS prefetch (empty by default)
     - `stratawp_preconnect_hints`: Array of URLs or `['href' => '...', 'crossorigin' => true]` for preconnect (empty by default)
     - `stratawp_defer_scripts`: Array of script handles to defer

### CLI Command Structure

Commands in `packages/cli/src/commands/`:

- **block.ts**: Generate Gutenberg blocks (`stratawp block:new <name> [--js] [--static] [--interactive | --view-script] [--php-only [--attr name:type ...]] [--force]`). The default is a dynamic TypeScript block; `--js` writes `index.js`/`edit.jsx` (and `save.jsx`, `view.js`), `--static` writes `save.tsx` and no `render.php`, `--view-script` adds a classic `viewScript` (`view.ts`). `--interactive` cannot be combined with `--static` or `--view-script`. `--php-only` writes only `block.json` (with `supports.autoRegister`, no `editorScript`), `render.php` and `style.css`, takes `--attr name:type` (string, number, integer or boolean; repeatable) for its attributes, and cannot be combined with any script option; WordPress 7.0+ registers such a block in the editor from the server (older versions register it on the server only, so it cannot be inserted), and the Vite plugin writes no `block-attributes.ts` for a block without `editorScript`. It refuses to write when `src/blocks/<slug>` already exists (exit code 1, nothing written); `--force` replaces the block. `scripts/scaffold-smoke.sh` builds every variant in a scaffolded theme and checks WordPress registers it
- **component.ts**: Generate PHP components (`stratawp component:new`)
- **template.ts**: Generate FSE templates (`stratawp template:new`). Names starting `single-`, `archive-` or `taxonomy-` keep their underscores (`single-case_study.html`), since WordPress looks for the post type or taxonomy key exactly; other names are kebab-case
- **part.ts**: Generate block template parts (`stratawp part:new <name> --type=header|footer|sidebar|content|custom`): writes `parts/<slug>.html` in native blocks and registers it in `theme.json` `templateParts` (area `header` or `footer` for those types, `uncategorized` otherwise)
- **pattern.ts**: Generate block patterns (`stratawp pattern:new <name> [--category <slugs>] [--block-types <names>] [--inserter false] [--force]`): writes `patterns/<slug>.php` with a header (Title, Slug `<text domain>/<slug>`, Categories, default `featured`, optional Block Types and `Inserter: no`) and starter markup in native blocks, strings through `esc_html_e()` in the theme's text domain (style.css `Text Domain`, else the theme slug) and PHP comments as section dividers. It refuses to overwrite an existing pattern unless `--force`. The MCP `scaffold_pattern` tool wraps the same generator
- **fonts.ts**: Self-host a Google Fonts family (`stratawp fonts:add <family> [--weights 400,700] [--styles normal,italic] [--subsets latin] [--fallback serif] [--force]`, code in `src/fonts/`): fetches the css2 stylesheet (with a browser User-Agent so it lists woff2) and downloads the woff2 files (https only, the bake caps of 5 MiB a file and 25 MiB a run) into `assets/fonts/` with core's self-hosted naming (`<slug>.woff2` / `<slug>-italic.woff2` for a variable font with a weight range, `<slug>-<weight>[-italic].woff2` for static weights; more than one subset puts the subset after the slug and adds `unicodeRange`), plus the family's licence from the google/fonts repo (`ofl/<dir>/OFL.txt`, `apache/<dir>/LICENSE.txt` or `ufl/<dir>/UFL.txt`) as `LICENSE-<Family>.txt`, warning when none is found. Without `--fallback`, a new family's generic fallback follows the `category` in its google/fonts `METADATA.pb` (`sans-serif` with a warning for `DISPLAY` or when it cannot be read). It adds the family with `fontFace` entries (`fontDisplay: swap`, `file:./assets/fonts/...` sources only) to `theme.json`, or to the font family token when the theme has `tokens/` (then regenerates `theme.json`, through `bakeIntoTokens`). Everything is downloaded before anything is written; a font or licence file with different bytes is refused unless `--force`, and a rerun changes nothing
- **design-system.ts**: Setup Tailwind/UnoCSS (`stratawp design-system:setup`)
- **deploy/**: Deployment system (SFTP/FTP/SSH, setup, test, list, post-deploy hooks, validation)
- **deploy/sync-templates.ts**: FSE template sync via WP-CLI over SSH (`stratawp sync:templates`)
- **sync.ts**: Database sync between environments (`stratawp sync:db:pull`, `sync:db:push`)
- **bake.ts**: Plan how Site Editor edits differ from theme files (`stratawp bake:plan`), bake templates and parts into theme files (`stratawp bake`), and clear the queued database copies (`stratawp bake:clear`)
- **rollback.ts**: Restore an SSH environment's theme from a server backup (`stratawp rollback <env> [snapshot] [--force]`) and snapshot management (`stratawp rollback:list`, `rollback:diff`, `rollback:mark-stable`)
- **update.ts**: Package updates (`stratawp update`, `stratawp update --check`)
- **theme-review.ts**: Review a theme against the WordPress.org guidelines (`stratawp theme:review [dir] --json --strict --type`)
- **screenshots.ts**: Capture viewport screenshots of a running site (`stratawp screenshots --routes --widths --out --base-url`)
- **critical.ts**: Extract above-the-fold CSS from rendered pages into `dist/critical/critical.css` with beasties (`stratawp critical --url <url> [--url ...] --dist --out`), which the core `CriticalCss` component inlines
- **tokens.ts**: Generate theme.json's palette, gradients, shadows, font sizes, font families and spacing sizes, plus `--wp--preset--*` CSS custom properties (`dist/tokens.css`), from W3C DTCG files in `tokens/` (`stratawp tokens [--check] [--strict] [--css <file> | --no-css] [--tokens <dir>]`). Only those six lists are rewritten, in place (`setValueAtPath` in `utils/theme-json-edit.ts`); WordPress-only data (fluid sizes, `clamp()` sizes, `fontFace`, gradient angles, contrast pairs) sits in `$extensions["org.wordpress"]`. Checks WCAG AA contrast on the declared pairs and on the pairs theme.json `styles` implies (root text on background, element text such as links, buttons and headings on their background; translucent colours are composited), and warns on slugs WordPress drops as core defaults. Contrast below AA is an error in CI (`stratawp tokens` exits 1, the Vite build fails) and in `stratawp bundle` (stops before building); `STRATAWP_CONTRAST=warn` turns the gate off. Themes without `tokens/` are not checked. The generator is exported from `@stratawp/cli/tokens` and bundled into the Vite plugin (`tokens: { source: true }`); see `docs/design-tokens.md`. The basic example's `tokens/` reproduces its theme.json byte for byte (a test enforces it)

Each command uses:

- `prompts` for interactive CLI
- `fs-extra` for file operations
- `chalk` for colored output
- `ora` for spinners

### Beta features

`bake`, `deploy` (with `deploy:*` and `rollback`), `sync` and the headless frontend are beta. `utils/beta.ts` holds the list: `program.ts` prefixes those commands' `--help` descriptions with `[beta]` and, in a `preAction` hook, prints one line on stderr the first time each feature runs in a theme (remembered in the theme's `.stratawp/beta-notices.json`, which the scaffolded `.gitignore` ignores; outside a theme folder it prints every time). `create-stratawp` labels the headless choice and prints the same line for it. The README's Stability section says what is stable and what is beta.

### Deployment System

Located in `packages/cli/src/deployers/`:

- **base.ts**: Abstract base class with full deploy lifecycle (connect → backup → upload → delete orphans → postDeploy → validate → disconnect)
- **ftp.ts**: SFTP/FTP deployment via `ssh2-sftp-client` and `basic-ftp`
- **ssh.ts**: SSH/rsync deployment via `node-ssh` with post-deploy hooks, validation, backup cleanup, and template sync
- **git.ts**: Git-based deployment (future)

Environments can also be `type: "local"`, which bake reads through a local WP-CLI: `wpCli` is the command (split on whitespace, for example `wp` or `npx wp-env run cli wp`) and `wpPath` is optional. `stratawp deploy` refuses a `local` environment.

```bash
stratawp bake:plan production [--only templates,parts,patterns,styles] [--json] [--theme slug]
```

`bake:plan` is read-only and runs from a theme directory (never the monorepo root). It reads Site Editor templates, template parts and Global Styles with `wp eval` and reports where they differ from the theme files. `wp eval` loads the site's plugins, so their notices can appear in the output; the reader takes its JSON from between markers. The building blocks are exported from `@stratawp/cli/bake`.

```bash
stratawp bake production [--only templates,parts,patterns] [--dry-run] [--yes-to-safe] [--accept-suggested] [--force] [--theme slug]
```

`bake` bakes Site Editor templates and parts into `templates/` and `parts/`, and synced patterns (`wp_block`) into `patterns/<slug>.php` (plan, decide, prepare, uncommitted check, staged all-or-nothing write, then a theme review of the written files). It never writes to the site: baked and cleared database copies are only queued in `.stratawp-bake.json` (`pendingClear`), and `stratawp bake:clear` or `deploy` clears them (see below). It refuses to overwrite files with uncommitted git changes unless `--force`, and `--dry-run` reports them as a warning instead. Interactively, non-conflict items get a yes/no question and only conflicts offer database / file / skip / show both. Without a TTY, conflicts, safe items without `--yes-to-safe` and suggestions without `--accept-suggested` are all left unresolved and the exit code is 1. A theme without `theme.json` gets the baked file but no registration: bake never creates `theme.json` and prints the entry to add. `bake` also bakes Global Styles (`--only styles`) into `theme.json`: it needs an existing `theme.json` with `"version": 3` (otherwise the styles item is refused) and rewrites only the `settings` and `styles` values, keeping the file's indentation, line endings and key order. In a theme with `tokens/`, preset changes to the lists the tokens own (palette, gradients, shadows, font sizes, font families, spacing sizes) are written back to the token files instead and `theme.json` is regenerated from them (`bakeIntoTokens` in `bake/tokens.ts`, `writeBackPresets` in `tokens/write-back.ts`); an aliased token is reported as a conflict, not overwritten, and `bake:plan` shows these as `presets → tokens/<file>.json` (see `docs/design-tokens.md`). A baked pattern file has a `Title`, a `Slug` of `<text domain>/<slug>` (the theme slug when `style.css` has no `Text Domain`) and a `Baked from: wp_block <id>` header, then the portable markup. Only the markup after the header is compared with the database copy; the file hash in the manifest covers the whole file, header included (`hashVersion: 2`), so a hand-edited header blocks a clear until the next bake. Entries recorded before that (no `hashVersion`) are still checked against the markup only, and the next bake that writes the manifest rewrites each one whose file is unchanged. In every template, part and pattern a bake writes, a `wp:block` whose only attribute is a `ref` to a pattern the theme holds after the run (baked or kept now, or already in step) becomes `<!-- wp:pattern {"slug":"<text domain>/<slug>"} /-->`. A ref with pattern overrides is kept and flagged. Every unsynced pattern is listed in `notBaked` (`kind: "unsynced-pattern"`) with what to do instead, whatever `--only` selects. A synced pattern is listed in `notBaked` with the reason, and never planned, when its slug is not plain, when `patterns/<slug>.php` exists without its `Baked from` header, when another pattern file registers the slug, or when its content holds `<?`. The plan's `patterns` lists every bakeable pattern's id, key, slug and status, whatever `--only` selects. Spec: `docs/superpowers/specs/2026-12-15-bake-synced-patterns.md`. Fonts are baked with the styles, templates, parts and patterns that use them, so `--only fonts` is rejected with a message saying so. Only local font files are written: Font Library files are read from the site with `wp eval`, and hosted fonts are downloaded (https only, 5 MiB a file, 25 MiB a run, `woff2`/`woff`/`ttf`/`otf`), into `assets/fonts/` and referenced as `file:./assets/fonts/<file>`, so font sources never carry a remote URL. A `file:./` source the record already points at a font file in the theme (a style variation's subfolder, for example) is kept as it is. A font that cannot be copied is flagged and its family is left out; the next `bake:plan` lists it again until it is fixed, and flags never change the exit code. Other URLs in the Global Styles record (background images, custom CSS `url()` and `@import`) are flagged, not rewritten: they are written into `theme.json` as they are and tracked as open flags, which the next `bake:plan` rescans in `theme.json`. A flat preset list in the record counts as the `custom` origin (upserted by slug). An existing font file with different bytes is flagged, not overwritten. Parts of the Global Styles record that `theme.json` cannot hold (WordPress default presets) are reported, not baked, and unused installed fonts are listed and not copied. `--dry-run` fetches nothing and lists each font copy with its source, the `theme.json` top-level keys it would touch, the reported items and the unused fonts.

```bash
stratawp bake:clear production [--yes] [--dry-run] [--verbose] [--theme slug]
stratawp deploy production --clear-baked
```

Clearing removes the database copies that `bake` queued in `pendingClear`, so the theme files take effect. `bake:clear` asks first (default no) in a TTY; without one it needs `--yes`, otherwise it prints what is waiting and exits 1. `deploy` runs the same clear after a successful upload and validation, and asks in a TTY; `--clear-baked` confirms without asking. `deploy --force` doesn't confirm the clear: it only skips the upload confirmation, so in a TTY the clear still asks, and without a TTY nothing is cleared unless `--clear-baked` is passed (the deploy just reports how many copies are waiting). `--dry-run` lists what would be cleared and changes nothing; on `deploy` it reads the site to do so, so it can wait for the read timeout when the host is slow or unreachable. An `ftp` environment skips clearing with a note, and `deploy` uses the theme folder's name as the theme slug (there is no `--theme` on deploy). Template, part and synced pattern posts go to the trash, and `Global Styles` is reset to `{"version":3,"isGlobalStylesUserThemeJSON":true}`, which is what "Reset styles" saves; `--verbose` also prints an equivalent one-line JSON backup of the old record (not a byte-identical copy, and never written to a file). Restore a template with `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'` (WP-CLI has no `wp post untrash`; leaving the trash restores the post's original slug, and WordPress untrashes to draft, so the publish step restores the published status); list trashed ones with `wp post list --post_type=wp_template,wp_template_part,wp_block --post_status=trash` (restore a synced pattern with a template that used it: the template's database copy refers to it by ID). Undo a Global Styles reset from the Site Editor's Styles revisions (the reset is saved as a revision), or from the `--verbose` backup. If `EMPTY_TRASH_DAYS` is 0 the trash is disabled, so templates and parts are not cleared and are reported as failed. Skipped, and kept in the queue: items edited again since the bake (checked against the hash bake saw, and again on the site); items whose inlined menu was edited since it was inlined, whatever their status (`bake:plan` keeps listing the menu while the key is queued; run `bake` first: an unchanged file is refreshed, and a file changed since the bake is a conflict, where the database answer re-inlines the menu and the file answer keeps the file's links and accepts the menu); Global Styles while a styles bake would still change `theme.json`, copy or flag a font, or report parts `theme.json` cannot hold such as WordPress default presets (not checked when styles was resolved to clear); items with no theme file; synced patterns that a post or a template not cleared in the same run still uses (the reader's `usedBy`; the PHP clears patterns last and checks the uses again, then drops the theme's pattern file cache); and templates, parts and patterns whose file changed since the bake (`sha256(normalise(file))` against the item's `fileHash` in the manifest; run `bake` again, which records the new hash; not checked when the manifest has no `fileHash` for the key, and Global Styles rely on the `theme.json` check above instead). If none of the queued items are found on the site, nothing is dropped, `bake:clear` exits 1 (a deploy still succeeds), and the warning suggests checking `--theme` and the environment and names the keys to remove from `environments.<env>.pendingClear` by hand if they really are gone; otherwise items already gone are dropped. After a `deploy` clear that cleared something, the WordPress cache is flushed again on `ssh` environments unless `postDeploy.clearCache` is false (a failed flush never fails the deploy); `bake:clear` prints a note to flush page caches. If the manifest cannot be written after a clear, the cleared items are still printed with the keys to remove from `pendingClear` by hand. Commit `.stratawp-bake.json` after clearing. `.stratawp-bake.json` and `.stratawp-bake-staging/` are never uploaded. Workflow: `bake:plan`, `bake`, commit, `deploy` (clears), commit the manifest.

Supported deployment types:

- **SFTP**: Secure file transfer, recommended for shared hosting
- **FTP**: Standard file transfer (less secure)
- **SSH/rsync**: For VPS/cloud servers with SSH access, supports key-based auth and rsync for faster transfers

Configuration stored in:

- Project: `.stratawp-deploy.json`. `deploy:setup` saves here when run in a theme folder (`isThemeDirectory`: a `style.css` with a `Theme Name` header), so themes never share environments; the first time, it offers to copy picked environments (and `defaults`) from the global file, because a project file hides the global one
- Global: `~/.stratawp/deploy-config.json`. Read only when there is no project file (`load()`), so older setups keep working; `deploy`, `rollback`, `sync:templates` and `bake:clear` refuse a global environment whose `remotePath` does not end in the theme's folder name (`globalFallbackRefusal`) unless `--use-global-config` is passed; `deploy:setup` writes it only outside a theme folder, and prints which file it wrote either way. `deploy:list` names the file it read
- Environment variables: `.env` file. `deploy:setup` saves passwords and SSH key passphrases only as `${STRATAWP_DEPLOY_<ENV>_PASSWORD}` / `_PASSPHRASE` references (`deploySecretVar`); what is typed at its prompts is used for the connection test only

Commands:

```bash
stratawp deploy:setup         # Interactive configuration
stratawp deploy production    # Deploy to environment
stratawp deploy:test production  # Test connection
stratawp deploy:list          # List environments

# FSE Template Sync
stratawp sync:templates production --all       # Sync all FSE templates
stratawp sync:templates production --template=home  # Sync specific template
stratawp sync:templates:list production        # List local vs remote templates
```

SSH-specific features:

- Password or private key authentication (with optional passphrase via env var)
- rsync for efficient bulk file transfers with proper SSH key args (`-i`, `-o StrictHostKeyChecking=no`)
- **Post-deploy hooks**: Cache flush, OPcache reset, backup cleanup, custom WP-CLI commands
- **Post-deploy validation**: File existence checks, WP-CLI health check, HTTP health check
- **Backup auto-cleanup**: Keeps only N most recent backups (configurable via `backup.keepLast`, default 3)
- **Backups outside the web root**: `~/.stratawp-backups/<slug>` in the SSH user's home, or the environment's `backupPath`; `rollback` still reads the old `<themes dir>/.stratawp-backups/<slug>` location
- **FSE template sync**: Sync Site Editor templates via WP-CLI over SSH
- Server-side backup/restore operations

Deploy config options:

```json
{
  "backup": { "enabled": true, "keepLast": 3 },
  "backupPath": "~/.stratawp-backups/my-theme",
  "postDeploy": {
    "clearCache": true,
    "resetOpcache": true,
    "wpCliCommands": [],
    "wpRootPath": "/custom/wp/root"
  },
  "deleteRemoved": true,
  "localWpCli": "/path/to/wp"
}
```

### Sync System

Located in `packages/sync/`:

- **database/dump.ts**: DatabaseDumper class - exports MySQL to SQL
- **database/restore.ts**: DatabaseRestorer class - imports SQL with URL replacement
- **database/url-replace.ts**: UrlReplacer - handles PHP serialized string URL replacement
- **snapshots/manager.ts**: SnapshotManager - creates/manages deployment snapshots
- **diff/index.ts**: DiffEngine - compares files and SQL dumps

Configuration stored in:

- Project: `.stratawp-sync.json` (environment database configs)
- Snapshots: `.stratawp-snapshots/` directory

Commands:

```bash
# Database sync
stratawp sync:db:pull production    # Pull remote DB to local
stratawp sync:db:push staging       # Push local DB to remote

# Rollback commands
stratawp rollback:list              # List all snapshots
stratawp rollback:diff 1 2          # Compare snapshots
stratawp rollback:mark-stable 1     # Mark snapshot as stable
```

Key features:

- **PHP Serialized URL Replacement**: Correctly recalculates string lengths when replacing URLs
- **Automatic Backups**: Creates backup before any database restore
- **Pre-deploy Snapshots**: Deploy command snapshots the local theme files before deployment (theme files only, no database; `stratawp rollback` restores the server-side SSH backup instead)
- **Compressed Storage**: Theme as tar.gz, database as gzip SQL

### Update System

Located in `packages/cli/src/utils/update-checker.ts`:

- Queries npm registry for latest @stratawp/\* package versions
- Caches version data in `~/.stratawp/update-cache.json` (1-hour TTL)
- Compares the installed version (`node_modules/<pkg>/package.json`, else the range's minimum) with the registry's latest; `workspace:`, `file:` and git dependencies are skipped
- `update` runs `pnpm add [-D] <pkg>@^<latest>`, which rewrites the range in package.json, so 0.x minors and majors are crossed too; it then prints each package's installed version before and after, and exits 1 when the install fails or a package did not reach the latest the check reported

Commands:

```bash
stratawp update                  # Check and apply updates interactively
stratawp update --check          # Check for updates without applying
stratawp update --force          # Apply all updates without prompts
```

Dev server notifications:

- Vite plugin shows update notifications when dev server starts
- Configure via `updateNotification.enabled` option in vite.config.ts

### Block Theme (FSE) Structure

Themes follow WordPress Block Theme conventions:

- **theme.json**: Global styles, settings, color palettes, typography
- **templates/**: Block templates (index.html, single.html, page.html, etc.)
- **parts/**: Reusable template parts (header.html, footer.html, sidebar.html)
- **patterns/**: Block patterns in PHP files with header comments
- **src/blocks/**: Custom Gutenberg blocks (auto-registered by Vite plugin)
- **src/js/**: JavaScript entry points (main.ts, editor.ts)
- **src/scss/ or src/css/**: Stylesheets

### TypeScript & Build Process

1. **Entry points** defined in `vite.config.ts`:

   ```ts
   build: {
     rollupOptions: {
       input: {
         main: './src/js/main.ts',
         editor: './src/js/editor.ts',
       }
     }
   }
   ```

2. **Block compilation**:
   - Each block in `src/blocks/[block-name]/` has:
     - `block.json`: Block metadata
     - `index.tsx`: Registers the block (`registerBlockType` with `edit` and `save: () => null`)
     - `edit.tsx`: Edit component (the editor UI)
     - `render.php`: Front-end output, rendered on the server
   - Compiled to `dist/blocks/[block-name]/` (`index.js`, `index.asset.php`, `block.json`, `render.php`), so registration reads from `dist`
   - Blocks are dynamic by default: `render.php` renders on the server and `save` returns `null` (a `--static` block has a `save` component instead)
   - Block scripts and styles are enqueued from the compiled `block.json` and its `*.asset.php` files, not from the theme manifest
   - `viewScriptModule` with a `file:` source (for example `view.ts`) builds as an ES module: `@wordpress/*` imports such as `@wordpress/interactivity` stay external module imports, and `view.asset.php` lists their module ids. Use it for Interactivity API stores (`stratawp block:new <name> --interactive` scaffolds one); `viewScript` still builds a classic script
   - `src/js/editor.ts` is compiled separately and loaded only in the block editor, never on the front end

3. **Output**:
   - Builds to `dist/` directory
   - WordPress enqueues from `dist/` via manifest
   - Source maps in development mode

## Key Conventions

### File Organization

- **PHP Components**: Must be in `inc/Components/` and extend `ComponentInterface`
- **Blocks**: Must be in `src/blocks/[block-name]/` with `block.json`
- **Templates**: Must be in `templates/` as `.html` files
- **Parts**: Must be in `parts/` as `.html` files
- **Patterns**: Must be in `patterns/` as `.php` files with header comments

### Naming Conventions

- **Block namespaces**: Use theme slug (e.g., `forge-basic/hero`)
- **Component slugs**: Kebab-case (e.g., `custom-post-types`)
- **CSS classes**: Follow WordPress conventions or BEM methodology
- **File names**: Kebab-case for JS/TS, PascalCase for PHP classes

### WordPress Integration

- **Vite dev server**: Runs on `localhost:3000` by default
- **HMR connection**: while `pnpm dev` runs, the Vite plugin writes the dev-server URL to `dist/hot` (deleted when it stops). Core `Assets` reads it when `WP_ENVIRONMENT_TYPE` is `local` and loads the Vite client and `src/js/main.ts` from the dev server instead of the built entries; no HTTP request is made. The `devServer.url` plugin option sets the URL for Docker setups, and `vite.config.ts` binds the server to `localhost`
- **Manifest loading**: `functions.php` loads assets from manifest in production
- **CORS**: the Vite plugin (`plugins/dev-server-security.ts`) sets `server.cors` to `LOCAL_DEV_ORIGIN` (localhost, `*.localhost`, `*.local`, `*.test`, `*.ddev.site`, `*.lndo.site`, loopback) when the theme sets none, so a local WordPress site can load the dev server's module scripts and other websites cannot read its responses. It also adds StrataWP's config files (`.stratawp-*.json`), `.env` files, `auth.json` and SQL dumps to `server.fs.deny`, so they are never served, and warns about `server.cors: true`. A site on another local domain sets `server.cors: { origin: [LOCAL_DEV_ORIGIN, 'https://my-site.dev'] }` (import `LOCAL_DEV_ORIGIN` from `@stratawp/vite-plugin`)

## Package Manager

This project uses **pnpm** exclusively:

- Workspace protocol for local dependencies: `"@stratawp/vite-plugin": "workspace:*"`
- Turbo pipeline for parallel builds and caching
- Never use `npm` or `yarn` - always use `pnpm`

## Development Workflow

### Creating a New Theme

```bash
# From anywhere (not in WordPress directory)
npx create-stratawp my-theme

# Follow prompts for:
# 1. Theme configuration (name, description, author; the author defaults to
#    `git config user.name`, else "Your Name", never the template's own author)
# 2. Site type: standard WordPress, or headless (theme as CMS plus a Next.js frontend in <slug>-frontend/)
# 3. Template selection (basic, advanced, store, minimal; headless offers basic and advanced)
# 4. CSS framework, minimal template only (vanilla, Tailwind, UnoCSS)
# 5. WordPress linking (auto-detected for Local by Flywheel, MAMP)
# 6. Advanced template only: offer to install the strata-advanced-content companion plugin into the linked site

cd my-theme
pnpm dev
```

### Adding Components

```bash
# Generate a new PHP component
stratawp component:new Analytics --type=feature

# Generate a new block
stratawp block:new hero --styleFramework=tailwind

# Generate template
stratawp template:new about --type=page

# Generate template part
stratawp part:new sidebar --type=sidebar

# Generate block pattern
stratawp pattern:new newsletter-signup --category=call-to-action
```

### Testing

```bash
# Run unit tests
pnpm test

# Core integration tests (WordPress PHPUnit suite in wp-env; WP 6.7 and latest in CI)
(cd packages/core/tests/Integration && composer install) && pnpm exec wp-env start && pnpm test:core:integration

# Run accessibility e2e (axe-core + Playwright, WCAG 2.1 A/AA)
# Requires a running wp-env: pnpm exec wp-env start && pnpm exec wp-env run cli wp theme activate basic-theme
pnpm test:e2e

# Stylelint gate (nesting depth, specificity, custom-property naming)
pnpm lint:css

# Cross-browser smoke tests on wp-env (Chromium locally; all three engines in CI)
pnpm test:smoke

# Opt-in visual compare (Chromium), run inside a theme (for example examples/basic-theme).
# Baselines must be recorded on CI first (Visual workflow, mode record); the first run without them fails
cd examples/basic-theme && pnpm test:visual

# Editor parity (needs a running wp-env with the theme active): seed the pattern pages, then compare
# computed styles between the front end and the block editor. Report-only
pnpm parity:seed && pnpm test:parity

# Script module chunks (needs a running wp-env): the e2e fixture theme's entry imports one shared chunk;
# asserts the chunk is requested once and its modulepreload URL equals the import URL (Chromium)
pnpm exec wp-env run cli wp theme activate stratawp-chunk-fixture && pnpm test:module-chunks

# Theme review of all three examples and all three templates
pnpm build && pnpm review
```

`pnpm parity:seed` creates (or reuses) one page per pattern and prints their IDs; the comments pattern's page gets comments open and one approved comment, so the front end renders the comments section the editor previews. `pnpm test:parity` opens each page on the front end and in the block editor, waits in the editor until every `core/pattern` block has resolved into its blocks, waits for fonts and running CSS animations (capped at two seconds), and compares the computed styles of the first visible match of each element (not `display: none` or `opacity: 0` on it or an ancestor, and not `visibility: hidden`; social links are compared through their `.wp-block-social-link` item, because the editor renders the anchor as a button). The merged report in `parity-results/` lists every element and property where the editor differs from the front end; a mismatch means the editor does not look like the site. Locally the run is report-only unless `STRATAWP_PARITY_STRICT=1` is set. The `parity.yml` workflow runs it strictly per theme and WordPress version (6.7 and latest) and blocks the merge at 0 mismatches; triage a failure from the `parity-report.json` in that cell's `parity-<theme>-wp<version>` artifact.

`pnpm review` must report **0 errors and 0 warnings** for every theme. That is the current state and it is expected to stay that way; CI blocks on errors only, so treat any new warning as a regression to fix in the theme (or in the rule), never by adding `review.rules` or `review.ignore` to an example or template.

### Component Explorer

```bash
# Launch interactive component browser
stratawp explorer

# Custom port
stratawp explorer --port 4000
```

### Deployment

```bash
# Setup deployment (one-time)
stratawp deploy:setup

# Deploy to production
stratawp deploy production

# Deploy with options
stratawp deploy production --dry-run     # Preview changes
stratawp deploy production --no-build    # Skip build
stratawp deploy production --force       # Skip confirmation
stratawp deploy production --clear-baked # Clear queued bake database copies afterwards
stratawp deploy production --no-backup   # Skip pre-deploy snapshot
stratawp deploy production --verbose     # Debug output

# FSE Template Sync (Site Editor templates stored in database)
stratawp sync:templates production --all              # Sync all templates
stratawp sync:templates production --template=home    # Sync specific template
stratawp sync:templates:list production               # Compare local vs remote
```

### Database Sync & Rollback

```bash
# Pull production database to local (with automatic URL replacement)
stratawp sync:db:pull production

# Push local database to staging
stratawp sync:db:push staging

# Sync options
stratawp sync:db:pull production --tables=wp_posts,wp_postmeta  # Specific tables
stratawp sync:db:pull production --no-url-replace               # Skip URL replacement
stratawp sync:db:pull production --dry-run                      # Preview without changes

# List deployment snapshots
stratawp rollback:list
stratawp rollback:list --environment=production

# Compare snapshots
stratawp rollback:diff 1 2              # Compare by index

# Mark snapshot as stable (prevent auto-cleanup)
stratawp rollback:mark-stable 1
```

## Important Files

- **turbo.json**: Turborepo pipeline configuration
- **pnpm-workspace.yaml**: Workspace package definitions
- **vite.config.ts**: Vite configuration in each theme/package
- **theme.json**: WordPress theme settings and styles
- **functions.php**: Theme entry point, component initialization
- **tsconfig.json**: TypeScript configuration
- **.gitignore**: Excludes `dist/`, `node_modules/`, `.turbo/`
- **.stratawp-sync.json**: Environment database configurations for sync
- **.stratawp-snapshots/**: Deployment snapshots directory

## Deployment Notes

- **Production files**: Only `dist/`, PHP files, `theme.json`, `style.css`, `vendor/` are deployed
- **Excluded files**: `node_modules/`, `src/`, `.git/`, development files
- **Snapshot system**: Pre-deploy snapshots of the local theme files created automatically (theme files only, not a database dump)
- **Removed files**: with `deleteRemoved: true` (what `deploy:setup` writes; a config without it keeps false and gets a notice naming how many files stay), files removed locally since the last successful deploy are deleted from the server, only paths from that deploy's record and only inside `remotePath` (`orphanRemotePaths` in `deployers/base.ts`); `--dry-run` lists them. `rsync.deleteOrphaned` is ignored (rsync's `--delete` did nothing with `--files-from`)
- **Change detection**: Only modified files uploaded (incremental), compared against the last successful deploy of the same theme folder to the same remote (`~/.stratawp/deployments/<environment>--<hash>.json`, `ManifestManager.keyFor`); failed deploys go to history only. `.env*`, `.stratawp-*.json`, `.stratawp-snapshots/`, `.stratawp-backups/`, SQL dumps, `auth.json` and agent files are never uploaded (`isNeverDeployed` in `utils/file-filter.ts`). Agent files are what `isAgentFile` there matches, at any depth and in any capitals: `.ai/`, `.claude/`, `.cursor/`, `.windsurf/`, `.stratawp/`, `.aiignore`, `.mcp.json`, `.wp-env.json`, `.wp-env.override.json`, `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `GEMINI.md`, `HANDOFF.md` and `copilot-instructions.md`; `bundle` leaves them out too, and a config without a `defaults` block gets `DEFAULT_DEPLOY_DEFAULTS` (`resolveDeployDefaults`)
- **Security**: SSH/rsync or SFTP preferred over FTP, supports environment variables for credentials
- **SSH deployment**: Use key-based authentication for VPS/cloud servers, rsync enabled for faster transfers
- **Post-deploy hooks (SSH)**: Automatic cache flush, OPcache reset, backup cleanup, custom WP-CLI commands
- **Post-deploy validation (SSH)**: File existence checks, WP-CLI health check, HTTP health check
- **Backup auto-cleanup**: Configurable via `backup.keepLast` — old backups removed after successful deploy
- **FSE template sync**: `stratawp sync:templates` syncs Site Editor templates via WP-CLI over SSH
- **Rollback**: `stratawp rollback <env> [snapshot]` restores the theme folder from a server backup on SSH environments (asks which backup and confirms; `--force` skips the confirm, `"protected": true` environments must type their name; the replaced theme is kept as `backup-<timestamp>-before-rollback`; the local deploy record for the theme folder and remote is then removed, so the next deploy uploads every file). The database is not rolled back: restore the `sync:db:push` backup by hand. FTP/SFTP: redeploy an earlier commit. `rollback:list` / `rollback:diff` inspect local snapshots

## Working with the Core Package

The PHP core (`packages/core/`) is the Composer package `stratawp/core`. `.github/workflows/release-core.yml` publishes it on every `v*` tag to the read-only mirror `github.com/JonImmsWordpressDev/stratawp-core`, which is registered on Packagist (https://packagist.org/packages/stratawp/core; a webhook on the mirror updates it on each tag), so `composer require stratawp/core` needs no repository entry.

- **Scaffolded themes** require it: `customizeTheme` writes `"stratawp/core": "~X.Y.0"` (the minor of the vendored `Theme::VERSION`, falling back to `CORE_CONSTRAINT` `^3.0` when the theme has no vendored core) into `composer.json`, and no repository entry (`packages/cli/src/utils/core-package.ts`; `CORE_ON_PACKAGIST` is `true`, so `requireCore` drops a `vcs` entry for the mirror). `composer install` and `composer update stratawp/core` replace the vendored copy with a release. The update needs `composer.lock`, so `create-stratawp` runs `composer install` when Composer is available and the install step is not skipped (`ensureComposerLock` in `utils/composer-lock.ts`, otherwise next steps print the command), `stratawp doctor` warns when a theme requiring core has no lock, and `scripts/scaffold-smoke.sh` runs `composer update stratawp/core` in each scaffold.
- **The vendored copy stays as the fallback.** CLI templates bundle a snapshot at `templates/*/vendor/stratawp/core/`, refreshed by `packages/cli/scripts/sync-template-vendor.mjs` on `prepack`, so a scaffolded theme boots before (or without) Composer through the Composer-free `packages/core/autoload.php`. `scripts/scaffold-smoke.sh` boots each scaffold twice, on the vendored copy alone (`scaffold-<template>-vendored`) and after `composer install`, and when the checkout has the `v<version>` tag and `packages/core` is unchanged since it, fails unless the core Composer installed from the mirror equals `packages/core` at that tag. `functions.php` loads `vendor/autoload.php` when it exists, then `vendor/stratawp/core/autoload.php` when that exists. Mirror releases up to v2.5.0 have no `autoload.php`, so a theme on one of those loads core only through Composer's autoloader. Inside the monorepo, the examples resolve core through a Composer path repository (`../../packages/core`).
- **`stratawp bundle`** vendors core for production: it copies `vendor/stratawp/core` (`src/` and the root files, never `vendor/autoload.php`), writes the Composer-free autoloader when the installed core has none (the CLI carries a copy, `CORE_AUTOLOADER_PHP`, which a test keeps byte-identical to `packages/core/autoload.php`), and runs `composer install` first when `composer.json` requires `stratawp/core` but `vendor/` has no core.
- **Parent and child themes** both register the plain `StrataWP\` PSR-4 prefix, so whichever autoloader is asked first serves a class (usually the child's, which loads first; Composer prepends its loader). Keep both on the same core release. Core is not namespace-prefixed (no php-scoper).

After modifying core, the next `@stratawp/cli` publish carries it in the vendored copy (via `prepack`), and the next `v*` tag publishes it to the mirror, where `composer update stratawp/core` picks it up.

## Releases & Publishing

```bash
# Create changeset (for package changes)
pnpm changeset

# Version packages (updates package.json versions)
pnpm version-packages

# Build and publish to npm
pnpm release
```

Published packages:

- `@stratawp/cli` - CLI tool
- `@stratawp/vite-plugin` - Vite plugin
- `@stratawp/sync` - Environment sync, snapshots, and rollback
- `@stratawp/testing` - Testing utilities
- `@stratawp/theme-review` - Theme review checks
- `@stratawp/stylelint-config` - Shared Stylelint preset
- `@stratawp/explorer` - Component browser
- `@stratawp/headless` - Headless WordPress utilities
- `create-stratawp` - Theme creation CLI

## GitHub Actions

### npm Publish Workflow (`.github/workflows/publish-npm.yml`)

Publishes every public workspace package whose version is not yet on the registry. Triggered by `v*` tag pushes or manual dispatch. Authenticates via **npm trusted publishing (OIDC)** — no `NPM_TOKEN` secret exists or is needed; each public package lists this repo + `publish-npm.yml` as a trusted publisher on npmjs.com (per-package config — a brand-new package needs its trusted publisher entry added before its first CI publish). `scripts/ci-publish.mjs` packs with pnpm (rewrites `workspace:` ranges) and publishes with npm ≥ 11.5.1, with provenance signed automatically. Before installing, the job runs `scripts/check-release-ci.mjs`, which publishes nothing unless CI, Scaffold, Core integration and Accessibility passed on the commit (it waits up to 90 minutes for runs still going, and needs `actions: read`). The release checklist is `docs/releasing.md`.

### Theme Release Workflow (`.github/workflows/release-theme.yml`)

Automatically builds and packages the theme when a GitHub Release is published.

1. Triggered by: `release: [published]`
2. Builds all packages via `pnpm build`
3. Installs Composer dependencies (production only)
4. Updates `style.css` version from release tag
5. Packages production files into `strata-basic.zip`
6. Writes `strata-basic.zip.sha256`, signs the zip as `strata-basic.zip.sig` when the `STRATAWP_RELEASE_SIGNING_KEY` secret is set (otherwise a warning), and attaches them to the GitHub release

This zip is what the Updates component downloads for one-click theme updates.

To create a release:

```bash
# Tag and push
git tag v1.1.0
git push origin v1.1.0

# Create release (GitHub CLI)
gh release create v1.1.0 --title "v1.1.0" --generate-notes
```

## WordPress Agent Skills

StrataWP includes WordPress-specific Claude skills from the official [WordPress/agent-skills](https://github.com/WordPress/agent-skills/) repository. These skills provide structured workflows and best practices for WordPress development.

### Available Skills

Located in `.claude/skills/`:

| Skill                     | Description                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------- |
| **wordpress-router**      | Routes to correct workflow based on repo type (plugin/theme/block theme/full site) |
| **wp-project-triage**     | Deterministic repo inspection - classifies project type, tooling, tests, versions  |
| **wp-block-development**  | Gutenberg blocks: apiVersion 3, deprecations, InnerBlocks, block.json              |
| **wp-block-themes**       | FSE themes: theme.json, templates, parts, patterns, style variations               |
| **wp-interactivity-api**  | Interactive blocks: data-wp-\* directives, stores, hydration, viewScriptModule     |
| **wp-rest-api**           | REST endpoints: register_rest_route, controllers, schema, authentication           |
| **wp-performance**        | Backend profiling: WP-CLI doctor/profile, Query Monitor, object cache, DB queries  |
| **wp-plugin-development** | Plugin architecture, hooks, Settings API, activation/deactivation, security        |
| **wp-wpcli-and-ops**      | WP-CLI operations: search-replace, db export/import, multisite, automation         |
| **wp-phpstan**            | Static analysis: phpstan.neon, baselines, WordPress-specific typing                |

### Using Skills

Skills are automatically loaded when working in the StrataWP repo. Each skill includes:

- **SKILL.md**: Main instructions, procedures, and guardrails
- **references/**: Detailed documentation for specific topics
- **scripts/**: Deterministic inspection scripts (Node.js)

### Skill Workflow

1. **Triage first**: Run `wp-project-triage` to classify the repo
2. **Route to domain**: Use `wordpress-router` to pick the right workflow
3. **Follow procedures**: Each skill has step-by-step procedures with verification
4. **Check references**: Detailed docs in `references/` folders

### Example: Creating a New Block

```bash
# 1. Triage the project (detects block theme, tooling, etc.)
node .claude/skills/wp-project-triage/scripts/detect_wp_project.mjs

# 2. Follow wp-block-development skill procedures
# - Use apiVersion 3
# - Implement render.php for dynamic blocks
# - Add deprecations when changing attributes

# 3. Run verification (tests, lint)
pnpm test && pnpm lint
```

### Skills Target

All skills target **WordPress 6.9+** with **PHP 7.2.24+** and assume:

- Filesystem-based agent with bash + node
- Some workflows require WP-CLI
- Vite/@wordpress/scripts for builds

## AI-Assisted Development

StrataWP ships a structured, agent-agnostic development protocol so any AI coding agent (Claude Code, Cursor, Copilot, Gemini CLI, Codex, Windsurf) works within the framework's architecture instead of around it.

### The Protocol (`AGENTS.md`)

`AGENTS.md` at the repo root is the entry point for AI agents: what to read first, a table of where each kind of change goes (examples, not the generated templates; `packages/core`, not the vendored copy), how to build things, and which checks to run before finishing (`pnpm ai:check`, `pnpm review` at 0/0, axe, editor parity, the scaffold smoke test). The bundled templates carry a theme-level version of the same files.

### Building a Site With an Agent

A different reader from the contributor above: an agent given the repo URL and asked to build a website. The fork at the top of `AGENTS.md` and of this file, the README section "Build a site with an AI agent" and `llms.txt` at the repo root (what StrataWP is, then links) send it to `docs/guide/build-a-site-with-ai.md`, which covers only the steps before the theme exists: check the tools, pick a template, run `create-stratawp --yes` outside this repository. From there the theme's own files are the instructions. Each bundled template ships `.ai/skills/site-build/SKILL.md` (the playbook: ten ordered steps from an approved brief to a checked local site and `HANDOFF.md`, ending before any deploy), `.ai/site-brief.md` (the form the person approves) and `.wp-env.json` (maps the theme into wp-env; advanced adds the companion content plugin, store adds WooCommerce and `WP_MEMORY_LIMIT` 512M). These are template-only (`TEMPLATE_ONLY` in `sync-templates.mjs`), so edit them in the templates and keep `AGENTS.md` and `.ai/` byte-identical across basic, advanced and store (`template-ai-files.test.ts` enforces it). The blind eval that measures whether this works is in `docs/research/ai-site-build-eval/`.

### The `.ai/` Directory

| File / Directory              | Purpose                                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.ai/ONBOARDING.md`           | First-time agent onboarding workflow                                                                                                                                  |
| `.ai/agent-state.md`          | Onboarding status tracking — prevents redundant setup runs                                                                                                            |
| `.ai/PROJECT_RULES.md`        | Self-learning memory: discovered conventions and a dated decision log agents maintain                                                                                 |
| `.ai/developer-directions.md` | Maintainer-authored constraints and priorities all agents must follow                                                                                                 |
| `.ai/SKILLS.md`               | Directory of all agent skills                                                                                                                                         |
| `.ai/skills/*/SKILL.md`       | StrataWP-specific recipes (architecture, feature planning, code quality, components, blocks, testing, deployment, releases, self-review, theme review, visual checks) |
| `.ai/plans/`                  | Contract-first feature specs (`SPEC-TEMPLATE.md` is the starting point)                                                                                               |
| `.aiignore`                   | Files agents should not read or index (artifacts, deps, vendored snapshots)                                                                                           |

`.claude/skills/` (WordPress domain skills) complements `.ai/skills/` (StrataWP-specific workflows) — both are referenced from `.ai/SKILLS.md`.

### Commands

```bash
pnpm ai:setup    # Generate instruction files for specific agents (Cursor, Copilot, Gemini, Windsurf)
pnpm ai:check    # Pre-flight gate: lint + format:check + typecheck + test + review
pnpm review      # Theme review (zero errors required on all StrataWP themes)
pnpm mcp:docs    # Start the docs MCP server (search/read repo documentation over stdio)
```

The docs MCP server (`scripts/mcp-docs-server.mjs`) is dependency-free and exposes `stratawp_docs_list`, `stratawp_docs_search`, and `stratawp_docs_read` tools. Register it in any MCP client with `{ "command": "node", "args": ["scripts/mcp-docs-server.mjs"] }`. It complements the `@stratawp/mcp` package (`packages/mcp`), which exposes the framework's generators and component catalog as MCP tools/resources, plus read-only `review_theme`, `detect_theme_type`, `capture_screenshots` and `bake_plan` (local sites only) tools.

### Contract-First Workflow

Feature work that spans packages or changes a public API needs an approved spec first, in `docs/superpowers/specs/` or `.ai/plans/` (from `SPEC-TEMPLATE.md`). Settled decisions go in the `.ai/PROJECT_RULES.md` decision log so later sessions do not reopen them.
