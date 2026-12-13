# Editor Parity Phase 4 (Editing Experience) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editors in the three example themes and their templates get:

- only the theme's own patterns, in named categories;
- starter patterns for new pages;
- a site logo slot;
- locked template structure;
- pure block themes, with no classic leftovers.

Editor parity stays at 0 mismatches throughout.

**Architecture:**

- **Pattern metadata, not code.** Categories, starter patterns, `contentOnly` sections and the logo slot are pattern header and markup changes. Vitest checks them across all six themes, in `packages/cli/src/patterns-consistency.test.ts`.
- **Core `Setup` owns site-wide editor defaults.** It turns off core and remote patterns, and it reads `$content_width` from `theme.json`. Both behaviours are filterable. Derived themes get them by copying core.
- **Classic removal is a clean break** for the examples and templates, with a changeset note. Theme detection becomes `block` on its own, because the classic markers (`header.php`, `footer.php`) are gone.
- **A CI-only editor check** (`e2e/parity/editing.spec.ts`) reads the pattern registry from WordPress. The parity job then proves the inserter state on WordPress 6.7 and the latest release.

**Tech Stack:** PHP 8.1, PHPUnit 10 + Brain Monkey, Vitest, Playwright, SCSS, WordPress 6.7+ block patterns (`Block Types`, `Post Types`, `templateLock`, `lock`), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-12-editor-parity-design.md` (phase 4). Phase 3 ended with strict parity at 0 mismatches in all six cells (PR #107).

**Branch:** `feat/editor-parity-phase4`, cut from `main` after PR #107 merged.

- Its upstream is `origin/main`, so push with `git push -u origin feat/editor-parity-phase4`.
- Jon wants **one PR for the whole phase**, opened after the last task and the final review.

## Global Constraints

- WordPress floor 6.7 and PHP 8.1 (`Requires at least: 6.7`, `Requires PHP: 8.1`).
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs. Leave the maintainer's uncommitted `.prettierignore` change alone.
- `pnpm ai:check` passes. In `packages/core`, `composer test`, `composer phpcs` and `composer phpstan` pass, with no new baseline entries.
- `pnpm review`: 0 errors and 0 warnings on all three examples and all three templates. Never reach it through `review.rules` or `review.ignore`.
- `pnpm lint:css`: specificity at most 0,3,1 and nesting depth at most 3.
- Every change to `examples/<x>-theme` is mirrored in `packages/cli/templates/<x>-theme`, and the reverse. The minimal template is generated in `packages/cli/src/create.ts` and `packages/cli/src/minimal-files.ts`, and gets every change that applies to it.
- **Parity stays at 0.** The strict `parity.yml` job passes in all six cells (three themes × WordPress 6.7 and latest). Never fix parity by weakening the check. Do not remove elements or properties, skip pages, add tolerances or ignore a property.
- **The front end does not change on a default site.**
  - The basic example's visual baselines (`home` and `404` at 1280 and 390) pass in compare mode.
  - Lighthouse stays at 100. The a11y, smoke and perf workflows stay green.
  - The one visible change is the new site logo, and it renders only once an admin sets a logo.
- Patterns follow the global rules: native blocks, and no bare HTML comments between blocks. Block attributes and saved HTML change together, so every block stays valid on WordPress 6.7 and latest.
- Core is vendored. Core changes keep working for themes that haven't been updated.
- No mention of external projects or competitors in code, comments, docs, commits or branch names. That includes the pattern copy and the comments this phase removes.
- Docker is not available on the maintainer's machine. Anything that needs wp-env is verified in CI (Task 9).

## Review Focus

1. **A site with no logo set:** the header renders exactly as before, because the site-logo block prints nothing. **A site with a logo:** the logo shows beside the title, 48px wide. Pinned in Task 4.
2. **A `theme.json` whose `contentSize` is not in pixels** (`45rem`, `clamp(...)`, or missing): `$content_width` falls back to 1200, with no PHP warning. Pinned in Task 3.
3. **A child theme:** its own `contentSize` wins. A child `theme.json` without `contentSize` falls back to the parent's. Pinned in Task 3.
4. **A developer who wants core and Pattern Directory patterns back:** one filter returning `false` restores both. Pinned in Task 3.
5. **Classic SCSS selectors that block markup also renders** (`.entry-header` from the templates, `.entry-content` from `core/post-content`, `.skip-link` from core's skip link) stay, so block pages keep their spacing. Pinned in Task 6.

---

### Task 1: Remove the forked-from theme's name from the examples

The templates were cleaned already, and a test in `templates-consistency.test.ts` guards them.

The examples were not cleaned. An example pattern differs from its template twin in only three ways:

- the forked-from theme's name in the copy;
- the basic theme's `frost-*` category slugs;
- the `page-link` credit paragraph.

**Files:**
- Modify: `examples/{basic,advanced,store}-theme/patterns/**/*.php`.
  - Copy each differing pattern from `packages/cli/templates/<x>-theme/patterns/` byte for byte: 28 basic, 22 advanced and 22 store patterns.
  - After the copy, `diff -r` on each example/template `patterns/` pair is empty.
- Modify: `examples/basic-theme/functions.php`.
  - The two categories become `strata-basic-page` and `strata-basic-pricing`.
  - Register them in a named function, `strata_basic_register_pattern_categories()`, hooked on `init`, in the same shape as the templates'.
- Modify: `examples/basic-theme/README.md` and `examples/basic-theme/src/scss/{_variables,_content}.scss`.
  - Delete the comments that name the other theme.
  - In the README, describe the design system and the patterns as StrataWP's own.
- Test: `packages/cli/src/examples-consistency.test.ts`

**Interfaces:**
- Produces: the category slugs `strata-basic-page` and `strata-basic-pricing`, which Task 2 relies on.

- [ ] **Step 1: Write the failing test.** In `examples-consistency.test.ts`, add `it('carries no trace of the forked-from theme in any example')`.
  - It walks every text file of all three example themes, using the file's existing `TEXT_EXTENSIONS` and skipping `SKIP_DIRS`.
  - It expects the list of files matching `/frost/i` to equal `[]`.
- [ ] **Step 2: Run it.** `pnpm --filter @stratawp/cli exec vitest run src/examples-consistency.test.ts`. Expected: FAIL, listing about 78 files.
- [ ] **Step 3: Make the change** described under Files.
- [ ] **Step 4: Run the test again, plus `pnpm review`.** Expected: PASS, and the review stays at 0/0.
- [ ] **Step 5: Commit.** `fix(examples): drop the forked-from theme's name from patterns and docs`

### Task 2: Pattern categories and starter page patterns

Core registers `call-to-action`, `featured`, `footer`, `header`, `posts` and `testimonials`. Today the advanced and store examples register none of their own categories, and the store's `woocommerce` category is registered nowhere.

**Files:**
- Modify: `examples/{advanced,store}-theme/functions.php`. Add the templates' `strata_<x>_register_pattern_categories()`. Each example/template pair then differs only in the namespace lines that already differ.
- Modify: `examples/store-theme/functions.php` and `packages/cli/templates/store-theme/functions.php`. Also register `woocommerce` with the label `__( 'Shop', 'strata-store' )`. "Shop" avoids two "WooCommerce" entries sitting next to the plugin's own category.
- Modify: `patterns/page-home.php`, `page-about.php` and `page-pricing.php` in all six themes. Add these header lines after `Categories:`:
  ```
   * Block Types: core/post-content
   * Post Types: page
  ```
- Test: `packages/cli/src/patterns-consistency.test.ts`

**Interfaces:**
- Consumes: Task 1's basic category slugs.
- Produces, both exported from `patterns-consistency.test.ts`:
  - `CORE_PATTERN_CATEGORIES`, a `string[]` of the six core slugs above;
  - `patternHeaders(dir: string): Array<{ file: string; headers: Record<string, string> }>`, which reads `patterns/**/*.php` recursively. Task 5 reuses it.

- [ ] **Step 1: Write the failing tests**, inside the existing `describe.each(THEME_DIRS)`:
  - `${label} registers every pattern category it uses`: every slug in every `Categories:` header is either in `CORE_PATTERN_CATEGORIES` or is the first argument of a `register_block_pattern_category(` call in the theme's `functions.php`.
  - `${label} offers the page patterns as new-page starters`: for `page-home`, `page-about` and `page-pricing`, `headers['Block Types']` is `'core/post-content'` and `headers['Post Types']` is `'page'`.
- [ ] **Step 2: Run them.** Expected: FAIL in three places:
  - the advanced and store examples (unregistered categories);
  - the store template (`woocommerce`);
  - the starter headers, in all six themes.
- [ ] **Step 3: Make the changes** described under Files.
- [ ] **Step 4: Run** the test file and `pnpm review`. Expected: PASS and 0/0.
- [ ] **Step 5: Commit.** `feat(themes): register every pattern category and offer page starter patterns`

### Task 3: Core `Setup`: theme patterns only, and `$content_width` from `theme.json`

**Files:**
- Modify: `packages/core/src/Components/Setup.php`
- Test: `packages/core/tests/Unit/SetupTest.php`
- Modify: `CLAUDE.md`. Under "Default components", the Setup line becomes "Theme supports, post thumbnails, theme-only patterns, content width from theme.json".

**Interfaces:**
- Produces:
  - `public function restrict_patterns(): void`, hooked on `after_setup_theme`.
    - When `apply_filters( 'stratawp_theme_patterns_only', true )` is truthy, it calls `remove_theme_support( 'core-block-patterns' )` and `add_filter( 'should_load_remote_block_patterns', '__return_false' )`.
    - When the filter returns false, it does neither.
  - `public function setup_content_width(): void` keeps its name and hook.
    - It sets `$GLOBALS['content_width'] = (int) apply_filters( 'stratawp_content_width', $width )`.
    - `$width` is the result of `content_size_from_theme_json()`, or `1200` when that returns `null`.
  - `private function content_size_from_theme_json(): ?int`.
    - It checks the child's `get_stylesheet_directory() . '/theme.json'` first, then the parent's `get_template_directory() . '/theme.json'`.
    - It decodes each file that exists with `wp_json_file_decode( $path, array( 'associative' => true ) )`.
    - It returns the first `settings.layout.contentSize` matching `/^\d+(\.\d+)?px$/`, rounded to an int.
    - A file with no `contentSize` passes on to the next file.
    - A value that isn't in pixels returns `null`, with no fallthrough to the parent and no warning.
    - It reads the files directly rather than calling `wp_get_global_settings()`, which would fill the `theme.json` cache before blocks register.

- [ ] **Step 1: Write the failing tests.**
  - `test_initialize_registers_after_setup_theme_actions` now expects `after_setup_theme` to be added **three** times.
  - `test_restrict_patterns_removes_core_and_remote_patterns_by_default`:
    - leave the filter unhooked, so it returns its default;
    - expect `remove_theme_support('core-block-patterns')` once;
    - expect `Filters\expectAdded('should_load_remote_block_patterns')->once()->with('__return_false')`.
  - `test_restrict_patterns_does_nothing_when_filtered_off`:
    - `Filters\expectApplied('stratawp_theme_patterns_only')->andReturn(false)`;
    - expect `remove_theme_support` never;
    - expect `Filters\expectAdded('should_load_remote_block_patterns')->never()`.
  - `test_content_width_reads_px_content_size`: a temporary `theme.json` with `"contentSize":"720px"` gives `$GLOBALS['content_width'] === 720`.
  - `test_content_width_falls_back_to_1200_for_non_px_values`: a data provider with `['45rem']`, `['clamp(30rem, 50vw, 60rem)']` and `[null]` gives `1200`. `null` means the key is absent.
  - `test_child_theme_content_size_wins_and_falls_back_to_parent`:
    - a child `"640px"` with a parent `"720px"` gives 640;
    - a child `theme.json` without `contentSize`, with a parent `"720px"`, gives 720.
  - `test_content_width_filter_still_applies`: `stratawp_content_width` returning 900 gives 900.

  Test setup:
  - Use real temporary directories (`sys_get_temp_dir()`) for `get_stylesheet_directory` and `get_template_directory`.
  - Stub `wp_json_file_decode` as `json_decode( file_get_contents( $path ), true )`.
- [ ] **Step 2: Run them.** `cd packages/core && composer test -- --filter SetupTest`. Expected: FAIL (an unknown method, and a width of 1200).
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `composer test`, `composer phpcs` and `composer phpstan`. Expected: all pass.
- [ ] **Step 5: Commit.** `feat(core): show only theme patterns and take content width from theme.json`

### Task 4: Site logo in the header patterns

**Files:**
- Modify: `patterns/header-default.php` and `patterns/header-notification-bar.php` in all six themes, twelve files in all. The `-dark` versions are aliases that wrap these, so they need no change.
- Modify: `buildMinimalHeaderPart()` in `packages/cli/src/minimal-files.ts`.
- Test: `packages/cli/src/patterns-consistency.test.ts`. The minimal template check goes in `packages/cli/src/minimal-files.test.ts` (create it if it doesn't exist).

Replace the lone `<!-- wp:site-title /-->` in each header with this flex group:

```html
<!-- wp:group {"style":{"spacing":{"blockGap":"var:preset|spacing|x-small"}},"layout":{"type":"flex","flexWrap":"nowrap","verticalAlignment":"center"}} -->
<div class="wp-block-group">
	<!-- wp:site-logo {"width":48} /-->
	<!-- wp:site-title /-->
</div>
<!-- /wp:group -->
```

- Keep whatever attributes the current `wp:site-title` carries.
- All three themes define the `x-small` spacing preset, so THEME-014 and the "named spacing presets" test stay green.
- The outer `space-between` row keeps two children, so the layout does not move.
- With no logo set, `core/site-logo` renders an empty string on the front end.

- [ ] **Step 1: Write the failing tests.**
  - `${label} header patterns show the site logo beside the title`: in both header patterns, a `wp:site-logo` comment comes before `wp:site-title`, and both sit inside the same `wp:group` whose layout is `flex`.
  - The same check for `buildMinimalHeaderPart()`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Edit** the twelve header patterns and `buildMinimalHeaderPart()`.
- [ ] **Step 4: Run** the tests and `pnpm review`. Expected: PASS and 0/0. Task 9 proves in CI that the front end is unchanged: the visual compare covers `home` and `404`, which have no logo set.
- [ ] **Step 5: Commit.** `feat(themes): add the site logo to the header patterns`

### Task 5: Lock template structure and make copy sections content-only

**Rulings (the spec leaves these to the builder):**
- **Locked in templates:**
  - every `wp:template-part` whose slug is `header` or `footer`;
  - every `wp:post-title` and `wp:post-content` outside a `wp:query` block.

  Each gets `"lock":{"move":true,"remove":true}`. Post titles inside query loops stay unlocked: there they belong to the loop's design, not to the page structure.
- **`contentOnly` sections:** the outermost group of these eleven patterns gets `"templateLock":"contentOnly"`:
  - `hero-one-column`, `hero-two-columns`;
  - `cta-button`, `cta-stacked`;
  - `boxes-two`, `boxes-three`;
  - `testimonials`, `testimonials-image`;
  - `pricing-two-columns`, `pricing-three-columns`, `pricing-four-columns`.

  Their dark full copies (`DARK_FULL_COPIES` in the test file) get it too. Editors can still change text, links, button labels and images. The page starter patterns and the header, footer, posts and WooCommerce patterns stay unlocked, because editors rearrange those.

**Files:**
- Modify: `templates/*.html` in all six themes.
- Modify: the three minimal templates in `packages/cli/src/create.ts`. Move those three strings into `buildMinimalIndexTemplate()`, `buildMinimalSingleTemplate()` and `buildMinimalPageTemplate()` in `minimal-files.ts`, so they can be tested.
- Modify: the eleven light patterns and their dark full copies, in all six themes.
- Test: `packages/cli/src/patterns-consistency.test.ts` for the themes, and `minimal-files.test.ts`.

**Interfaces:**
- Consumes: `patternHeaders` (Task 2).
- Produces: `CONTENT_ONLY_PATTERNS: string[]`, the eleven slugs above, exported from `patterns-consistency.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `${label} templates lock the header, footer, title and content`:
    - in every `templates/*.html`, each matching block's attribute JSON parses and contains `lock: { move: true, remove: true }`;
    - the test tracks `wp:query` open and close comments, to skip blocks inside a query.
  - `${label} copy sections are content-only`: for each slug in `CONTENT_ONLY_PATTERNS`, and for its `-dark` full copy where that file isn't an alias, the attributes of the first block comment include `templateLock: 'contentOnly'`.
  - The minimal template builders pass the same lock check.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Edit** the templates, patterns and minimal builders. Add only the attribute: `lock` and `templateLock` change no saved HTML.
- [ ] **Step 4: Run** the tests and `pnpm review`. Expected: PASS and 0/0.
- [ ] **Step 5: Commit.** `feat(themes): lock template structure and make copy sections content-only`

### Task 6: Remove the classic theme layer

**Files (all six themes):**
- Delete: `header.php`, `footer.php`, `parts/content.php`, `parts/content-none.php`, `inc/Components/Customizer.php` and `inc/Components/Navigation.php`.
- Modify: `index.php`. Keep only `<?php` and a file docblock saying the block templates in `templates/` render the site.
- Modify: `functions.php`. Drop the `use` and `new` lines for `Navigation` and `Customizer`.
- Modify: `src/js/main.ts`. Remove `initMobileMenu()` and its call. Keep the smooth scroll.
- Modify: `src/scss`:
  - Delete `_header.scss`, `_navigation.scss` and `_footer.scss`, and their `@use` lines in `main.scss`.
  - In `_content.scss`:
    - delete `.site-main`, `.site-main article`, `.entry-title`, `.entry-meta` and `.entry-thumbnail`;
    - delete the media query that only touches `.site-main`;
    - keep `.entry-header` and `.entry-content`.
  - In `_reset.scss`, delete `.site`. Keep `.skip-link` and the focus ring.
  - Before deleting any other selector, grep the theme's `templates/`, `parts/*.html` and `patterns/` for its class. A selector that block markup renders stays.
- Modify: `README.md` in each theme, and `AGENTS.md` in the templates, wherever they mention the deleted files, the Customizer or classic menus. `CLAUDE.md` gets no change here beyond Task 3's line.
- Create: `.changeset/editor-parity-editing.md` with `'@stratawp/cli': minor`. Core isn't on npm, so it gets no entry. The note says:
  - the bundled themes are now pure block themes;
  - `header.php`, `footer.php`, `parts/*.php`, the Customizer and Navigation components and the classic menu script are removed;
  - derived themes are unaffected until they copy the change;
  - editors see only the theme's patterns (filter `stratawp_theme_patterns_only`).
- Test: `packages/cli/src/examples-consistency.test.ts` and `packages/cli/src/styles-consistency.test.ts`

**Interfaces:**
- Consumes: `detectTheme` from `@stratawp/theme-review`, which the CLI already depends on.

- [ ] **Step 1: Write the failing tests.**
  - In `examples-consistency.test.ts`, `each bundled theme is detected as a block theme`. For the three examples and three templates:
    - `detectTheme(dir).themeType === 'block'`;
    - none of `header.php`, `footer.php`, `parts/content.php`, `parts/content-none.php`, `inc/Components/Customizer.php` or `inc/Components/Navigation.php` exists.
  - In `styles-consistency.test.ts`, `${label} keeps the classic selectors block markup renders`:
    - `_content.scss` contains `.entry-header` and `.entry-content`, and `_reset.scss` contains `.skip-link`;
    - no `src/scss/*.scss` file contains `.site-main`, `.main-navigation`, `.menu-toggle`, `.site-info` or `.site-branding`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Make the deletions and edits.**
- [ ] **Step 4: Run** these, and expect all to pass:
  - `pnpm build`;
  - `pnpm review`: each theme now reports `Theme type: block (detected)`, at 0/0;
  - `pnpm lint:css`;
  - `pnpm --filter @stratawp/theme-review test`;
  - `pnpm --filter @stratawp/cli test`.

  If a theme-review test assumed an example is hybrid, update it to assert `block`.
- [ ] **Step 5: Commit.** `feat(themes)!: remove the classic theme layer from the bundled themes`

### Task 7: Remove the WooCommerce hooks that only classic store output runs

The store templates are pure block templates (`product-collection`, `cart`, `checkout`, `related-products`, `product-image-gallery`), with no `legacy-template`.

**Ruling (verify before deleting):**
- **Remove:**
  - `loop_shop_columns`, `loop_shop_per_page` and `woocommerce_product_related_products_args`: the product collection and related products blocks set their own columns and counts;
  - `woocommerce_before_cart`: the Cart block never fires it;
  - `woocommerce_checkout_fields`: the Checkout block ignores it;
  - `woocommerce_scripts`, with `get_custom_woocommerce_css()`: `ul.products li.product` is classic loop markup.
- **Keep:**
  - `add_woocommerce_support`, including the gallery supports;
  - `thumbnail_columns`: the Product Image Gallery block renders WooCommerce's classic gallery template, which reads that filter;
  - the three public static helpers.

Before removing each hook, check WooCommerce 10.3.9's source. That is the version the WordPress 6.7 cell pins.

- Download the zip into the scratchpad and grep it. Never run it.
- If a block in the store templates fires the hook, keep it and log the finding in the ledger.

**Files:**
- Modify: `examples/store-theme/inc/Components/WooCommerceIntegration.php` and its template twin.
- Test: `packages/cli/src/examples-consistency.test.ts`

- [ ] **Step 1: Write the failing test.** `store theme registers no classic-only WooCommerce hooks`: in both copies of `WooCommerceIntegration.php`, none of the six hook names above appears, and `woocommerce_product_thumbnails_columns` does.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Check each hook against the WooCommerce source, then edit both files.**
- [ ] **Step 4: Run** the test and `pnpm review`, plus `composer phpcs` in the store theme if it has the script. Expected: PASS and 0/0.
- [ ] **Step 5: Commit.** `refactor(store): drop WooCommerce hooks that only classic templates run`

### Task 8: Editor check of the pattern registry (runs in the parity job)

**Files:**
- Create: `e2e/parity/editing.spec.ts`. `playwright.parity.config.ts` already runs everything in `e2e/parity`.

How the spec works:

- It logs in through the parity `storageState`.
- It opens `/wp-admin/post-new.php` and waits until `window.wp?.apiFetch` exists.
- It reads `/wp/v2/block-patterns/patterns` and `/wp/v2/block-patterns/categories` through `window.wp.apiFetch` in the page.
- It gets the active theme's text domain from `/wp/v2/themes?status=active` (`textdomain`).

- [ ] **Step 1: Write the tests.**
  - `shows only theme and plugin patterns`: no pattern's `source` is `core` or starts with `pattern-directory`.
  - `every theme pattern is in a registered category`: every pattern whose `name` starts with `<textdomain>/` has only `categories` that the categories endpoint returns.
  - `page patterns are offered for new pages`: `<textdomain>/page-home`, `page-about` and `page-pricing` have `block_types` containing `core/post-content` and `post_types` containing `page`.
  - `dark patterns stay out of the inserter`: every `<textdomain>/*-dark` pattern has `inserter === false`.
- [ ] **Step 2: Typecheck.** `pnpm exec tsc -p e2e/parity/tsconfig.json --noEmit`. Expected: no errors. Running the spec needs wp-env, so Task 9 proves it in CI.
- [ ] **Step 3: Commit.** `test(parity): check the editor's pattern registry`

### Task 9: CI verification

- [ ] **Step 1:** Run `pnpm ai:check` locally. Expected: PASS.
- [ ] **Step 2:** Push the branch with `git push -u origin feat/editor-parity-phase4`, and don't open a PR yet. Run the workflows on the branch with `gh workflow run <file> --ref feat/editor-parity-phase4`:
  - `parity.yml`, a11y, smoke and perf;
  - the Visual workflow, in compare mode.
- [ ] **Step 3:** Expected results:
  - all six parity cells pass strictly, including `editing.spec.ts`;
  - the visual compare of `home` and `404` passes;
  - Lighthouse stays at 100;
  - a11y and smoke are green.

  Fix any failure at its root cause, under the Global Constraints, and re-run.
- [ ] **Step 4:** Record the result:
  - add a one-line "Done" note with the run URLs to the spec's phase 4 section;
  - add a dated entry to `.ai/PROJECT_RULES.md`: "bundled themes are pure block themes; editors see only theme patterns";
  - commit: `docs: record editor parity phase 4`.
- [ ] **Step 5:** Hand off to superpowers:finishing-a-development-branch. Jon wants one PR for the phase.
