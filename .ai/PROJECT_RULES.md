# Project Rules & Learned Guidelines

This file is generated and updated over time by the AI agents assisting with StrataWP's development. It acts as long-term memory: a running log of project-specific guidelines, discovered architectural patterns, and decisions made during development.

> [!IMPORTANT]
> **AI Agents:** This file contains dynamic, project-specific rules discovered and written during development. You **MUST** read this file on onboarding and keep it updated with new architectural decisions and conventions established during your work.

---

## 🏗️ Discovered Repository Configuration

<!--
Agent: Document the specific setup of this repository as you discover it (workspace layout, build pipeline, CI gates, environment quirks, etc.).
-->

- **Repository Type:** Turborepo + pnpm workspace monorepo (packages under `packages/*`, themes under `examples/*`).
- **Package Manager:** pnpm ONLY (`packageManager: pnpm@12.x`). Never `npm` or `yarn` for installs or workspace scripts.
- **PHP Core Distribution:** `packages/core` is published on every `v*` tag to the `stratawp-core` mirror, which Packagist serves as `stratawp/core`. Scaffolded themes require it in `composer.json` and also keep a vendored copy — CLI templates bundle a snapshot at `packages/cli/templates/*/vendor/stratawp/core/`, auto-refreshed by `packages/cli/scripts/sync-template-vendor.mjs` on `prepack`. Never hand-edit the snapshot.
- **npm Publishing:** Trusted publishing via OIDC (`.github/workflows/publish-npm.yml`). No `NPM_TOKEN` secret exists. New packages need a trusted-publisher entry on npmjs.com before their first CI publish.
- **Accessibility Gate:** CI runs axe-core (Playwright) against the built `examples/basic-theme` on wp-env and fails on any WCAG 2.1 A/AA violation.

---

## 🎨 Discovered Design System & Tokens

<!--
Agent: Document custom colors, spacing systems, and typography rules configured for the example themes. Refer to each theme's theme.json.
-->

- **Color Palette:**
- **Typography Rules:**
- **Spacing Scale:**

---

## 💻 Project-Specific Coding Patterns

<!--
Agent: Document the custom architectural habits and patterns established in this repository (e.g., custom hooks, naming standards, specific APIs to use or avoid).
-->

- **PHP Components:** Implement `ComponentInterface` (`get_slug()` + `initialize()`); register through the `Theme` class constructor. The `stratawp_theme_components` filter is the extension point.
- **Filter Naming:** Framework filters are prefixed `stratawp_` (e.g., `stratawp_block_styles`, `stratawp_preconnect_hints`, `stratawp_defer_scripts`).
- **Block Patterns:** Follow the pattern-authoring rules in `CLAUDE.md` — native blocks first, `wp:html` only when it earns its keep, no bare HTML comments between blocks.
- **TypeScript:** Strict mode across packages; file names kebab-case for TS, PascalCase for PHP classes.

---

## 📝 Running Architectural Decisions & Learnings Log

<!--
Agent: Keep a chronological log of major design decisions, local gotchas, or unique implementations here. This prevents future agents (or yourself after a context clear) from repeating mistakes or refactoring working structures.

Entry format:

### 📅 YYYY-MM-DD - Short Title
- **Context:** What prompted the decision.
- **Decision:** What was done and where.
- **Key Learning:** The reusable insight for future work.
-->

### 📅 2026-10-03 - Quality gates (AVIF, Stylelint, cross-browser smoke)

- **Context:** Generated themes and the monorepo needed a stricter, shared performance and quality bar.
- **Decision:** New gates are blocking in CI from day one. Each gate lives in its owning package: AVIF in `@stratawp/vite-plugin` and core `ImageSizes`, rules in the new `@stratawp/stylelint-config`, smoke preset in `@stratawp/testing/config`. The Stylelint preset enforces `max-nesting-depth` 3, `selector-max-specificity` `0,3,1` and kebab-case custom properties (WordPress `--` segments allowed). Smoke tests run on Chromium, Firefox and WebKit in CI (`smoke.yml`); the axe gate stays Chromium-only. A scoped exception raises the specificity cap to `0,5,2` for `**/*woocommerce*.{css,scss}` files; the global cap stays `0,3,1`. See `docs/quality-gates.md`.
- **Key Learning:** Stylelint counts nesting levels inside the root rule, so depth 3 passes four selectors deep and fails five; pseudo-classes and at-rules do not count. Nested selectors are resolved before the specificity rule runs, so one rule can trigger both. WooCommerce overrides must match core specificity to win, hence the scoped exception. `@stratawp/stylelint-config` is a new package: add its npm trusted-publisher entry (repo + `publish-npm.yml`) and publish it before generated themes can install it.

### 📅 2026-10-05 - Theme review and theme-type detection

- **Context:** Agents and maintainers needed a deterministic way to check themes against the WordPress.org guidelines.
- **Decision:** Theme review is a deterministic checker (`@stratawp/theme-review`) plus the `theme-review` agent skill; the package is dependency-light and its heuristic rules (text domain, prefixes, remote assets) are warnings, so only `--strict` fails on them. Theme type (block, classic, hybrid) is detected from files, with a `stratawp.themeType` override in `package.json`; the six StrataWP themes classified as hybrid when this was decided, and are pure block themes since phase 4 (see the 2026-12-13 entry below). The self-check is a blocking `pnpm review` step in the `js` CI job. See `docs/ai-tooling.md`.
- **Key Learning:** `@stratawp/theme-review` is a new package: it needs a manual first publish and a trusted-publisher entry (repo + `publish-npm.yml`) before the release tag, because the CLI templates pin it.

### 📅 2026-10-05 - Screenshots and visual compare

- **Context:** Agents and maintainers needed to look at a running theme and, optionally, catch visual regressions.
- **Decision:** The capture core in `@stratawp/testing/screenshots` returns image buffers; only the `stratawp-screenshots` CLI writes files, so the MCP `capture_screenshots` tool stays read-only. `stratawp screenshots` shells out to `pnpm exec stratawp-screenshots` instead of depending on `@stratawp/testing`. `@stratawp/mcp` depends on the `@stratawp/testing` workspace package (`@stratawp/mcp` itself is private), imports only the `./screenshots` subpath and loads Playwright lazily. Compare (`createVisualConfig`) is opt-in, Chromium only, and baselines are recorded on the CI runner via the dispatch-only Visual workflow, never locally. Routes are plain paths concatenated onto the base URL; full URLs are rejected. MCP caps: 6 images and 2 widths per call. `**/__screenshots__/` is in `.aiignore` (root and templates). See `docs/ai-tooling.md`.
- **Key Learning:** Pixel baselines only mean something from one fixed environment, so they come from CI. `visual.yml` can only be dispatched once it is on the default branch, and a compare run with no baselines fails by design. `@stratawp/testing` and `@stratawp/cli` both bump minor, and the templates pin the new `@stratawp/testing` range, so it must be on the registry before the CLI is published.

### 📅 2026-11-23 - Lighthouse at 100 on every example theme

- **Context:** The perf workflow measured only `basic-theme` on desktop, with floors of 0.9 to 0.95, so gaps on the other themes and on mobile were invisible.
- **Decision:** `perf.yml` runs a matrix over `basic-theme`, `advanced-theme` and `store-theme` right after `wp theme activate` (default content, logged out), once per preset (`STRATAWP_LH_PRESET=mobile|desktop`). `.lighthouserc.cjs` asserts `minScore: 1` in all four categories and keeps the LCP/CLS/TBT budgets; exceptions go on its `ALLOWLIST` with a reason. `scripts/lighthouse-report.mjs` writes the gap report (audit, evidence from the LHR `details`, likely theme file, fix and owner) to the job summary and the `lighthouse-<theme>` artifact; its tests run as `pnpm test:scripts` in the `js` CI job. The job stays `continue-on-error` until scores are stable across 3 runs.
- **Key Learning:** lhci maps every `LHCI_*` environment variable onto its own options, so `LHCI_PRESET` breaks `lhci assert` (`--preset` only accepts `lighthouse:*`). Use a non-`LHCI_` name for config switches.
- **Decision (first-run fixes):** `meta-description` is on the `ALLOWLIST` (SEO category floor 0.9) instead of a core fallback, because meta tags are SEO plugin territory and a theme tag would duplicate the plugin's. The CI site uses pretty permalinks, as a normal install does, so WordPress answers `/favicon.ico`. Themes inject the Vite dev client only when `/@vite/client` answers, never on `WP_ENVIRONMENT_TYPE` alone.

### 📅 2026-12-12 - Compiled blocks, in-house externals and data-file registration

- **Context:** Custom blocks were not registering reliably and the editor script never reached the editor, so blocks did not appear or render in the block editor.
- **Decision:** `@wordpress/*` imports are mapped to `wp.*` globals by an in-house externals mapping (no new third-party dependency). Each block is compiled as an IIFE into `dist/blocks/[block-name]/`, and `inc/blocks-generated.php` is now a data file that core registers inside the `init` callback, from `dist`. Core still honours old-style generated files in vendored themes. The theme's `editor.ts` bundle loads in the block editor. Blocks stay dynamic (`render.php`, `save: () => null`).
- **Key Learning:** Core is vendored into themes, so new core behaviour must keep working against an old `blocks-generated.php`. Mirror every example change in the matching CLI template.

### 📅 2026-12-13 - Editor parity harness (report-only)

- **Context:** Nothing checked that the block editor looks like the front end; the old `block-editor.spec.ts` never ran in CI and checked no styling.
- **Decision:** Parity is computed-style comparison on seeded pattern pages (`pnpm parity:seed`, then `pnpm test:parity`), per theme on WordPress 6.7 and latest, in `parity.yml`. It is report-only: tests pass even with mismatches, and only `STRATAWP_PARITY_STRICT=1` fails on them. The job is `continue-on-error` until editor parity phase 3. The stale `block-editor.spec.ts` (example and template) is retired.
- **Key Learning:** The seed must be idempotent (CI seeds twice and compares page IDs), so reruns compare the same pages.

### 📅 2026-12-13 - Editor parity baseline

- **Context:** The first `parity.yml` run (PR #100, run 49054940067) measured editor vs front-end mismatches before any styling change.
- **Decision:** The baseline is recorded in the editor parity spec's Product gate. Basic: 518 mismatches of 1461 checks on WordPress latest (518 of 1452 on 6.7). Advanced: 516 of 1461 (521 of 1452 on 6.7). Both pass the riskiest-assumption check, flagging the root font and colour on every page and the content width on 40-43 pages. Store is not measured yet: `wp theme activate store-theme` printed nothing and the seed ran against a default theme. `parity.yml` now checks the active theme after activation and fails with WP-CLI debug output when it is wrong.
- **Key Learning:** A report-only job needs its own guard on the setup it depends on: a theme that silently fails to activate still produces a plausible-looking report. The advanced example renders in Times New Roman on the front end, because its SCSS uses an undefined `--font-body`. Phase 3 covers that.

### 📅 2026-12-13 - Editor parity baseline: store theme

- **Context:** The store theme could not be measured in the first run, because on a fresh wp-env site with WooCommerce the first `wp theme activate` did not stick. WooCommerce's first-run setup kept the default theme active on WordPress 6.7, and switched to its own `ipsum` theme on the latest WooCommerce.
- **Decision:** `parity.yml` now activates the theme, checks it and retries up to three times, and the seed check fails if the seed ran against another theme. Store baseline (PR #101, run 49059871465, 54 patterns plus 3 templates): 561 mismatches of 1581 checks on WordPress latest, and 566 of 1572 on 6.7. The riskiest-assumption check passes. Like the advanced example, the store front end renders in Times New Roman because of an undefined `--font-body`.
- **Key Learning:** With WooCommerce installed, never trust a single `wp theme activate` on a fresh wp-env site: check the `stylesheet` option.

### 📅 2026-12-13 - Editor parity is blocking

- **Context:** Parity run 49075601839 on `fix/editor-parity-zero` (https://github.com/JonImmsWordpressDev/strataWP/actions/runs/49075601839) reported `mismatched: 0` in all six cells: basic and advanced 53 pages and 1626 checks each, store 57 pages and 1750 checks, on WordPress 6.7 and latest. The phase 2 baseline was about 35% mismatched.
- **Decision:** `parity.yml` is strict and blocking: no `continue-on-error`, `STRATAWP_PARITY_STRICT: '1'` on the parity step, and a missing `parity-report.json` is an error.
- **No-weakening rule:** A parity failure is fixed in the theme, or by a like-for-like harness readiness or visibility rule. Never skip pages or ignore properties without a maintainer ruling. Triage starts from the `parity-report.json` artifact of the failing cell.

### 📅 2026-12-13 - Bundled themes are pure block themes

- **Context:** Editor parity phase 4 removed the classic layer from the bundled themes.
- **Decision:** Bundled themes are pure block themes (classic layer removed in phase 4); editors see only theme patterns (`stratawp_theme_patterns_only`).
- **Key Learning:** The Site Editor resolves a `wp:pattern` reference only when the pattern's `Post Types` header includes the type being edited (`wp_template` for templates). Templates embed hidden patterns (for example `home-content`) and the page-starter patterns reference them.

### 📅 2026-12-13 - Bake phase 1 rulings

- **Context:** Final review of `bake:plan` (phase 1) settled four behaviours that differ from, or go beyond, the spec.
- **Decision:** (1) `stylesFileHash` hashes theme.json's `settings` and `styles` as a whole, independent of which leaves the admin set. This differs from the spec's "only baked keys"; revisit when phase 3 writes styles entries. (2) The reader finds Global Styles by a `wp_theme` term query, never `get_user_global_styles_post_id()`, because that function can insert a post. (3) `wp eval` loads plugins, which the plugin template origin needs. (4) The MCP `bake_plan` tool loads no `.env` and reads local environments only.
- **Key Learning:** A read-only reader must not call core helpers that create records on a miss.

### 2026-12-13 — Bake phase 2 (`stratawp bake`)

- **Decision:** `bake` writes only theme files and the `.stratawp-bake.json` manifest; it never writes to a site. Clears are queued in the manifest for phase 4 (deploy).
- **Decision:** Safe writes stage everything in `.stratawp-bake-staging/`, back up originals, and roll back only what was replaced (atomic renames). An incomplete rollback keeps the staging folder with the originals; a leftover staging folder makes the next run refuse.
- **Decision:** Bake refuses to write over uncommitted changes unless `--force`; any git failure other than "not a repository" or "git not installed" also refuses.
- **Decision:** Symlinked `templates/` or `parts/` folders and symlinked target files are refused; a symlinked theme root works.
- **Decision:** Bake never creates `theme.json`. Without one it writes the file and prints the registration to add.
- **Decision:** A `clear` for an item with no theme file is refused (it would delete the only copy at deploy).
- **Decision:** Own-site URLs become root-relative only in block attributes, in `href`/`src`/`srcset`, and in `url(...)` inside `style` values; visible text and uploads URLs are left as they are and flagged. Links inside `wp:code`, `wp:preformatted` and `wp:html` content are text, not markup, and stay as they are. An empty menu post is not inlined.
- **Decision:** A block's attribute JSON and its own HTML must never disagree, or the editor marks the block invalid. `core/embed` is never relativised (it stays as it is, flagged). Any other block whose relativised attribute URL would still appear absolute in its own HTML (between its opener and closer, nested blocks excluded) is left entirely as it was and flagged "left absolute so the block stays valid".
- **Decision:** A `skip` cancels that item's queued clear in `pendingClear`, so a later deploy never clears a database copy the user chose to keep. `bake:plan` rescans the theme file of every item with open flags and lists what is still site-specific, by file line, without counting it as drift; flags printed right after a bake give database lines.
- **Decision:** New templates are registered in `customTemplates` when the slug is not a WordPress hierarchy slug or is already listed there; plugin templates are never registered.

### 📅 2026-12-13 - Bake phase 3 (Global Styles and fonts)

- **Decision:** `bake` merges Global Styles into `theme.json` and copies Font Library fonts into `assets/fonts`. It never writes to a site; both `wp eval` reads (snapshot, font bytes) are read-only. Only `settings` and `styles` are rewritten, in the file's own indentation and line endings; existing key order is kept and new keys are appended. A styles item needs an existing `theme.json` with `"version": 3`.
- **Decision:** `--only fonts` is rejected: fonts follow the items that use them, and the plan tracks them (`BakePlan.fonts`) rather than as manifest items. Site fonts are read through `wp eval`.
- **Decision (Ruling D):** A `theme` origin preset list in the record replaces `theme.json`'s list whole, in record order, not merged by slug, because WordPress replaces origin preset arrays. A `theme.json`-only slug the record omits is dropped, which matches what the site shows. `custom` still upserts by slug.
- **Decision (Rulings E and G):** `dropUnbakedFamilies` keeps entries whose sources are all `file:./` (or faceless) unless unused, so Ruling D never wipes the theme's own fonts. A `file:./` source that appears verbatim in the theme's own `theme.json` is trusted, including in subfolders; the strict `assets/fonts/<basename>` pattern applies only to sources not already there (`FontPlan.themeSources`).
- **Decision (Ruling F):** `fontNeeds` reads uses from the user record with every `typography.fontFamilies` definition removed, so a definition's own `fontFace` `fontFamily` does not count as a use.
- **Decision (Ruling H):** A planned font copy whose target exists with different bytes is flagged and not overwritten; identical bytes are skipped.
- **Decision:** Font sources never carry a remote URL: baked fonts are local files. A font that cannot be copied is flagged and its family left out; flags never block a bake. Other URLs in the Global Styles record (background images, custom CSS `url()`/`@import`, any string URL) are flagged, not rewritten (Ruling J): they reach `theme.json` as they are, are recorded as open flags for the `styles` key, and `bake:plan` rescans `theme.json` so a fixed URL drops out. Downloads are https only, 30 s per file, 5 MiB per file, 25 MiB per run, woff2/woff/ttf/otf only, bytes never executed, no credentials sent. The uncommitted check covers font files and `theme.json`.
- **Decision (Ruling A):** `SiteSnapshot` gained required `fonts` and `styleVariation` fields, so every fixture carries them. Ruling B: if `BakePlan.fonts` broke the MCP tests or the contract check, the `bake_plan` output schema was to be updated and the snapshot regenerated; in the end Task 6 added `fonts` and `styleVariation` to the schema and regenerated the snapshot.
- **Decision (Ruling C):** The in-step check in `styles.ts` must match what bake writes; a round-trip test enforces it. Both use one helper (`mergePresetList`): theme.json is in step when merging the record's preset lists into it changes nothing. A flat preset list in the record is the `custom` origin, upserted by slug, as WordPress keys it.
- **Decision (final review fixes):** Theme-origin font families in the record are planned like custom ones (downloaded when remote), and a `file:./` source is trusted when it points at a font file inside the theme (`existingThemeFontSources`, symlinks resolved). A used family is never dropped from `theme.json` without a flag. The font plan reads the site's record on every run, not only when the styles are baked, so a hosted font that failed to copy stays in `bake:plan` (`fonts.needed`) until it is fixed. Site font reads check sizes against the 25 MiB run cap in PHP before sending bytes. The variation check treats "Custom Styles" and "Default", in English or translated, as no variation.
- **Dry run:** On the local jonimms.com site the Global Styles record is empty (no styles item) and no `Fonts to copy` line appeared; templates and parts matched phase 2.

### 📅 2026-12-13 - Bake phase 4 (clearing)

- **Decision:** Clearing runs only after an explicit confirmation (an interactive yes, `deploy --clear-baked`, or `bake:clear --yes`), after a successful upload, and only for keys in that environment's `pendingClear`. `deploy --force` alone never clears (with a TTY it still asks); `--dry-run` and a run without a TTY and without a flag never clear. A key with no theme file is never cleared.
- **Decision:** Template and part posts go to the trash; the Global Styles record is reset to `{"version":3,"isGlobalStylesUserThemeJSON":true}`, as "Reset styles" does. Nothing is written to a backup file; `--verbose` prints the previous styles content.
- **Decision:** An item edited since the bake is skipped and reported. TypeScript checks the hash bake saw; PHP checks `post_modified_gmt` and a sha256 of the raw `post_content`. Before clearing, a menu whose inlined links went stale is refreshed by bake, since clearing would make the stale links permanent.
- **Decision (keys already gone):** The check returns `gone`, the keys with no database copy any more. `clearBaked` drops them from `pendingClear` along with the cleared keys, but not in `--dry-run`.
- **Decision (post lookup):** Candidates carry `type` and `slug`, not post IDs. The PHP resolves the post itself (published, matching type, slug and theme) and reports the ID it touched.
- **Decision (trash disabled):** When `EMPTY_TRASH_DAYS` is 0, templates and parts are not cleared and are reported as failed, because trashing would delete them for good. Such sites clear by hand.
- **Decision (write-path hardening):** The PHP also compares the content hash and uses `\z` in its slug pattern; the TypeScript check requires a string slug; a `runClear` failure says some items may already be in the trash.
- **Decision (all keys gone):** When every queued key reads as gone, `clearBaked` drops nothing and warns that none were found for the theme slug, so a wrong `--theme` or site does not lose the queue.
- **Decision (restore hint):** The restore hint is `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'`. An earlier hint, `wp post untrash <id>`, was withdrawn because WP-CLI has no such command. Leaving the trash restores the original slug (WordPress puts back `_wp_desired_post_slug`), and WordPress untrashes to draft, so `wp_publish_post` restores the status. The Global Styles reset can be undone from the Site Editor's Styles revisions. CI restores a template this way and checks it takes effect.
- **Decision (theme lookup):** Posts are resolved without relying on `tax_query`: query by type, name and status, filter by the post's `wp_theme` term names in PHP, and require exactly one match. The reader got the same change, though it passed no `name` and was not affected in practice.
- **Decision (e2e helpers):** The e2e helpers (`stratawp_edit_find`, seed cleanup) filter by term the same way, so cleanup cannot delete another theme's record.
- **Decision (final review fixes):** A queued item whose inlined menu was edited is never cleared, whatever its status, and `bake:plan` keeps the menu listed while the key is queued; a file changed since the bake plus an edited menu is a conflict, and the file answer records the menu's current hash. The Global Styles reset waits until a styles bake would change nothing (reusing `prepareStylesAndFonts` with the theme's font files as the bytes); not checked when styles was resolved to clear. After a menu is cleared out of the site, a later edit to the menu post is not reported (spec amended, Ruling W). A deploy clear that cleared something flushes the cache again.
- **Key Learning:** In WP_Query, passing `name` makes the query singular and drops `tax_query` (the SQL has no term join). Never combine `name` with a tax query; filter by terms afterwards.
- **Local check:** `bake:clear local --dry-run` on the jonimms theme printed `Nothing to clear.` (no manifest) and wrote nothing. That result returns before the environment is used, so it exercised the never-baked path, not a live WP-CLI connection. CI exercised `bake:clear` on wp-env; the clear step inside `deploy` is covered by unit tests only (no SSH in CI). CI run 49163184613 was green on WordPress 6.7 and latest.

### 📅 2026-12-15 - Lighthouse CI is a merge gate

- **Context:** `perf.yml` was `continue-on-error`, so a performance regression never failed a build, and lhci's default `optimistic` aggregation checked the best of the 3 runs.
- **Decision:** The perf job blocks: no `continue-on-error`. `.lighthouserc.cjs` asserts on the median of 3 runs (`assert.aggregationMethod: 'median'`) and adds `BYTE_BUDGETS` for transferred JS (38000 B) and CSS (11000 B) on the front page, set from the 2026-12-15 measurements (JS 34279 B on every theme, CSS up to 9687 B on store-theme) plus about 10%. The gap report prints each preset's JS, CSS and total transfer size against those budgets; raise a budget there, with the new measurement, when a change really needs the bytes.

### 📅 2026-12-15 - bake:clear checks the theme file hash (#152)

- **Decision:** Before a template or part is cleared, `checkPendingClears` compares `sha256(normalise(file))` with the item's `fileHash` in `.stratawp-bake.json`. A different hash skips the item with "the theme file changed since the bake; run stratawp bake again before clearing" and keeps it queued: a changed file (a revert, a merge that took the other side) may no longer hold the site's edit. Running `bake` again classifies it as a file change, and keeping the file records the new hash. A key with no recorded `fileHash` (or no manifest item) is cleared as before.
- **Decision:** Global Styles are not hash-checked. The existing check (a styles bake run now would change nothing) already compares `theme.json` with the record, more precisely: adding to `theme.json` after a styles bake loses nothing on reset, and dropping a value is already skipped there. So no item is reported twice.
- **Decision:** The check runs after the menu checks and the missing-file check, so a missing file reads as "no theme file" and an edited inlined menu keeps its own reason.

### 📅 2026-12-15 - Bake synced patterns (#183)

- **Decision:** Option 1 from #152, as Jon approved it. A synced pattern becomes the plan item `pattern:<slug>`, baked into `patterns/<slug>.php`. The header has `Title`, `Slug: <text domain>/<slug>` and `Baked from: wp_block <id>`. Only the markup after the header is compared and hashed, so a header edit is not a change. Spec: `docs/superpowers/specs/2026-12-15-bake-synced-patterns.md`.
- **Decision:** A baked `wp:block` ref becomes `wp:pattern` only when the pattern is in the theme after the run: baked or kept now, or already in step. A ref with attributes besides `ref` (pattern overrides) is kept and flagged.
- **Decision:** A pattern is refused (listed in `notBaked` with the reason) when its slug is not plain, when its file exists without its own `Baked from` header (so a hand-written theme pattern is never overwritten or cleared against), when another pattern file registers the slug, or when its content holds `<?`, which a `.php` pattern file would run. Header values drop line breaks, `*/`, `?>` and `<?`.
- **Decision:** A synced pattern belongs to the site, so trashing it can break pages. The reader returns each pattern's `usedBy`, found with `parse_blocks`, nested blocks included. The clear check holds the pattern back unless every use is this theme's template or part clearing in the same run. The PHP clears patterns last, checks the uses again, requires the pattern to still be synced, and then drops the theme's pattern file cache (`WP_Theme::delete_pattern_cache`), so the new file is registered at once.
- **Key Learning:** The clear script's test bans `$wpdb`. Usage scans run through `get_posts` with a content search (`s` + `sentence` + `search_columns`), over every post type but revisions and every status but trash, auto-draft and inherit.
