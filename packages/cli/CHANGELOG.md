# @stratawp/cli

## 2.5.0

### Minor Changes

- b82d016: Add `stratawp bake <environment>`, which bakes Site Editor templates and template parts into the theme's `templates/` and `parts/` files. It decides each item (safe items with `--yes-to-safe`, suggestions with `--accept-suggested`, conflicts always by prompt), refuses to overwrite files with uncommitted changes unless `--force`, writes all files or none, records what it did in `.stratawp-bake.json`, and runs the theme review on the written files. `--dry-run` previews everything. It never writes to the site.
- 541d550: `stratawp bake:clear <environment>` and `stratawp deploy --clear-baked` remove the Site Editor database copies that `bake` queued. Templates and parts go to the trash (restore with `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'`) and Global Styles is reset the way "Reset styles" does. Clearing always needs a yes: it asks in a terminal, and without one it runs only with `deploy --clear-baked` or `bake:clear --yes`. `deploy --force` doesn't confirm the clear (it only skips the upload confirmation, so in a terminal the clear still asks), and `--dry-run` never clears. Clearing skips items edited again since the bake, items whose inlined menu was edited since, Global Styles that `theme.json` doesn't fully hold yet, and items with no theme file. After a deploy clear the WordPress cache is flushed again. Leaving the trash restores a template's original slug and the publish step restores its status; a Global Styles reset can be undone from the Site Editor's Styles revisions. `bake` also refreshes items whose inlined menu changed, offers a conflict when the file changed too, and keeps open flags until they are gone from the files.
- 6d5f2cf: Add `stratawp bake:plan <environment>`, a read-only command that reads a site's Site Editor templates, template parts and Global Styles and reports how they differ from the theme files. It accepts `--only`, `--json` and `--theme`. Deploy environments gain a `local` type (a `wpCli` command and an optional `wpPath`) for reading a local site, and the bake building blocks are exported from `@stratawp/cli/bake`.
- 68f0d6a: `stratawp bake` now bakes Global Styles into `theme.json` (`--only styles`) and the fonts the theme uses into `assets/fonts/`. Font Library files are read from the site and hosted fonts are downloaded over https; font sources never carry a remote URL, and fonts that cannot be copied are flagged, left out and listed again by the next `bake:plan`. Other URLs in the styles, such as background images or a `url()` in custom CSS, are flagged and tracked until fixed. Settings that `theme.json` cannot hold are reported, and `--dry-run` lists each font copy and its source without fetching anything.
- d0f3874: Compile custom blocks as IIFE bundles into `dist/blocks`, map `@wordpress/*` imports to the `wp.*` globals, generate `inc/blocks-generated.php` as a data file registered by core on `init`, and load the theme's editor script in the block editor. Block scaffolds and the minimal template now register and build.

  The minimal template now pins `@stratawp/vite-plugin` and `@stratawp/cli` to the versions this CLI release was built against. A `file:` source in `viewScriptModule` fails the build with a "not supported yet" error instead of compiling to a classic script that breaks on the front end; use `viewScript`.

- 9dc5716: `create-stratawp` now asks whether the site is a standard WordPress site or headless. Headless keeps the theme as the CMS (with the core `Headless` component and the design token export turned on) and creates a Next.js App Router frontend next to it in `<slug>-frontend/`: pages and posts from the REST API with a block renderer that falls back to WordPress's HTML, draft preview from the editor's Preview button, signed on-publish revalidation, `sitemap.xml`, `robots.txt`, per-page metadata, and `pnpm tokens` to copy the theme's design tokens.
- 45e5936: The bundled themes are now pure block themes. `header.php`, `footer.php`, `parts/*.php`, the Customizer and Navigation components and the classic menu script are removed, along with the classic-only SCSS.

  Derived themes are unaffected until they copy the change.

  Editors now see only the theme's patterns in the inserter. The filter `stratawp_theme_patterns_only` turns this off.

  `$content_width` now comes from `theme.json` `contentSize`. In the bundled themes that is 640px instead of 1200, which affects the default oEmbed and `[video]` widths. Derived themes get it when they copy core. It is still filterable with `stratawp_content_width`.

  The `primary` and `footer` classic menu locations are no longer registered.

  In the store theme, the cart free-shipping notice, the checkout field tweaks and the classic-only WooCommerce inline CSS (product grid, price, cart table and checkout form rules) are removed. The rules that block output still matches (the add-to-cart button and the sale flash) moved to `_woocommerce.scss`, so the single-product page looks as before.

- 4dd58cf: The parity check now compares at a wider 1920px viewport, measures the header and footer groups, and reports blocks the editor marks invalid. Theme review adds THEME-014, which warns when block markup references a preset slug that theme.json does not define.

  The CLI theme templates gain styling parity between the editor and the front end: a shared base stylesheet, header and footer built from blocks, block CSS, a Dark section style, and fixes to the query and other patterns.

  The minimal template gets theme.json v3 typography and editor styles.

  The default deploy config now includes `styles/**`, so Dark section style files ship with a deploy.

  The vendored core in the templates adds the BlockStyles component and delivers the chosen font pairing through theme.json.

- 019234d: `stratawp part:new` now generates block template parts only. It writes `parts/<slug>.html` in native blocks (site logo, site title, navigation, search, latest posts and so on) and registers the part in `theme.json` `templateParts`, with the `header` or `footer` area for those types and `uncategorized` for the rest. The `--markup` option and the classic PHP parts are gone: they called `wp_nav_menu()` with menu locations the bundled themes no longer register, and a PHP part made theme review detect the theme as hybrid. The footer part no longer nests a post-date block inside a paragraph, and the custom part no longer contains a bare HTML comment.

### Patch Changes

- ec55014: The deployment agent skill in generated themes (`.ai/skills/deployment/SKILL.md`) now covers bake: `bake:plan` and `bake --dry-run` are safe to run, `bake:clear` changes the live site and needs the user's explicit ask, and bake answers (including `--accept-suggested`) are the user's to give.
- 3ae861e: Fix flags that were silently ignored because handlers read kebab-case keys while commander passes camelCase ones. `sync:templates --dry-run` no longer writes to the remote database, `deploy --dry-run` no longer deploys after the prompt or takes a snapshot, `deploy --no-backup` skips the snapshot and the remote backup, `sync:db:pull/push --no-url-replace` now skips URL replacement, and `sync:templates --wp-path/--wp-cli` (and `sync:templates:list`) now take effect, with `--wp-cli` winning over `localWpCli`. Dry runs of `sync:db:pull` and `sync:db:push` no longer ask for confirmation.
- 12b350b: Deploy backups now go to `.stratawp-backups/<slug>/` next to the deployed theme instead of `backup-<timestamp>` folders beside it. WordPress no longer lists each backup as an installed theme, and backup cleanup (`backup.keepLast`) only removes the deploying theme's own backups, so deploying a second theme to the same site no longer deletes the first theme's backup. Older `backup-*` folders from earlier deploys are left in place for you to remove.
- 4dbc46b: The CLI theme templates match the editor more closely: post content takes its line height from theme.json, the classic article spacing no longer reaches block templates and patterns, sized images and the page-home heading validate in WordPress 6.7 and current releases, and the page-link buttons use the current button markup.

  The editor parity harness reads settled styles: it waits for pattern blocks in the editor to resolve and for running CSS animations before reading styles, measures the first visible match of each element (skipping fully transparent ones, such as a closed mini-cart drawer), compares social links through their list item (the editor renders the anchor as a button), and seeds the comments page with comments open and one approved comment so the front end renders the comments section.

- c90e1c0: The headless Next.js frontend now matches a URL against the whole permalink, not only its last segment. Child pages that share a slug under different parents (`/about-us/team` and `/services/team`) each render their own page, and a path that only ends in a real slug (`/no-such-parent/team`, `/anything/hello-world`) is a 404 instead of a duplicate of that page with its own canonical URL.
- 91c01b5: Add the editor parity harness: `./parity` comparison modules and `createParityConfig`, which log in once, compare computed styles of seeded patterns between the front end and the block editor, and write a merged report. It is report-only unless `STRATAWP_PARITY_STRICT=1` is set.

  The dev block build now logs and skips a block that fails to compile, keeps building the others and the editor script, and no longer sends a full reload after a failed build.

  The bundled templates limit hero button formats to bold and italic, drop the editor console log, and the basic template no longer ships the stale `block-editor.spec.ts`.

- d198455: `create-stratawp` now rejects a theme slug that does not start with a letter or that uses characters other than lowercase letters, numbers and hyphens (for example `2025-studio`), with a clear message. Before, such a slug was accepted and the scaffolded `functions.php` declared `function 2025_studio_init()`, a PHP parse error that took the site down on activation. As a safeguard, the PHP function prefix derived from a slug now gets a leading underscore when the slug starts with a digit.
- Updated dependencies [4dd58cf]
- Updated dependencies [dc3b52e]
- Updated dependencies [8e1d35c]
  - @stratawp/theme-review@0.2.0
  - @stratawp/sync@0.1.3

## 2.4.2

### Patch Changes

- dd36d3d: Upgrade basic-ftp to 6.2.6 to pick up fixes for published security advisories (path traversal, CRLF command injection, and several listing-parser denial-of-service issues).
- 718a510: Upgrade `adm-zip` to 0.6.1 (icons zip import) to clear published advisories, and drop the unused `simple-git` dependency.
- Updated dependencies [14e6129]
- Updated dependencies [207404a]
- Updated dependencies [d1cdfdf]
- Updated dependencies [40d4488]
- Updated dependencies [3bb469c]
- Updated dependencies [afef176]
  - @stratawp/sync@0.1.2

## 2.4.1

### Patch Changes

- 8889e8a: Generated themes now declare Requires at least 6.7 and Tested up to 7.1.

## 2.4.0

### Minor Changes

- 0a5b59c: Generated themes ship a 1200x900 screenshot and a readme.txt; the advanced template's custom post types move into a companion plugin that create-stratawp offers to install; example themes use their own namespace and text domain.

## 2.3.0

### Minor Changes

- bf392c0: Add `@stratawp/theme-review`, a theme checker that approximates the WordPress.org theme guidelines and detects whether a theme is block, classic, or hybrid. The CLI gains `stratawp theme:review`, and generated themes ship the checker with a `review` script. `pnpm ai:setup` records the detected theme type for agents.
- b77730d: Add `stratawp-screenshots` (viewport screenshots of a running site, also via `stratawp screenshots`) and `createVisualConfig`, an opt-in Chromium visual compare preset. Generated themes ship a `test:visual` script, a visual spec and the `visual-checks` agent skill.

### Patch Changes

- Updated dependencies [bf392c0]
  - @stratawp/theme-review@0.1.0

## 2.2.0

### Minor Changes

- 9754d46: Add AVIF output to the image pipeline, a strict shared Stylelint preset, and a cross-browser smoke-test preset, and ship all three in generated themes. The `playwright.config.ts` shipped by `@stratawp/testing` now uses the shared config factory: Chromium locally, Chromium, Firefox and WebKit in CI, with the `webServer` block removed and reporters changed to `list` locally and `github` plus `html` in CI. `@playwright/test` is now an optional peer dependency of `@stratawp/testing`.

## 2.1.1

### Patch Changes

- 3651be2: `stratawp --version` now reports the real package version read from package.json at runtime, instead of a stale hardcoded string.

## 2.1.0

### Minor Changes

- c959673: Theme templates now ship an AI-assisted development workflow out of the box. Every scaffolded theme includes `AGENTS.md` (the agent protocol), a `.ai/` directory (onboarding, self-learning project rules, agent state, developer directions, spec template, and skills for architecture, blocks & patterns, and deployment), `.aiignore`, and a zero-dependency `pnpm ai:setup` command that generates instruction files for Claude Code, Cursor, GitHub Copilot, Gemini CLI, and Windsurf. A `pnpm ai:check` pre-flight script is wired into each template, and a new test suite enforces that all templates carry the scaffold.

## 2.0.4

### Patch Changes

- Export `./dist/create.js` from `@stratawp/cli` — the package's `exports` field blocked the subpath the `create-stratawp` wrapper resolves, so `npx create-stratawp` failed at launch with ERR_PACKAGE_PATH_NOT_EXPORTED.

## 2.0.3

### Patch Changes

- Republish `@stratawp/sync` as 0.1.1 — 0.1.0 was burned by an earlier unpublish and npm forbids reusing it, which left `@stratawp/cli@2.0.2`'s exact pin unresolvable. Internal workspace pins now publish as caret ranges (`workspace:^`) so a single republished dependency no longer forces a lockstep chain.
- Updated dependencies
  - @stratawp/sync@0.1.1

## 2.0.2

### Patch Changes

- Ship the iframed-editor CSS registration fix (#42) in the bundled template cores, replace the scaffolder's hardcoded `@stratawp/vite-plugin` pin with a version stamped at pack time (`templateDependencies`), and document `npx create-stratawp@latest` so returning users bypass the npx cache.
