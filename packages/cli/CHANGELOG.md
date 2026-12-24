# @stratawp/cli

## 3.2.2

### Patch Changes

- 1052f47: `bake:plan` now lists templates, parts and Global Styles that match the theme but still have a copy on the site, because that copy hides later edits to the file. `bake` offers to queue those copies for clearing, and `--yes-to-safe` queues them without asking. A copy that comes back after it was cleared, and differs from the file, is now a conflict instead of "in step".
- 6d62fc2: Sites no longer print "This site proudly runs on the StrataWP theme framework" to the browser console. To keep the credit, add `add_filter( 'stratawp_console_credit', '__return_true' );` to the theme's `functions.php`.
- 6d62fc2: StrataWP core no longer loads a theme's `main.ts` build when it holds no code, only imported styles. That saves a request on every page.
- c42797e: New themes install with pnpm without the critical and high security advisories that came with their build and test tools: `pnpm-workspace.yaml` asks for the fixed versions, and image optimization uses svgo 4. `@stratawp/testing` no longer installs `@wordpress/jest-preset-default`, which it did not use.
- c42797e: Files from `block:new`, `component:new`, `template:new` and `part:new` pass a new theme's own checks (`lint:js`, `lint:php`, `format:check`). They had mixed indentation, and `template:new` spread short lists in `theme.json` over several lines.
- 9edf505: A menu made from the site's pages is now one valid list. WordPress puts the Page List block's `<ul>` directly inside the menu's `<ul>`, which fails accessibility checks and can confuse screen readers. StrataWP core's Setup component leaves the inner one out.
- c42797e: `template:new` and the MCP `scaffold_template` tool write templates that are ready to use: one `h1`, a target for the skip link, and header and footer parts that keep working when the theme folder is renamed. A template that editors choose is added to `customTemplates` in `theme.json`. `part:new --type header` no longer adds a second `h1`, and `block:new opening-hours` titles the block "Opening Hours".
- c42797e: New themes start in better shape:

  - The header shows the site's own menu. It had fixed links to Home and `/sample-page/`.
  - The skip link moves keyboard focus. The theme's smooth-scroll script stopped the browser from doing it, so the script is gone and CSS does the scrolling, only for visitors who have not asked for reduced motion.
  - The front page shows the content of the page chosen under Settings > Reading. It always showed the sample content.
  - `pnpm lint:js` (ESLint), `pnpm lint:php` (WordPress coding standards) and `pnpm format` (Prettier) are set up. `bundle` leaves Composer's development packages out of its "not bundled" note.
  - The README describes the new theme, not the StrataWP repository.
  - The theme no longer logs "StrataWP theme loaded!" to the browser console.
  - The basic theme preloads its font in the block editor too.

## 3.2.1

### Patch Changes

- 4600f50: A new block type-checks as soon as you type its attributes: `block:new` writes `block-attributes.ts` and an `index.tsx` that uses it, and the dev server now rewrites `block-attributes.ts` when `block.json` changes (only builds did).
- 4600f50: `stratawp build --analyze` lists the files in `dist/` by size. `sync:templates` exits 1 whenever it could not sync, and refuses `--all` together with `--template`. `stratawp doctor` and `bake:plan` exit at once when WP-CLI is not installed, instead of after 15 seconds and two minutes. The generated `.env.example` uses the `STRATAWP_DEPLOY_PRODUCTION_` names that `deploy:setup` saves.
- 4600f50: `design-system:setup` really updates `vite.config.ts` (it said it did, but left `designSystem` out), and says what to add when it cannot. UnoCSS now reads classes from templates, parts, patterns and PHP, and the next steps name `virtual:uno.css`.
- 4600f50: `icons:setup`, `icons:update` and `icons:list` work again: they stopped with `readFile is not a function`. `icons:update` opens the new ZIP before it clears the old icons, so a wrong path no longer deletes them.
- 4600f50: `stratawp bundle` and `doctor` work on a theme without StrataWP core, such as the minimal template. New minimal themes have a `readme.txt`, the version and license headers the theme review asks for, and a prefixed function name.
- 4600f50: `rollback:diff` lists the theme files added, deleted and changed between two snapshots; it compared only databases, which deploy snapshots do not hold. `rollback:diff` and `rollback:mark-stable` accept snapshot IDs, not just positions, and exit 1 when a snapshot is missing. `@stratawp/sync` adds `SnapshotManager.getThemeFileHashes()` and `DiffEngine.compareFileHashes()`.
- 4600f50: New basic and store themes register `ImageSizes`, so their pages serve the AVIF and WebP copies the build makes. The advanced and store styles use Sass `@use` instead of the deprecated `@import`. `AGENTS.md` sends agents to `tokens/` when a theme has design tokens.
- Updated dependencies [4600f50]
  - @stratawp/sync@1.1.0

## 3.2.0

### Minor Changes

- aa46b24: Add `stratawp fonts:add <family>`: self-host a Google Fonts family. It downloads the woff2 files into `assets/fonts/` with the names core's self-hosted Fonts mode looks for, saves the family's licence (OFL, Apache or UFL) next to them, and adds the family with `fontFace` entries to `theme.json`, or to the font family token when the theme has `tokens/`.
- 21f7b31: The basic theme's pages are about a third lighter: a single post goes from 75 KB to 50 KB gzip. Core's Performance component can load WordPress's navigation script and the Interactivity runtime when a visitor reaches for the menu button instead of on every page (`stratawp_lazy_navigation` filter, off by default, WordPress 7.0 and later; menus with submenus and pages where another module needs the runtime are unchanged). The basic template turns it on, and splits its Outfit font into a Latin file and one that loads only for extended Latin letters.
- e50f4a1: Scaffolded basic, advanced and store themes now pass `tsc --noEmit` and ship a `typecheck` script. The `src/blocks/wordpress-shims.d.ts` shim that hid the real `@wordpress/*` types is gone: the themes add `@types/wordpress__blocks` 12 and `@types/wordpress__block-editor` 11 (with a pnpm override that keeps `@types/wordpress__blocks` on 12, for themes and the minimal template alike), `@types/react` and `@wordpress/interactivity`, and compile JSX type-checks against React's runtime, as the block build does. Block entries, and those `stratawp block:new` writes in TypeScript, register with `registerBlockType(metadata as BlockConfiguration, ...)`; JavaScript blocks still register by name.

### Patch Changes

- 98935c1: bake: refuse a synced pattern when a menu it inlines holds `<?` (the PHP would run in the pattern file), strip control characters from the pattern header, and report a site preset slug that is not a token name (`$type`, `a.b`, `__proto__`) as a conflict instead of writing it into the token files. A baked pattern's file hash now covers its header, so a hand-edited header holds back `bake:clear` until the next bake; manifests from earlier versions keep working and are updated by the next bake.
- 8903725: `stratawp critical` uses beasties 0.5, whose `domutils` has the fixes for GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr. Rules whose whole selector is a `:where()` or `:is()` list, or a `:not()`, are always kept in the critical CSS, because beasties 0.5 would drop them.
- 79ee54c: Images: the build writes narrower copies of each `src/images` raster for `srcset` (`images.widths`, default `[320, 640, 960, 1280, 1920]`, only widths below the image's own; `hero-640w.jpg`, `.avif` and `.webp`), and core's `strata_picture()` and the `core/image` filter serve them with `w` descriptors, a `sizes` and the image's `width` and `height`. The basic and store templates keep their sample images in `src/images` and their patterns use the built `dist/images` copies, like the advanced template.
- 43a8345: `@stratawp/testing/setup` declares the jest-dom matchers on Vitest's `expect`, so a theme that adds it to `types` in `tsconfig.json` can type-check its tests. The basic template does, and its `typecheck` script now covers `__tests__` as well as `src`.

## 3.1.0

### Minor Changes

- b207e0d: `stratawp bake:plan` now lists every unsynced pattern it will not bake, with what to do instead ("unsynced pattern: copy it into patterns/ by hand, or make it synced"), in the text and JSON output, the plan PR comment and the MCP `bake_plan` tool (`notBaked` entries with `kind: "unsynced-pattern"`). Before, unsynced patterns were skipped without a word, so they looked baked.
- c122aad: `bake`, `deploy` (with `deploy:*` and `rollback`) and `sync` are now labelled beta: their `--help` descriptions start with `[beta]`, and each prints one line on stderr the first time it runs in a theme, saying it is beta and where to report problems (remembered in the theme's `.stratawp/beta-notices.json`; scaffolded themes ignore `.stratawp/` in git). `create-stratawp` labels the headless site type beta and prints the same line for it. The README has a new Stability section.
- 61e5177: `stratawp block:new <name> --php-only` scaffolds a block with no JavaScript: `block.json` (apiVersion 3, `render`, `supports.autoRegister`), `render.php` and `style.css`. `--attr name:type` (string, number, integer or boolean, repeatable) adds its attributes. WordPress 7.0 or later registers such a block in the editor from the server and adds controls for its attributes; older versions register it on the server only. The Vite plugin builds it into `dist/blocks` like any other block and no longer writes a `block-attributes.ts` for a block without an `editorScript`.
- c0d21b9: New `stratawp pattern:new <name>` command: writes `patterns/<slug>.php` with a pattern header (Title, Slug `<text domain>/<slug>`, Categories, optional Block Types and `Inserter: no`) and starter markup in native blocks, with every string translated through `esc_html_e()` in the theme's text domain. Options: `--category`, `--block-types`, `--inserter false` and `--force` (it refuses to overwrite an existing pattern without it). The MCP server gets a matching `scaffold_pattern` tool.

### Patch Changes

- a4ff193: The bundled templates' AI agent files (`AGENTS.md` and `.ai/`) are rewritten: a short list of rules for a StrataWP block theme (where each kind of change goes, the CLI generators, the text domain, and the checks to run before finishing), a developer-directions file to fill in, and a project-rules file with a decision log. File names, the `ai:setup` and `ai:check` scripts and the recorded theme type are unchanged.
- 5832b77: A block deleted from `src/blocks` no longer ships. The build now removes `dist/blocks/<name>` folders with no matching block, and rewrites `inc/blocks-generated.php` to an empty list when the last block is deleted (a theme that never had blocks still gets no file). `stratawp bundle` copies only the `dist/blocks` folders that `inc/blocks-generated.php` lists, so a stale `dist/` from an older build (for example with `--no-build`) cannot ship a deleted block either; a generated file in the old function format keeps every folder.
- 0cdb9b6: `composer update stratawp/core` now works on a fresh scaffold. `create-stratawp` runs `composer install` after `pnpm install` when Composer is available, which writes the `composer.lock` the update needs (Composer refuses to update a single package without one). When Composer is missing, the install fails, or `--skip-install` is passed, the next steps print `composer install`. `stratawp doctor` has a new Composer lock check that warns when `composer.json` requires `stratawp/core` but there is no `composer.lock`, with the command to fix it.
- f8fc307: Core: stylesheets are versioned by their contents instead of their modification time, so an unchanged file keeps its URL after a rebuild and browsers keep their cached copy. Each stylesheet in a manifest entry's `css` list now gets its own version (before, it borrowed the entry script's), and the same applies to the icon font stylesheet and the per-block core CSS in `assets/css/blocks/core/`. The version is the first 12 hex characters of the file's SHA-256, from the new `StrataWP\AssetVersion::of()`.
- d9d7177: `stratawp deploy` can now delete files you removed from the theme. `deploy:setup` writes `"deleteRemoved": true` for new environments; existing configs keep their setting, and `deploy` prints how many removed files stay on the server when it is off. Only files from the last successful deploy's record are deleted, and only inside `remotePath`. `deploy --dry-run` lists the files it would delete. The SSH/rsync path no longer passes rsync's `--delete`, which did nothing with `--files-from`, so `rsync.deleteOrphaned` is ignored.
- 05f2b63: `stratawp deploy:test` now exits 1 when the connection fails, throws, or the environment does not exist, so scripts and CI can rely on it. `deploy`, `deploy:test`, `rollback`, `sync:templates` and `sync:templates:list` stop before connecting (or building) when a `${VAR}` reference in the environment is not set in the environment or `.env`, name every unresolved variable, and exit 1, instead of sending the reference itself as the password or passphrase.
- eac5250: A theme with no `.stratawp-deploy.json` no longer silently uses another theme's environment from `~/.stratawp/deploy-config.json`. `deploy`, `rollback`, `sync:templates` and `bake:clear` refuse a global environment whose `remotePath` does not end in the theme's folder name, print the path they would have used and how to create a project config with `deploy:setup`, and exit 1. `--use-global-config` overrides.
- b5b1c8d: Headless preview only loads the draft the preview token was issued for. `createDraftModeRoute()` now keeps the verified token in an HttpOnly `stratawp_preview` cookie that expires with it, the new `getPreviewState()` and `isPreviewTarget()` check a requested id and post type against it, and `createExitDraftModeRoute()` deletes the cookie. The Next.js frontend scaffold uses them, so a user who previews one draft can no longer read other drafts or private posts by changing `preview_id`, and the preview ends when its token expires.
- db6c424: `stratawp rollback` now resets the local deploy record for the theme folder and remote after a successful restore, so the next `stratawp deploy` uploads every file instead of skipping files that are out of date on the server. Rollback prints a note saying so.
- ade620e: The basic template's unit tests now render the theme's real `hero` and `feature-card` edit components instead of stub components defined in the test file, and check that each block registers under its `block.json` name. Breaking a shipped block's `edit.tsx` now fails `pnpm test` in a fresh scaffold.
- 7309f74: `stratawp update` now moves each `@stratawp/*` package to the latest version on npm, including across 0.x minors and majors, by rewriting its range in `package.json` (`pnpm add <pkg>@^<latest>`, in the section it was in). Before, it ran `pnpm update`, which stays inside a caret range, so a theme on `^0.6.0` never got 0.7 while the command reported success. It now prints each package's installed version before and after, and exits 1 when the install fails or a package did not reach the version it reported. `--check` shows the installed version, not the range, and `workspace:`, `file:` and git dependencies are left alone.

## 3.0.3

### Patch Changes

- dd6660e: Security: `stratawp bake` no longer lets a synced pattern's title inject PHP into the theme. The title is written into the header comment of `patterns/<slug>.php`, and the sanitiser removed `*/`, `?>` and `<?` only once, so a title such as `**//` became `*/` after removal, closed the comment and ran the rest of the title as PHP on the site after the next deploy. Any user who can edit a synced pattern's title (Authors and up) could do it. The sanitiser now removes those sequences until none is left. If you baked synced patterns with an earlier version, check each `patterns/*.php` that has a `Baked from: wp_block` header: its `Title:` line must stay inside the `/** ... */` comment.

## 3.0.2

### Patch Changes

- 51c7338: `stratawp deploy:setup` saves to the theme's own `.stratawp-deploy.json` when you run it in a theme folder (one with a `style.css` that has a `Theme Name` header). It used to always save to the global `~/.stratawp/deploy-config.json`, so every theme on the machine saw every other theme's environments. Outside a theme folder it still saves to the global file. Either way it now prints the file it wrote, and `deploy:list` shows the file it read. A theme without a `.stratawp-deploy.json` still reads the global file, so existing setups keep working; the first time `deploy:setup` creates a theme's project file it lists the global environments and offers to copy the ones you pick.

  Passwords and SSH key passphrases are now always saved as `${STRATAWP_DEPLOY_<ENVIRONMENT>_PASSWORD}` and `..._PASSPHRASE` references to `.env`. Before, the passphrase was saved in plain text, and so was the password if you chose "Configuration file"; that choice is gone. What you type at the prompts is used only to test the connection.

- d5638a0: Headless scaffolding works again when the CLI is installed from npm. `create-stratawp <slug> --site-type headless` (and choosing "Headless WordPress" at the prompt) failed with `ENOENT … <slug>-frontend/package.json`, because the copy of the Next.js starter skipped every file whose path contained `node_modules`, which is every file of an installed CLI. The starter is now copied in full, and only `node_modules` and `.next` folders inside the starter itself are left out.
- 642d893: `stratawp part:new` now says "Updated theme.json" when it registers the part in an existing `theme.json`, instead of "Created theme.json". The other generators report a file they replace the same way.
- 2672319: A new theme no longer names the StrataWP author as its own. Scaffolding without `--author` (for example with `--yes`, or by pressing Enter at the author prompt) kept the template's `Author: Jon Imms`, its `Author URI` and the `Contributors: jonimms` line in `readme.txt`. The author now defaults to your `git config user.name` (also offered as the prompt's default), or the placeholder `Your Name` when git has none, and is written to `style.css`, `readme.txt` (`Contributors`), and `package.json`. The template's `Author URI` line is removed.

## 3.0.1

### Patch Changes

- 863fb10: `stratawp bake`, `bake:plan` and `bake:clear` work in themes scaffolded by `create-stratawp` 3.0.0 again. Those themes ship a `pnpm-workspace.yaml` for pnpm's build settings, and bake refused any folder with one as "a monorepo root". Now only a `pnpm-workspace.yaml` whose `packages` list names folders other than the theme itself (`.`) counts as a monorepo root.
- b0252d3: `stratawp block:new <name>` no longer overwrites a block that already exists. When `src/blocks/<slug>` is there it writes nothing and exits with code 1; pass `--force` to replace the block.
- 41312d5: The basic, advanced and store themes no longer hide the blog, and every page has one skip link and one h1.

  - **The landing page is `templates/front-page.html`** (it was `home.html`). WordPress uses `home.html` for the posts page, so a site with a separate Posts page showed the landing page there instead of its posts. The posts page now falls back to `index.html`, which lists posts. The front page looks the same.
  - **One skip link.** The basic theme's header part added its own skip link next to the one WordPress adds to block themes; it is removed.
  - **One h1 per page.** The site title renders as a paragraph (`level: 0` in `header-default`) with the same font, size, weight and line height, set on `core/site-title` in `theme.json`. The front page's hero heading is the h1, so a post or page keeps its own title as its only h1.

  Existing themes made from these templates can apply the same changes: rename `templates/home.html` to `templates/front-page.html`, give the site title block `"level":0`, and make the hero heading level 1.

- 7994960: `stratawp deploy` no longer skips files, uploads secrets or crashes on the documented config.

  - **Per-project state.** The record of what was last deployed is now kept per theme folder and remote (`~/.stratawp/deployments/<environment>--<hash>.json`), not per environment name. Before, every project on a machine shared one record per environment name, so a second theme deploying to "production" compared against the first theme's files and could skip most of its own, including `vendor/stratawp/core`. The first deploy after updating uploads every file once.
  - **Failed deploys are not a baseline.** A failed deploy is kept in the history but no longer becomes the record the next deploy compares against, so the next deploy uploads everything the failed one did not.
  - **Secrets never deploy.** `.env` files, StrataWP's config and state files (`.stratawp-*.json`), `.stratawp-snapshots/`, `.stratawp-backups/`, SQL dumps and `auth.json` are refused at any depth, whatever the include patterns say.
  - **A config without a `defaults` block works.** Missing `buildCommand`, `deployInclude` and `deployIgnore` now come from the defaults `deploy:setup` writes, instead of crashing (no `defaults` block) or uploading every file (a `defaults` block without `deployInclude`).
  - **FTP and SFTP say they take no backup.** They created an empty folder that `deploy` reported as a backup; they now report no backup and say to redeploy an earlier commit to roll back.

- f335855: The dev server no longer lets other websites read theme files. With `server.cors: true`, which every scaffolded and example theme set, any page open in the browser while `pnpm dev` ran could read files from the theme folder, including `.stratawp-deploy.json` and `.stratawp-sync.json`.

  - `@stratawp/vite-plugin` sets `server.cors` to local WordPress origins (`localhost`, `*.localhost`, `*.local`, `*.test`, `*.ddev.site`, `*.lndo.site` and loopback addresses) when the theme sets none, exported as `LOCAL_DEV_ORIGIN`. A site on another local domain sets `server.cors: { origin: [LOCAL_DEV_ORIGIN, 'https://my-site.dev'] }`.
  - It never serves StrataWP's config files (`.stratawp-*.json`), `.env` files, `auth.json` or SQL dumps, even with `server.cors: true`, and warns when `server.cors` is `true`.
  - The templates no longer set `server.cors: true`. Existing themes should remove that line from `vite.config.ts`.

- c0eec7d: Cleaner scaffold defaults.

  - **Pinned CLI.** Themes created with `create-stratawp` have `@stratawp/cli` in their dev dependencies at the exact version that created them, so `pnpm stratawp` (and `npx stratawp`) runs the same CLI on every machine and in CI. The README and getting-started guide no longer tell you to install it globally.
  - **No stale build files.** A Vite build removes the hashed files in `dist/js`, `dist/css` and `dist/fonts` that it no longer emits, so `stratawp bundle` stops shipping every earlier build. `dist/blocks`, images, icons, `dist/hot` and unhashed files are untouched.
  - **Valid block names.** `block:new` (and the MCP block tool) refuse a name or namespace WordPress would silently skip, and `block:new` takes the namespace from the theme's `Text Domain`, then its package name without an npm scope, then its folder name. A scoped package name (`@acme/theme`) no longer produces an invalid block namespace.
  - **`@stratawp/sync` drops five dependencies it never used**, including the native `better-sqlite3` every theme installed through the CLI, and `chalk`, `ora`, `php-serialize` and `ssh2`.

- 5f3448a: A scaffolded theme's own tests run.

  - `@stratawp/testing` lists `@axe-core/playwright` as a dependency (it was a dev dependency, so a theme's a11y specs could not load `@stratawp/testing/playwright`), and exports its Vitest setup as `@stratawp/testing/setup` (jest-dom matchers, WordPress mocks).
  - The basic template has a `test` script and a `vitest.config.ts` (happy-dom, JSX compiled against React for tests, the setup above), and its example unit test now tests the theme's real blocks: every `block.json` uses apiVersion 3 and a valid name and has a render or save. Before, the test could not load (`@wordpress/element/jsx-dev-runtime`) and targeted a block that did not exist.
  - CI now runs, from each scaffolded theme, `pnpm test`, the a11y specs (loaded) and bake's theme check, so a template that breaks for users fails the build.

- Updated dependencies [c0eec7d]
  - @stratawp/sync@1.0.1

## 3.0.0

### Major Changes

- f49b790: **Breaking:** Node.js 22.12 or later is required (`engines.node` is `>=22.12`). Node 18 and 20 are end of life, and `tar` 8, which fixes the path-traversal advisories in snapshots, needs Node 22.

  `pnpm audit --prod --audit-level high` now reports no high or critical advisories for `@stratawp/cli`, `@stratawp/sync` and `@stratawp/mcp`:

  - `@stratawp/sync` uses `tar` 8.
  - `@stratawp/explorer` is now an optional peer dependency of `@stratawp/cli`, loaded only when `stratawp explorer` runs, so the CLI no longer installs Express and Vite. Install it with `pnpm add -D @stratawp/explorer` to use the explorer; without it the command says how to install it.
  - `@stratawp/explorer` exports `ComponentDiscovery` on its own from `@stratawp/explorer/discovery`, without the dev server. Its Express and `ws` ranges move to patched versions.
  - `@stratawp/mcp` no longer depends on `@stratawp/testing` (Vitest, happy-dom, jsdom) or `@stratawp/explorer` at runtime: component discovery and the screenshot helper are bundled into the server at build time. It moves to `zod` 4 and `@modelcontextprotocol/sdk` 1.32. Tool input schemas no longer advertise `additionalProperties: false` (zod 4's JSON Schema output); unknown arguments are still stripped as before.
  - `@stratawp/cli` raises `minimatch` and `postcss` to patched versions.

- 9a33ec2: **Breaking:** core removes the `ConditionalStyles` component. It looked for unhashed `dist/css/comments.css`, `sidebar.css` and `widgets.css` files the build never emits, so it never loaded a stylesheet. It is gone from the default components and from the basic example, along with the `stratawp_conditional_css_files`, `stratawp_preloading_styles_enabled` and `stratawp_conditional_styles_preload_priority` filters. A theme that lists `new \StrataWP\Components\ConditionalStyles()` in its `functions.php` must drop that line before it updates core, or it fails with a missing class. For CSS that should load only with a block, use per-block CSS (`assets/css/blocks/core/<block>.css`, loaded by `BlockStyles`).

### Minor Changes

- d0f498f: Add `formatPlanComment`, `countPlanStatuses` and `planCommentMarker` to `@stratawp/cli/bake`, used by the new reusable `bake-drift.yml` workflow that posts Site Editor drift (`bake:plan`) as a pull request comment.
- 2960bb0: `stratawp bake` now bakes synced patterns (`wp_block`) into `patterns/<slug>.php`, with a `Baked from: wp_block <id>` header. In the templates, parts and patterns it writes, a `<!-- wp:block {"ref":N} /-->` whose pattern the theme now holds becomes `<!-- wp:pattern {"slug":"<text domain>/<slug>"} /-->`. `--only patterns` selects them. `bake:clear` and `deploy` trash the synced pattern only when nothing else on the site still uses it, and they clear it after the templates that used it. `bake:plan` gives a reason for each synced pattern it can't bake, and the MCP `bake_plan` tool reports the new `pattern` items, `patterns` and `notBaked[].reason`.
- 5b3e189: `stratawp bake --only styles` writes Global Styles changes to token-owned preset lists (palette, font sizes, font families, spacing sizes) back to the theme's `tokens/` files and regenerates `theme.json` from them, so the next `stratawp tokens` keeps them. Aliased tokens are reported as conflicts instead of overwritten, and `bake:plan` shows the token files a bake would write.
- 6cc30a8: Blocks can use the Interactivity API: a `file:` source in block.json `viewScriptModule` (for example `"file:./view.ts"`) now builds as an ES module instead of failing the build. `@wordpress/*` packages such as `@wordpress/interactivity` stay external as module imports, and a `view.asset.php` lists their module ids (dynamic imports as `'import' => 'dynamic'`) with a content-hash version, the way `wp-scripts` writes it. `stratawp block:new <name> --interactive` scaffolds a `view.ts` store and a `render.php` with `data-wp-*` directives, and the advanced theme ships a Toggle Panel example block.
- 6cf0286: Scaffolded themes now get StrataWP core updates through Composer (issue #159). `composer.json` requires `stratawp/core` (`^2.5`), from the read-only `stratawp-core` mirror through a `vcs` repository entry until the package is on Packagist, so `composer update stratawp/core` updates core. The vendored copy in `vendor/stratawp/core` stays, so a theme still boots without Composer: `functions.php` loads `vendor/autoload.php` when it exists and core's own `autoload.php` when that exists. `stratawp bundle` runs `composer install` when core is required but missing, and writes the Composer-free autoloader into the bundle when the installed core has none (v2.5.0 and earlier). `stratawp doctor` accepts a core installed by Composer. The core README documents installing it and the parent/child theme limitation.
- 51d7f1a: Generate theme.json from design tokens. W3C DTCG files in a theme's `tokens/` folder (`color`, `fontSize`, `fontFamily` and `spacing` groups, which Tokens Studio can open) now produce theme.json's palette, font sizes, font families and spacing sizes. WordPress-only data sits in `$extensions["org.wordpress"]`: fluid sizes, raw `clamp()` sizes, `fontFace` lists and the color group's `contrastPairs`. Only those four preset lists are rewritten, in place; every other byte of theme.json is kept, and an unchanged theme is a no-op.

  - New `stratawp tokens` command writes theme.json and `dist/tokens.css` (`--check` for CI, `--strict`, `--css <file>`, `--no-css`, `--tokens <dir>`, `--theme-json <file>`). The generator is also exported from `@stratawp/cli/tokens`.
  - New `tokens.source` option in `@stratawp/vite-plugin` runs the same generation at build and dev start, and again in dev when a token file changes. A broken token file fails the build.
  - Both warn when a declared contrast pair is below WCAG AA (4.5:1 for text, 3:1 for large text and UI), and when a preset slug matches a WordPress core default while that section's defaults are on, since WordPress then drops the theme's preset.

  The basic example theme now keeps its presets in `tokens/`. See `docs/design-tokens.md`.

- 6fe694c: Core loads the theme's front-end entry (`src/js/main.ts`) as a script module (`wp_enqueue_script_module`, WordPress 6.5+) instead of a classic script, so a `main.ts` that imports an npm package or uses `import()` no longer throws "Cannot use import statement outside a module". Every chunk the entry imports is registered as a module dependency (WordPress prints `modulepreload` links for them), and CSS on those chunks is enqueued too. The templates' Vite dev-server check now dequeues the built entry with `wp_dequeue_script_module( 'stratawp-main' )`; a theme that still calls `wp_dequeue_script( 'stratawp-main' )` should switch, or the built entry loads next to the dev server's.
- e65c202: FTP deployments now use TLS (FTPS) by default: explicit TLS (`AUTH TLS`) on port 21, implicit TLS on port 990, with the server certificate verified. Before this, FTP environments without a `secure` setting sent the password and every file in plain text.

  Environments that need plain FTP must now set `"secure": false`. StrataWP warns on every plain-FTP connection. When an FTPS connection fails, the error suggests SFTP first. `deploy:setup` asks whether to use FTPS (default yes) and records the answer. The deployment guide now covers FTPS and SSH host-key checking.

- 1dfbe97: Remove create and CLI options that did nothing. `create-stratawp` asks the CSS framework question only for the minimal template and no longer offers Panda; `--css` with another template is an error. The TypeScript and testing questions and the `--typescript`, `--no-typescript`, `--testing` and `--no-testing` flags are gone. The placeholder `stratawp test` command is removed, `stratawp dev` no longer claims to type-check in the background, and the `--host` short flag of `dev`, `explorer` and `storybook` is now `-H`, so `-h` shows help.
- 7250e84: `sync:db:push` can no longer leave a remote database half-written or unbacked-up.

  - **Backup first:** the remote database is backed up to `.stratawp-snapshots/` before anything is written. If the backup fails, the push stops with nothing changed.
  - **Atomic restore:** every table loads into a staging copy, and the copies are swapped in with one `RENAME TABLE`. Before, each table was dropped and refilled in place, so a failure midway left the remote half-restored. If anything fails before the swap, the staging copies are dropped and the remote is unchanged. `sync:db:pull` restores locally the same way.
  - **Confirmation:** every push asks first, not only pushes to an environment named `production`. `--force` skips the question. An environment with `"protected": true` must have its name typed, and `--force` cannot skip that.
  - **Exit codes:** push and pull exit with code 1 when they do not complete. Before, failures exited 0.

  `@stratawp/sync`: `DatabaseRestorer.restoreFromSQL()` takes `atomic: true` and now returns `{ statements, leftoverTables }`. `createBackup()` takes an optional label.

- 5e35e48: Themes scaffolded from the published CLI boot again. They fatal-errored on activation: `functions.php` required `vendor/autoload.php`, which the package never shipped, and `composer install` failed on a path repository that only resolves inside the StrataWP monorepo. Core now ships a Composer-free autoloader (`vendor/stratawp/core/autoload.php`) that the templates load. The template `composer.json` files no longer point into the monorepo or repeat the `require` key, and scaffolding rewrites the package name to the theme slug.

  `create-stratawp` takes flags for every prompt, the theme slug as a positional argument, and `--yes` to run unattended with defaults (no WordPress linking). Run `create-stratawp --help` for the list.

- 3e4318d: SSH and SFTP connections now verify the server's host key against `~/.ssh/known_hosts`, the way OpenSSH does. Before this, `deploy`, `deploy:test`, `sync:templates`, bake over SSH and `sync:db:pull` accepted any host key, and rsync ran with `StrictHostKeyChecking=no`, so a man-in-the-middle could take the deploy credentials and the upload.

  **Unknown hosts are now refused** with the key's SHA256 fingerprint and the command to trust it. `deploy:setup` shows the fingerprint and offers to add the key. A host whose key has changed is always refused. To record new hosts on first connect instead, set `"hostKeyChecking": "accept-new"` on the environment; set `"knownHostsPath"` to use another known_hosts file. rsync now runs with `StrictHostKeyChecking=yes` (or `accept-new`).

  `@stratawp/sync` exports the verifier: `verifyHostKey`, `createHostVerifier`, `trustHostKey`, `fingerprintSha256` and `HostKeyError`.

- c9caa47: Add `stratawp rollback <environment> [snapshot]`, which restores an SSH environment's theme folder from the backup the SSH deployer takes before each deploy. With no snapshot it lists the backups and asks which one; it asks for confirmation unless `--force`, and an environment with `"protected": true` must type its name. The backup is copied to a staging folder and swapped in with renames, so a failed copy leaves the live theme in place, and the replaced theme is kept as a `backup-<timestamp>-before-rollback` that a second rollback can restore. FTP and SFTP environments are refused with an explanation. The database is not rolled back, and deploy snapshots no longer carry a placeholder database dump.
- aad982d: Add `stratawp bundle [--out <dir>] [--zip] [--no-build]`: builds the theme and copies only the files WordPress needs (no `src/`, `node_modules/`, tests, configs, dotfiles or `.map` files, plus `vendor/stratawp/core` with its Composer-free autoloader) into `<out>/<slug>/`, writes `bundle-manifest.json` with each file's SHA-256, and optionally zips it. `@stratawp/vite-plugin` no longer forces `build.sourcemap: true`, so production builds ship no source maps unless the theme sets `build.sourcemap`.
- 287bcc6: New `stratawp critical --url <url> [--url ...]` command. Run it in a theme after `pnpm build`, against a local or staging site: it fetches each page, extracts the rules of the built stylesheet that the page uses with beasties, merges the pages in source order and writes the minified result to `dist/critical/critical.css`, which the core `CriticalCss` component inlines. `--dist` and `--out` change the build directory and output file. This replaces the repo-only `scripts/extract-critical.mjs`.
- 1808f5a: New `stratawp doctor [--json]` command, run from a theme directory. It reports pass, warn or fail for the Node and pnpm versions, the `style.css` `Requires PHP` and `Requires at least` headers, `vendor/stratawp/core/autoload.php`, `theme.json` against the bundled schema, a production build, WP-CLI, plaintext secrets in the deploy config and the mode of `~/.stratawp/deploy-config.json`, and exits 1 when any check fails.
- f5989c6: The core `Updates` component now verifies theme updates. It downloads the release zip and a `<zip>.sha256` asset through the WordPress HTTP API instead of raw curl, and refuses the update with a clear error when the checksum does not match or the release has no checksum asset. `STRATAWP_GITHUB_TOKEN` is only sent to `api.github.com`. Releases must now attach `<zip>.sha256` next to the zip (`sha256sum theme.zip > theme.zip.sha256`). The basic example theme no longer checks the StrataWP framework repository for theme updates: its `Updates` component is an empty placeholder until you name your own repository.
- 5be9fe7: `@stratawp/vite-plugin` supports Vite 5, 6 and 7 (`peerDependencies.vite` is `^5.0.0 || ^6.0.0 || ^7.0.0`). It no longer installs its own copy of Vite: block scripts compile with the theme's Vite. Block compilation also works in a theme whose `package.json` has no `name`, which Vite 6 and later otherwise require for library builds.

  New themes from `create-stratawp` and the bundled templates (basic, advanced, store and minimal) use Vite 7 and `@vitejs/plugin-react` 4.7. Vite 7 needs Node 20.19 or 22.12 and later.

- 96f9a13: Remove the vite-plugin's dead custom manifest and its broken critical CSS extractor, and load Tailwind with `import()`. The `manifest` and `performance.criticalCSS` options are deprecated and ignored (`criticalCSS` prints a warning). The Tailwind integration now resolves Tailwind 4's `@tailwindcss/postcss` (or Tailwind 3's `tailwindcss` plus `autoprefixer`) from the theme, and steps aside when the theme has its own PostCSS config. `stratawp design-system:setup tailwind` installs a pinned Tailwind 4 and writes `postcss.config.mjs`.

- 2ed521b: SSH deploy backups now go to `~/.stratawp-backups/<slug>` in the SSH user's home, outside the web root, so old theme PHP files can no longer be requested over HTTP. Set `backupPath` on an environment to use another directory (`stratawp deploy:setup` asks for it on SSH environments). `stratawp rollback` still lists and restores backups from the old `<themes dir>/.stratawp-backups/<slug>` location and says so, and deploy cleanup removes them as newer backups replace them. `backup.keepLast` now defaults to 3 instead of 1.

- fb3bbac: `stratawp block:new` takes `--js` (plain JavaScript: `index.js`, `edit.jsx`), `--static` (a `save.tsx` component, no `render.php`) and `--view-script` (a classic `view.ts` front-end script, `viewScript`). The default is unchanged: a dynamic TypeScript block.

- 49d7385: Explorer is now described as what it is, a browser for a theme's blocks, components, patterns, templates and parts. The placeholder preview pane (viewport buttons, attribute inputs and "preview will be rendered here" text) is removed, and so is the `stratawp storybook` alias: run `stratawp explorer` instead.
- 562efaf: Contrast below WCAG AA now fails CI builds and `stratawp bundle` for themes with `tokens/`. The check also covers the pairs theme.json `styles` implies (root text on background, and element text such as links, buttons and headings on their background), and composites translucent colors instead of skipping them. Set `STRATAWP_CONTRAST=warn` to report failures as warnings.
- 7fa9bd7: `sync:db:push` no longer sends the database in plaintext. An environment with `ssh` is pushed over the verified SSH connection and loaded on the server with WP-CLI (`wp db query`), into the same staging tables and atomic swap, after a `wp db export` backup. A direct push to a host other than `localhost`, `127.0.0.1`, `::1` or a `socketPath` now requires verified TLS (`ssl: { ca, rejectUnauthorized }` in the environment's `database`); `"ssl": false` opts out with a warning on every push. The restore also refuses a `/*! ... */` comment holding a `;` and no longer enables `multipleStatements`.
- e909587: Design tokens now generate theme.json gradients. A `gradient` group of DTCG gradient tokens becomes `settings.color.gradients` as `linear-gradient()` values, at the angle in `$extensions["org.wordpress"].angle` (default `180deg`); a stop that aliases a color token is written as `var(--wp--preset--color--<slug>)`, so palette changes reach the gradient. `stratawp bake` writes Global Styles gradient changes back to the gradient tokens, and `dist/tokens.css` includes `--wp--preset--gradient--*`. The basic example's gradient now comes from `tokens/gradient.json`.
- 886e2a1: Design tokens now generate theme.json shadows. A `shadow` group of DTCG shadow tokens (one layer, or a list of layers) becomes `settings.shadow.presets` as `[inset] <x> <y> <blur> [<spread>] <color>` values; a color that aliases a color token is written as `var(--wp--preset--color--<slug>)`. `stratawp bake` writes Global Styles shadow changes back to the shadow tokens, `dist/tokens.css` includes `--wp--preset--shadow--*`, and a shadow slug that matches a WordPress default (`natural`, `deep`, `sharp`, `outlined`, `crisp`) is warned about while `settings.shadow.defaultPresets` is on. The basic example's shadows now come from `tokens/shadow.json`.
- 5ad5296: Core `Updates`: verify Ed25519 release signatures. Pass a base64 public key as the third argument (or through the `stratawp_update_public_key` filter) and each release zip then needs a valid `<zip>.sig`; a missing, unreadable or invalid signature refuses the update, and a release without one is not offered. Without a key, updates stay checksum-only and the update notice says so. Releases without a checksum are no longer offered, and release data is cached in one transient per repository.

### Patch Changes

- bc20b1d: `bake:clear` and the `deploy` clear step now skip a template or part whose theme file changed since the bake, and keep it queued. The file is compared with the hash `bake` recorded in `.stratawp-bake.json`; run `bake` again to record the new file.
- 53042a0: `stratawp bake` no longer reports (or, with `--dry-run`, says it "would register") a new template part or template in `theme.json` when `theme.json` already lists it with the same name, title and area. It leaves that entry and the rest of `theme.json` as they are, so extra fields such as a template's `postTypes` are kept. An entry with a different title or area is still updated and reported.
- fc7137a: The core PHP framework bundled in the templates now prints ConditionalStyles' preload links after the enqueued stylesheets (`wp_head` priority 10 instead of 2). A preloaded sheet applies where its `<link>` sits, so at 2 the conditional sheets came before the global sheets in the cascade and lost style ties to them. The new `stratawp_conditional_styles_preload_priority` filter changes the priority.
- Scaffolded themes require `stratawp/core` `^3.0`, the core this release vendors and tags on the mirror. With `^2.5`, `composer install` would replace the vendored core with the older v2.5.0.
- 0c7e8f1: The core PHP framework bundled in the templates fixes two font bugs (issue #154). The Google Fonts preconnect hints now cover fonts added with `set_google_fonts()` or `add_google_font()` after the Assets component initializes: they are added when the hints print on `wp_head`, so before they were never added. The optional `stratawp_google_fonts_api_key` is now URL-encoded in the Google Fonts list request. The Fonts component is split into `Fonts\GoogleFonts`, `Fonts\AdminPage` and `Fonts\ThemeJson`, with the settings page markup, styles and script in view files under `Fonts/views/`; its public methods, hooks, filters and option names are unchanged.
- b484f00: The core PHP framework bundled in the templates now passes PHPStan 2 at level 8 with no baseline. Asset versions are always strings (the built file's modification time, or `1.0.0`), a Vite manifest that cannot be read is treated as missing, and the theme update check no longer follows a redirect that has several `Location` headers.
- fd12444: The core PHP framework bundled in the templates now serves the AVIF and WebP copies the Vite image step builds (issue #155). The ImageSizes component adds the `strata_picture( 'images/hero.jpg', array( 'alt' => ... ) )` template tag, which prints `<picture>` with an AVIF and a WebP `<source>` for each copy that exists in `dist/images` and the original as the `<img>`, with `width` and `height` read from the file. It also wraps a `core/image` block's `<img>` in the same `<picture>` on output when the image is in the theme's `dist/images/`, without changing the saved block markup.
- caf0477: The core PHP framework bundled in the templates now passes the `WordPress-Extra` coding standard, which adds the `WordPress.Security` escaping and input sniffs. The Fonts settings screen escapes its translated labels with `esc_html_e()`, and the advanced template's meta boxes unslash `$_POST` values with `wp_unslash()` before sanitizing them, so saved values no longer keep added backslashes.
- f0e637c: Deploy config no longer writes secrets to disk. Saving or deleting an environment used to write the `.env` values behind `${VAR}` references into the config file as plain text, and deleting from a project config copied it into the global one. Config files are now written with owner-only (0600) permissions.
- adfd158: Dev-server detection no longer makes an HTTP request on every page load. While `vite` serves, the Vite plugin writes the dev-server URL to `dist/hot` and deletes it on exit; core's `Assets` component reads it in a `local` environment and loads the Vite client and `src/js/main.ts` from the dev server instead of the built entries and their CSS. The new `devServer.url` option sets the URL the browser uses (for Docker setups), and `devServer.hotFile` moves the file. The theme templates drop their own dev-detection code from `functions.php`, and their `vite.config.ts` binds the dev server to `localhost` instead of `0.0.0.0` (set `server.host` or run `pnpm dev --host` to expose it).
- 7173095: `stratawp doctor` checks a theme without `engines` against Node `>=22.12` (was `>=18.18`), the same floor the StrataWP packages require. Part of the Node 22 major: `doctor` was never released with the old floor.
- c11ff2e: Scaffolded themes install with pnpm 11 and later. Every template, minimal included, ships a `pnpm-workspace.yaml` that approves the build scripts of `esbuild`, `sharp`, `@parcel/watcher` and `better-sqlite3` (which `@stratawp/cli` brings in) and declines the optional `ssh2` and `cpu-features` add-ons (`allowBuilds` for pnpm 11+, `onlyBuiltDependencies` for pnpm 10); without it pnpm 11+ fails the install with `ERR_PNPM_IGNORED_BUILDS`. Deploys and the default `.deployignore` leave the file out.
- 0755bfd: The advanced and store templates use their own PHP namespaces (`StrataAdvanced\` and `StrataStore\`) instead of the basic theme's `StrataBasic\`, and scaffolding now stamps a namespace derived from the theme slug (`my-theme` becomes `MyTheme\`), so every scaffolded theme gets its own namespace.
- 2319904: New review rule THEME-015 checks the block comments in `templates/`, `parts/` and `patterns/` against core and theme block definitions: unknown or misspelled block names, attributes that are not valid JSON, values of the wrong type or outside an `enum`, and comments WordPress would keep as HTML are errors; attributes a block does not define are warnings; plugin blocks are reported as info and not checked. Core blocks come from a snapshot generated from the pinned `@wordpress/block-library` (10.2.1, WordPress 7.1), so the package keeps zero runtime dependencies; the report prints that version and includes it as `coreBlocks` in the JSON report and in the MCP `review_theme` result. Run `pnpm --filter @stratawp/theme-review blocks:snapshot` to refresh it after bumping the dev dependency. The templates' `home-content` pattern no longer repeats the button `url` in the block comment, where WordPress ignores it.
- Updated dependencies [f49b790]
- Updated dependencies [7250e84]
- Updated dependencies [9452bef]
- Updated dependencies [3e4318d]
- Updated dependencies [2319904]
  - @stratawp/sync@1.0.0
  - @stratawp/theme-review@1.0.0
  - @stratawp/explorer@0.8.0

- 001d070: The browser console credit no longer prints the StrataWP version, so anonymous visitors cannot match a site to a framework release. It still prints "This site proudly runs on the StrataWP theme framework" through `wp_print_inline_script_tag` (CSP nonce filters apply), and `stratawp_console_credit` still turns it off.

- 79c312a: `stratawp deploy` exits with code 1 when it fails: an unknown or `local` environment, a failed build, a failed upload, a thrown error, or failed post-deploy validation. When validation fails it no longer prints "Deployment successful!". A clean deploy still exits 0.

- 6f16b59: `create-stratawp --template minimal` now sets up the CSS framework it scaffolds for: with `--css unocss` (the default) it adds `unocss` and `@unocss/vite`, `uno.config.ts`, the `UnoCSS()` Vite plugin and `import 'virtual:uno.css'`; with `--css tailwind` it adds Tailwind 4, `tailwind.config.js`, `postcss.config.mjs` and `src/css/design-system.css`. A fresh minimal theme no longer warns "Run: stratawp design-system:setup" on every dev run. Its `@wordpress/*` dependencies move to the current majors. `stratawp design-system:setup unocss` now imports `strataWPUnoPreset` from `@stratawp/vite-plugin` (the old `integrations/unocss-preset` path was not exported), and the UnoCSS preset no longer lists RegExp safelist entries, which made UnoCSS builds fail with `s.trim is not a function`.

- e422564: Core no longer adds `?ver=` to the theme's script module entry and its chunks. The built files import each other by relative URL with no query string, so a versioned `modulepreload` link pointed at a different URL than the import: the browser fetched the chunk twice and the preload was wasted. The file names are already content-hashed by the build. Core also stops reading a `dependencies` key from the Vite manifest for module entries, which Vite never writes.

- b78b5c3: The Typography settings page no longer loads Select2 from jsDelivr. The heading and body font lists are plain `<select>` elements with a small filter field above each, so core loads no third-party script in wp-admin. The Google Fonts preview stylesheet is unchanged.

- 1d0cbe5: The minimal template's `vite.config.ts` no longer passes `performance.lazyLoading` and `performance.preload`, which the Vite plugin no longer accepts (a type error, and a no-op). The bundled templates drop the unused `inc/lazy-loading-generated.php` and `inc/preload-generated.php`. `stratawp deploy` records a real build hash in its deployment manifest (the SHA-256 of `dist/.vite/manifest.json`, empty when the theme has no build) instead of the literal `build-hash`.

- 6b62b10: **Breaking:** `@stratawp/testing` no longer installs `vitest`, `happy-dom`, `jsdom` or `@vitest/ui`. They are peer dependencies now, so a project's own test runner versions win: `vitest` is required (`^3.2.6`) when you use the main entry or `@stratawp/testing/vitest`, and `happy-dom`, `jsdom` and `@vitest/ui` are optional. Add the ones you use to your `devDependencies`. The Playwright entries (`/playwright`, `/config`, `/parity`, `/screenshots`) need none of them. Scaffolded themes declare `vitest` in their `devDependencies`.
- bc2e132: Scaffolded themes get `stratawp/core` from Packagist (https://packagist.org/packages/stratawp/core). Their `composer.json` no longer carries a `vcs` repository entry for the `stratawp-core` mirror; an existing entry still works and can be removed.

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
