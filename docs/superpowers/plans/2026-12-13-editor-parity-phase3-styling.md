# Editor Parity Phase 3 (Styling Parity, Approach C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The editor canvas renders the same typography, colours, widths, header, footer, navigation, forms and quotes as the front end for every seeded pattern and template of the three example themes, and the parity job blocks merges at 0 mismatches.

**Architecture:**

- **Harness first.** The parity config uses a 1920x1080 viewport, so fluid type reaches its maximum on both sides. It also measures the header and footer chrome groups and reports invalid blocks in the editor.
- **Remove what fights `theme.json`, then bridge.** The editor stub stylesheet and the page-level wp-admin enqueue go. A shared `_base.scss` (reset, forms, `mark`/`code`/`pre`, `b`/`strong`), with every selector inside `:where()`, loads on the front end through `main.scss` and in the canvas through `add_editor_style`.
- **Move styling to where WordPress loads it in both places.** Header and footer chrome become attributes of group blocks in the parts. Hover effects and the sticky header become plain CSS per core block, loaded with `wp_enqueue_block_style` by a new core `BlockStyles` component, which also registers the four block styles. Custom block CSS goes through `block.json` `style`. The dark duplicates become a `styles/section-dark.json` section style. The Fonts component writes its pairing into `theme.json` through `wp_theme_json_data_theme`.
- **Guard it.** A drift check covers example/template pairs, THEME-014 flags undefined preset slugs, and the last code change makes `parity.yml` strict.

**Tech Stack:** SCSS (sass 1.94, `@use`), plain CSS, PHP 8.1, PHPUnit 10 + Brain Monkey, Vitest, Playwright, WordPress 6.7+ (`theme.json` v3, section styles in `styles/*.json`), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-12-editor-parity-design.md` (phase 3, plus the Product gate rows Metric and Baseline → target). Baseline from the phase 2 run: basic 518, advanced 516, store 561 mismatches on WordPress latest.

## Global Constraints

- WordPress floor 6.7 and PHP 8.1 (`Requires at least: 6.7`, `Requires PHP: 8.1`).
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs.
- `pnpm ai:check` passes (lint, format:check, typecheck, test, review). Core: `composer test`, `composer phpcs` and `composer phpstan` (level 5, no new baseline entries) pass in `packages/core`.
- `pnpm review` stays at 0 errors and 0 warnings on all three examples and all three templates, with no `review.rules` or `review.ignore`. THEME-014 counts.
- `pnpm lint:css`: specificity at most 0,3,1 (0,5,2 in `*woocommerce*` files) and nesting depth at most 3.
- Every change to `examples/<x>-theme` is mirrored in `packages/cli/templates/<x>-theme`, and the reverse. The minimal template is generated in `packages/cli/src/create.ts`.
- **Front end of `examples/basic-theme` stays pixel-identical.** Its visual baselines (`home` and `404` at 1280 and 390) must pass in compare mode (Task 12). The basic template follows the other templates, as it does today. The one open exception is the `page-pricing` pattern, which depends on Jon's answer to call (b) under "Rulings and calls for Jon".
- **Advanced and store (examples and templates) change on the front end only to follow their `theme.json` and template look:** system font instead of Times New Roman, `h2` weight 400, link colour `contrast`, headings inherit colour in dark sections, the template header/footer border lines, navigation underline and button hover, palette colours in block CSS, the store pattern fixes, and the dark alias look (Task 7).
- Header and footer chrome keep their values on the front end: header background `base` (#fff); advanced/store header padding 24px top and bottom (1.5rem 2rem); footer background `neutral` (#eee), padding 48px top and bottom (3rem 2rem).
- Lighthouse stays at 100: no new render-blocking stylesheet request and no remote font request on a default site. Block CSS goes through `block.json` `style` or `wp_enqueue_block_style` with a `path`, so WordPress loads it only with the block and can inline it. The Fonts component stays off by default.
- The a11y, smoke and perf workflows stay green.
- **Block CSS is plain CSS, copied verbatim** into `dist/blocks` (`packages/vite-plugin/src/plugins/blocks.ts:290-293`): no Sass, no nesting and no `//` comments.
  - Colours: the core block CSS in `assets/css/blocks/core/` and the `hero` and `feature-card` CSS use no colour literals (use `var(--wp--preset--color--*)`, `var(--wp--preset--shadow--*)` or `color-mix()` of presets).
  - The query-block CSS (Task 6) maps a literal to a preset only when it exactly equals a palette colour. Other literals (for example `#ff4444`, `rgba(0, 0, 0, 0.15)`) stay as they are, so the store front end does not change (ruling 2).
- `_base.scss` selectors are wrapped in `:where()` and use only `--wp--*` custom properties (the classic `_variables` tokens do not exist in the canvas). A pseudo-element always goes after the `:where()`, never inside it (ruling 3).
- Patterns follow the global rules: native blocks, no bare HTML comments between blocks, watch the `theme.json` `<p>` margins. Block attributes and the saved HTML change together, so every edited block stays valid.
- Core is vendored. Core changes keep working with existing manifests (the legacy `src/css/editor.css` key) and with themes that haven't been updated.
- No mention of external projects or competitors in code, comments, docs, commits or branch names. When a file you edit carries a comment that names an outside project or product ("…-inspired"), delete that comment in the same edit.
- Docker is not available on the maintainer's machine. Anything that needs wp-env (parity, visual, a11y, smoke, perf) is verified in CI in Task 12.
- **Parity reaches 0 by fixing styles, never by weakening the check.** Do not remove elements or properties from `PARITY_ELEMENTS`, skip pages or templates, add tolerances, or ignore a property, unless Jon has ruled in writing that the difference is not visible. Such a ruling is recorded in `.ai/PROJECT_RULES.md` with the run URL.

## Review Focus

1. **An admin's Global Styles change must win in the editor.** `add_editor_style` prefixes `_base` selectors with `.editor-styles-wrapper` (0,1,0). So a `_base` rule on an element that `theme.json` also styles can beat Global Styles in the canvas only. Pinned in Task 3: `_base` never targets body, root or headings. Its `pre` rules apply only to `pre:not(.wp-block-code, .wp-block-preformatted)`, so they never compete with `theme.json` `core/code` or `core/preformatted`.
2. **A derived theme that hasn't been updated:** a manifest that still has the legacy `src/css/editor.css` key keeps getting `add_editor_style` (the existing `AssetsTest` stays green, Task 2). SCSS that reads `--font-body` / `--font-heading` still gets values while Fonts is enabled (Task 9, compat variables test), and the templates' own `_variables.scss` no longer overrides them (Task 9, ruling 6).
3. **Saved content or a database template references a `*-dark` slug** (for example `page-pricing.php`): it still resolves, renders dark, and the alias is hidden from the inserter. Pinned in Task 7.
4. **Google Fonts can't be resolved:** the request fails, or a filter forces `google-api` mode without a settings save. Fonts still load through the Google stylesheet in both the editor and the front end, with no PHP warning. Pinned in Task 9.
5. **A child theme is active:** both the parent's and the child's `assets/css/blocks/core/*.css` load, and self-hosted font files are found in the child first. Pinned in Task 2 and Task 9.

## Rulings and calls for Jon

### Calls for Jon: changes users will see

These are the plan writer's rulings. Each one changes what visitors see, so the PR body (Task 12 Step 2) lists them first. **Jon decided both on 2026-12-13:** (a) accepted as written; (b) keep the eight as full copies (the alternative below).

- **(a) Advanced and store header and footer padding grows on mobile** (Task 5). At `≤768px`, the `:root` token override no longer reaches the header and footer, because their padding now lives on the chrome group. The side padding goes from 16px to 32px, and the footer's top and bottom padding from 32px to 48px. Desktop values do not change. This applies to the advanced and store examples and all three templates.
- **(b) Eight of the 18 dark aliases change look** (Task 7). Today the dark twins of boxes-two, boxes-three, cta-stacked, pricing-two-columns, pricing-three-columns, pricing-four-columns, testimonials and testimonials-image darken the inner cards, not the section. As aliases they show a dark band around outlined cards.
  - This includes `pricing-three-columns-dark`, which `page-pricing.php` uses in **all six themes**. So the basic example's pricing page changes too, which conflicts with "the basic front end stays identical" for that pattern. (The `home` and `404` baselines don't cover it, so the visual check won't catch it.)
  - **Alternative:** keep those eight dark patterns as full copies with `Inserter: no`, and alias only the other ten. Nothing visible changes, but eight duplicates stay to maintain. **Jon chose this alternative (2026-12-13).**
- The other writer rulings are flagged in their tasks: Task 9 (Google faces resolved on settings save) and Task 10 (one landmark per minimal part).

### Maintainer rulings (review of 2026-12-12)

Each ruling is written into its task. The tests named there pin it.

1. **`pre` keeps today's front-end look** (Task 3). The `_typography` `pre` rules move into `_base` as `:where(pre:not(.wp-block-code))`, so `theme.json` `core/code` still owns `.wp-block-code`. The test forbids only declarations on a bare `pre` or `.wp-block-code` that duplicate `theme.json`, not the `:not(.wp-block-code)` rule.
   - **Writer addition (confirm):** `core/preformatted` also renders a `pre` that `theme.json` styles (background, padding). In the canvas the `.editor-styles-wrapper` prefix would tie it with `theme.json` at 0,1,0. So the selector is `:where(pre:not(.wp-block-code, .wp-block-preformatted))`, and the test checks `.wp-block-preformatted` against `core/preformatted` the same way.
2. **Store query-block CSS moves verbatim** (Task 6). Every inner rule from `_woocommerce.scss` moves into the blocks' plain `style.css`: `.product-image`, `.product-info`, `.product-title`, `.product-rating`, `.product-price`, `.product-actions`, `.sale-badge`, `.category-image`, `.category-info`, `.category-name`, `.category-count`, `.category-description` and the hover `translateY`. A colour becomes a preset only when it exactly equals a palette colour. Other literals stay. The front end does not change. Two writer notes: the moved rules are lines 6-200 (the ruling said 9-204, but 202-204 is the header of the `.woocommerce` section, which stays), and the one flattened selector over the 0,3,1 lint cap is written with a `:where()` root (see Task 6).
3. **Pseudo-elements stay outside `:where()`** (Task 3). Write `:where(*), :where(*)::before, :where(*)::after` and `:where(input, textarea)::placeholder`. The test rejects any `:where(` list that contains `::`. With ruling 4 the placeholder rule becomes `:where(form) :where(input, textarea)::placeholder`.
4. **Form rules are scoped to forms** (Task 3): `:where(form) :where(input, select, textarea)`. Editor controls inside the canvas, such as block placeholders, are then not styled. Front-end inputs sit inside forms, so the front end is unchanged.
   - **Residual risk:** an input outside a `<form>` loses the base look on both sides. In the canvas this includes blocks whose editor markup has no form, such as `core/search`. If parity reports `input` on such a page, fix it with a block-scoped rule in core block CSS (Task 5), not by widening the scope.
5. **The dead-className test reads only block markup** (Task 8): `patterns/**/*.php`, `templates/*.html` and `parts/*.html`. Classic PHP (`parts/*.php`, `header.php` and the like) is out of scope, and phase 4 removes it. `var:preset|color|base` is a preset reference, not a colour literal.
6. **`--font-heading` and `--font-body` stop overriding Fonts** (Task 9). Today the templates' `_variables.scss` (shared and drift-checked) sets both on `:root`, which overrides the Fonts component's variables on the front end. After Task 4, the classic `.site-title` (`_header.scss`) and `.entry-title` (`_content.scss`) still read them, so the lines can't simply go. They are aliased to the Fonts presets, with the current value as the fallback.
7. **The sticky header keeps `backdrop-filter: blur(10px)`** (Task 5), in `template-part.css` in every theme except the basic example. The front end does not change.
8. **Twelve light files per theme carry `"borderColor":"contrast"`** (Task 7, correction). They are author-box, boxes-two, boxes-three, cta-button, cta-stacked, newsletter-signup, pricing-two-columns, pricing-three-columns, pricing-four-columns, product-box, testimonials and testimonials-image.
9. **The store's `768px` media block stays** (Task 6, correction). In `examples/store-theme/src/scss/_woocommerce.scss`, the `@media (max-width: 768px)` block runs from line 310 to 336 and also wraps `.woocommerce` rules (320-335). Remove only lines 296-308 (the whole `1024px` block) and the block-specific rules at 311-318. The template twin is byte-identical today.
10. **Pullquote keeps its italic and colour** (Task 4, correction). Moving the `blockquote` italic and colour into `:root :where(.wp-block-quote)` no longer styles the bare `blockquote` inside `core/pullquote`. So `core/pullquote` in `theme.json` gets the same `fontStyle` and `color.text`, and the front end does not change.
11. **Deliberate deviation from the spec: navigation** (Task 5). The spec puts navigation styling in `theme.json`. Submenu styling needs `:not(.has-background)` selectors that `theme.json` can't express, so it lives in `navigation.css`, loaded with `wp_enqueue_block_style` in both the editor and the front end. The existing `core/navigation` `theme.json` entry is extended only for what it can express (link colour and decoration, typography), and only if such a value moves.

Test fixes from the same review: Task 5's core block CSS test also asserts that the expected files exist (12), Task 1 asserts the viewport from `createParityConfig()` instead of a tautology (13), and Task 4's fluid-type test is labelled a regression guard (14).

---

### Task 1: Harness: full-width canvas, chrome groups and block validity

**Files:**

- Modify: `packages/testing/src/config.ts` (`createParityConfig`, lines 111-134)
- Modify: `packages/testing/src/parity/types.ts`, `elements.ts`, `collect.ts`, `compare.ts`
- Modify: `e2e/parity/parity.spec.ts`
- Create: `.changeset/editor-parity-styling.md` (`@stratawp/testing`: patch)
- Test: `packages/testing/src/__tests__/parity-config.test.ts`, `packages/testing/src/parity/__tests__/elements.test.ts`, `collect.test.ts`, `compare.test.ts`

**Interfaces:**

- Produces:
  - `export const PARITY_VIEWPORT = { width: 1920, height: 1080 } as const` in `config.ts`. The chromium project uses `{ ...DEVICES.chromium, viewport: PARITY_VIEWPORT }`. Why: WordPress fluid type stops growing at `layout.wideSize` (1200px). At 1280px the canvas, which loses about 280px to the inspector, is narrower than that, so `h2` gave 30px on the front and 28.5px in the editor.
  - `Mismatch.property: ParityProperty | 'missing' | 'validity'`.
  - Two new `PARITY_ELEMENTS` entries with the `BAR` properties:
    - `header-group`: `header.wp-block-template-part .wp-block-group`
    - `footer-group`: `footer.wp-block-template-part .wp-block-group`
    - The first match is the outermost group, which carries the chrome after Task 5. In post content both are absent on both sides.
  - `TEMPLATE_PARITY_ELEMENTS` keys become `['root', 'header', 'header-group', 'footer', 'footer-group']`.
  - `export function collectInvalidBlocks(): string[]` in `collect.ts`. It is self-contained (serialisable for `page.evaluate`). It reads `window.wp?.data?.select('core/block-editor')`, walks `getClientIdsWithDescendants()`, and returns the `name` of every block whose `isValid === false`. Without the store it returns `[]`.
  - `export function validityMismatches(page: string, invalidBlocks: string[]): Mismatch[]` in `compare.ts`: one `{ page, element: 'block:<name>', property: 'validity', front: 'valid', editor: 'invalid' }` per entry.
  - Spec change: after collecting the editor snapshot, every test runs `page.evaluate(collectInvalidBlocks)` on the top-level page, not the canvas frame. `compareAndRecord(name, front, editor, invalid)` appends `validityMismatches` and adds 1 to `checked`.

- [ ] **Step 1: Write the failing tests**

- `parity-config.test.ts`:
  - `it('uses a 1920x1080 viewport so fluid type reaches its maximum in the editor canvas')`: build `config = createParityConfig({ testDir: './e2e/parity' })` and assert `config.projects?.[0]?.use?.viewport` `toEqual({ width: 1920, height: 1080 })`. It fails today, because the chromium project uses the device's 1280x720 viewport.
  - No arithmetic on `PARITY_VIEWPORT` itself: a check such as `PARITY_VIEWPORT.width - 320 >= 1200` passes whatever the config does (ruling 13).
- `elements.test.ts`: update the key list to the five keys above, and add `it('measures the outermost group inside the header and footer parts')`, which checks both selectors.
- `collect.test.ts` (jsdom), with a fake `window.wp` store:
  - `it('lists invalid blocks, including nested ones')` gives `['core/cover', 'core/paragraph']`.
  - `it('returns [] without a block editor store')`.
  - `it('collectInvalidBlocks is serialisable')`: the same `new Function` round trip as `collectStyles`.
- `compare.test.ts`: `it('reports each invalid block as a validity mismatch')` gives exactly `[{ page: 'p1', element: 'block:core/cover', property: 'validity', front: 'valid', editor: 'invalid' }]`.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/testing exec vitest run src/parity src/__tests__/parity-config.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement, then update the spec and write the changeset** (one sentence: wider parity viewport, chrome-group and block-validity checks)

- [ ] **Step 4: Run the tests, the build and the type checks, and confirm they pass**

Run: `pnpm --filter @stratawp/testing test && pnpm --filter @stratawp/testing typecheck && pnpm --filter @stratawp/testing build && pnpm exec tsc --noEmit -p e2e/parity/tsconfig.json`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit** (the files above, staged by path)

```bash
git commit -m "test(parity): compare at 1920px, measure header and footer groups, report invalid blocks"
```

### Task 2: Core: canvas-only editor styles and the BlockStyles component

**Files:**

- Modify: `packages/core/src/Components/Assets.php`. Remove the `admin_enqueue_scripts` hook (line 44) and `enqueue_editor_assets()` (lines 104-124). Keep `register_editor_styles()`, including the legacy `src/css/editor.css` key.
- Modify: `packages/core/src/Components/Setup.php:38-40`. Remove `add_editor_style( 'dist/css/editor.css' )` and keep `add_theme_support( 'editor-styles' )`.
- Create: `packages/core/src/Components/BlockStyles.php`
- Modify: `packages/core/src/Theme.php` (`get_default_components()` adds `new Components\BlockStyles()` after `Blocks`)
- Modify: `functions.php` in the six themes (`use StrataWP\Components\BlockStyles;` and `new BlockStyles(),` after `new Blocks(),`)
- Modify: `src/scss/_utilities.scss` in the six themes. Delete the `.is-style-shadow-light`, `.is-style-shadow-solid`, `.is-style-hidden-mobile` and `.is-style-columns-reverse` rules, which now come from core.
- Modify: `CLAUDE.md` (Default components list: add BlockStyles; one paragraph on `assets/css/blocks/core/<block>.css` and the `stratawp_block_styles` filter)
- Test: `packages/core/tests/Unit/BlockStylesTest.php` (new), `AssetsTest.php`, `SetupTest.php`, `ThemeDefaultsTest.php`

**Interfaces:**

- Produces:
  - `class BlockStyles implements ComponentInterface`, slug `block-styles`. `initialize()` adds two `init` actions: `register_block_styles` and `enqueue_core_block_css`.
  - `public function get_block_styles(): array`. It returns `apply_filters( 'stratawp_block_styles', $defaults )`, a list of `array{ blocks: string[], name: string, label: string, inline_style: string }`. The defaults copy today's SCSS rules exactly, so basic's front end does not change:
    - `columns-reverse`: blocks `['core/columns']`, label `__( 'Reverse on mobile', 'stratawp' )`, and `@media only screen and (max-width: 782px) { .is-style-columns-reverse { flex-direction: column-reverse; } }`.
    - `shadow-light` and `shadow-solid`: blocks `['core/group', 'core/columns', 'core/column', 'core/image']`, and `.is-style-shadow-light { box-shadow: var(--wp--preset--shadow--light); }` (`--solid` likewise).
    - `hidden-mobile`: the same four blocks, and `@media only screen and (max-width: 600px) { .is-style-hidden-mobile { display: none !important; } }`.
  - `public function register_block_styles(): void` calls `register_block_style( $block, [ 'name', 'label', 'inline_style' ] )` once per block per style.
  - `public function enqueue_core_block_css(): void`. For `get_template_directory()`, and also `get_stylesheet_directory()` when that differs, it does the following for each file in `assets/css/blocks/core/*.css`, sorted:
    - calls `wp_enqueue_block_style( "core/<name>", [ 'handle' => …, 'src' => <dir uri>/assets/css/blocks/core/<name>.css, 'path' => <absolute path>, 'ver' => (string) filemtime( path ) ] )`;
    - uses the handle `stratawp-core-<name>` for the parent and `stratawp-child-core-<name>` for the child.
    - A missing directory enqueues nothing.

- [ ] **Step 1: Write the failing tests**

- `BlockStylesTest`:
  - `test_initialize_hooks_init_twice`.
  - `test_registers_every_default_style_for_each_block`: `register_block_style` is called 13 times, including `->with('core/columns', Mockery::on(fn ($a) => $a['name'] === 'columns-reverse' && str_contains($a['inline_style'], 'max-width: 782px')))`.
  - `test_block_styles_are_filterable`: the filter returns `[]`, and `register_block_style` is never called.
  - `test_enqueues_core_block_css_from_the_theme`: a temp theme with `assets/css/blocks/core/navigation.css` gives one call for `core/navigation` with handle `stratawp-core-navigation`, the `path` and a string `ver`.
  - `test_child_theme_core_block_css_is_enqueued_too`: the child has `button.css`, which gives handle `stratawp-child-core-button`; the parent's files still load.
  - `test_no_core_block_css_directory_enqueues_nothing`.
- `AssetsTest`:
  - In `test_initialize_hooks_editor_canvas_style_registration`, `admin_enqueue_scripts` becomes `->never()`.
  - Delete the three `enqueue_editor_assets` tests (`test_editor_css_loads_from_js_entry_css_array`, `test_editor_legacy_standalone_css_key_still_loads` and `test_editor_enqueues_nothing_when_no_editor_entries_exist`).
  - The `register_editor_styles` tests stay unchanged.
- `SetupTest`: `test_setup_theme_declares_editor_styles_without_a_fixed_stylesheet`. `add_theme_support('editor-styles')` is called once, `add_editor_style` never, and the other calls are stubbed with `Functions\when`.
- `ThemeDefaultsTest`: assert `block-styles` is among the default slugs.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `cd packages/core && composer test`. Expected: FAIL (`BlockStyles` not found, `admin_enqueue_scripts` added).

- [ ] **Step 3: Implement the component and the Assets/Setup removals, then wire it into the six `functions.php` and delete the four SCSS rules**

- [ ] **Step 4: Run the core gate and the theme gate, and confirm they pass**

Run: `cd packages/core && composer test && composer phpcs && composer phpstan`, then from the root `pnpm build && pnpm review && pnpm lint:css`.
Expected: PASS, and review 0/0.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(core): register block styles and per-block core CSS in both editor and front end; drop the wp-admin editor enqueue"
```

### Task 3: The bridge: one `_base.scss` in both places, the editor stub removed

**Files (in each of the six themes, relative to the theme):**

- Create: `src/scss/_base.scss`, `src/scss/editor.scss` (only a header comment and `@use 'base';`)
- Modify:
  - `src/js/editor.ts`: `import '../css/editor.css'` becomes `import '../scss/editor.scss'`.
  - `src/scss/main.scss`: import `base` right after `variables` (`@use 'base';` in the basic example, `@import 'base';` elsewhere).
  - Delete `@import 'forms'` / `@use 'forms'` from `main.scss`.
- Modify: `src/scss/_reset.scss`, `_typography.scss`, `_utilities.scss` (rules moved out)
- Delete: `src/css/editor.css` (the 33-line stub: body font, `.wp-block` max-widths and unscoped block rules), `src/scss/_forms.scss`
- Create: `packages/cli/src/test-utils/scss.ts`, `packages/cli/src/styles-consistency.test.ts`

**Interfaces:**

- Produces:
  - `export function topLevelRules(scss: string): Array<{ selectors: string[]; props: string[]; body: string }>` in `test-utils/scss.ts`.
    - It strips `/* */` and `//` comments and walks the text with a brace-depth counter.
    - It records the selector text before each `{` at depth 0 (split on top-level commas, trimmed) and the property names declared at depth 1.
    - It descends into `@media` blocks as if they were depth 0.
    - Tasks 4 and 5 reuse it.
  - `export const THEME_DIRS: Array<{ label: string; theme: string; dir: string }>` in the same file, covering the six themes (examples and templates), the way `blocks-consistency.test.ts` builds them.

**What moves into `_base.scss`**, per theme, from that theme's own files (the basic example keeps its own values):

- From `_reset`: box-sizing, the interactive-element transitions, link `text-decoration-thickness`, the `b`/`strong`/`th` weight, and `mark`.
- All of `_forms`.
- `code` and `pre` from `_typography`, and `*:not(.wp-block-code) > code` from `_utilities`.

**What stays front-only in `_reset`:** `html` `scroll-behavior`, `body` margin and font smoothing, the focus ring, `.skip-link` and `.site`.

**Rewrites when moving:**

- Every selector becomes `:where(<original list>)`, followed by at most one pseudo-element. A pseudo-element never goes inside `:where()`, which drops it (ruling 3):
  - `*, *::before, *::after` becomes `:where(*), :where(*)::before, :where(*)::after`;
  - `::placeholder` becomes `:where(form) :where(input, textarea)::placeholder`.
- **Form rules are scoped to forms** (ruling 4). Every rule from `_forms` that selects `input`, `select` or `textarea` becomes `:where(form) :where(<original list>)`, for example `:where(form) :where(input, select, textarea)` and `:where(form) :where(input:focus, textarea:focus)`. Editor UI controls inside the canvas, such as block placeholders, are not in a form, so they keep the editor's look. Front-end inputs sit inside forms, so the front end is unchanged.
  - Residual risk: an input outside a `<form>` loses the base look on both sides. In the canvas that includes blocks whose editor markup has no form, such as `core/search`. If parity reports `input` there, add a block-scoped rule to core block CSS (Task 5); don't widen the scope.
- **`pre` keeps today's front-end look** (ruling 1). The `pre` rule from `_typography` becomes `:where(pre:not(.wp-block-code, .wp-block-preformatted))` with all its declarations, so `theme.json` `core/code` still owns `.wp-block-code`. `.wp-block-preformatted` is excluded too, because `core/preformatted` also renders a `pre` that `theme.json` styles, and in the canvas the `.editor-styles-wrapper` prefix would tie it at 0,1,0 (writer addition, listed under the rulings). `pre code` becomes `:where(pre code)` and stays unscoped: it only undoes the inline `code` look, including inside `.wp-block-code`, and sets nothing `theme.json` sets.
- `var(--color-bg-alt)` becomes `var(--wp--preset--color--neutral)`. `var(--radius-sm)`, `var(--radius-md)` and `var(--font-mono)` become the literal values from that theme's `_variables.scss`.
- In the templates, input `font-family` becomes `inherit`.

- [ ] **Step 1: Write the failing tests** (`styles-consistency.test.ts`, `describe.each(THEME_DIRS)`)

- `it('<theme> loads the shared base on the front end and in the canvas')`:
  - `editor.ts` imports `../scss/editor.scss`;
  - `editor.scss` without comments is exactly `@use 'base';`;
  - `main.scss` imports `base`;
  - `src/css/editor.css` and `src/scss/_forms.scss` do not exist.
- `it('<theme> base selectors are wrapped in :where()')`: every selector from `topLevelRules(_base)` matches `/^:where\(.+\)(::[a-z-]+)?$/`.
- `it('<theme> base keeps pseudo-elements outside :where()')`: for every selector, the text inside each balanced `:where(…)` group contains no `::`. `:where(*)::before` passes; `:where(*::before)` and `:where(::placeholder)` fail (ruling 3).
- `it('<theme> base scopes form controls to forms')`: every selector whose `:where()` list has an entry starting with `input`, `select` or `textarea` starts with `:where(form) ` (ruling 4).
- `it('<theme> base uses only WordPress custom properties')`: every `var(--name` in `_base` has a name starting with `wp--`.
- `it('<theme> base leaves page-level, heading and classic selectors alone')`: no selector contains `body`, `html`, `:root`, `h1` to `h6`, `.site`, `.main-navigation` or `.menu`.
- `it('<theme> base keeps the pre look off the blocks theme.json styles')` (ruling 1):
  - map the theme's `theme.json` `styles.blocks['core/code']` keys to CSS properties (`typography.fontSize` → `font-size`, `typography.fontFamily` → `font-family`, `spacing.padding` → `padding*`, `border` → `border*`, `color.background` → `background-color`, `color.text` → `color`), and `styles.blocks['core/preformatted']` the same way;
  - a `_base` rule whose `:where()` list has an entry that is exactly `pre` or `.wp-block-code` declares none of the `core/code` properties, and one with an entry exactly `.wp-block-preformatted` declares none of the `core/preformatted` properties;
  - a rule with the entry `pre:not(.wp-block-code, .wp-block-preformatted)` exists and declares `overflow-x`, so today's `pre` look is kept. The test does not limit what that rule declares.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/styles-consistency.test.ts`. Expected: FAIL.

- [ ] **Step 3: Move the rules in all six themes**

- [ ] **Step 4: Build, check the editor entry, lint, and run the tests**

Run: `pnpm build && node -e "const m=require('./examples/basic-theme/dist/.vite/manifest.json')['src/js/editor.ts']; const css=require('fs').readFileSync('examples/basic-theme/dist/'+m.css[0],'utf8'); if(m.css.length!==1||!css.includes(':where(')||/font-family:-apple-system/.test(css)) process.exit(1)"`
Expected: exit 0. The editor entry has one stylesheet, it is the base, and the stub's body font is gone.

Then run `pnpm lint:css && pnpm --filter @stratawp/cli exec vitest run src/styles-consistency.test.ts && pnpm review`. Expected: PASS, and 0/0.

- [ ] **Step 5: Commit** (by path, including the deletions)

```bash
git commit -m "feat(themes): share a :where()-scoped base stylesheet between the editor and the front end, remove the editor stub"
```

### Task 4: Re-sync advanced and store, stop overriding `theme.json`, drift check

**Files:**

- Modify: `examples/advanced-theme/src/scss/{_variables,_typography,_utilities}.scss` and `examples/store-theme/src/scss/{_variables,_typography,_utilities}.scss`. Each becomes byte-identical to its template twin, which aliases `--wp--preset--*` instead of hard-coding `#0000ff` and the heading sizes and weights. This fixes the undefined `--font-body` that renders Times New Roman.
- Modify, in all three templates and the advanced and store examples:
  - `src/scss/_reset.scss`: the `body` rule keeps only `margin` and font smoothing (it drops font-family, font-size, line-height, color and background-color);
  - `src/scss/_typography.scss`: drop `font-family: var(--font-heading)` from `h1`–`h6`, and reduce `blockquote` to `margin: 2rem 0` plus its `p:last-child` rule.
- Modify: `theme.json` of the advanced and store examples and the three templates (`styles.blocks['core/quote']` adds `typography.fontStyle: "italic"` and `color.text: "color-mix(in srgb, var(--wp--preset--color--contrast) 70%, var(--wp--preset--color--base))"`). The quote's look moves out of SCSS, and the front end is unchanged. The basic example's `theme.json` is untouched.
- Modify: the same five `theme.json` files. `styles.blocks['core/pullquote']` gets the same `typography.fontStyle` and `color.text` (ruling 10). Today the bare `blockquote` rule also styles the `blockquote` inside `core/pullquote`. Once the italic and colour live in `:root :where(.wp-block-quote)`, the pullquote would lose them, so its own entry carries them and the front end is unchanged.
- Create: `packages/cli/src/styles-drift.test.ts`

**Interfaces:**

- Consumes: `topLevelRules`, `THEME_DIRS` (Task 3).
- Produces, in `styles-drift.test.ts`:
  - `export const SHARED_FILES: string[]`, starting as `['src/scss/_base.scss', 'src/scss/editor.scss', 'src/scss/_variables.scss', 'src/scss/_typography.scss']`. Tasks 5 and 7 append to it.
  - `export const INTENTIONAL_DIFFERENCES: Record<string, string[]>`, starting as `{ 'basic-theme': ['src/scss/_base.scss', 'src/scss/_variables.scss', 'src/scss/_typography.scss'] }`, with the comment "the basic example keeps its own look (spec, phase 3)". A listed file may differ or be absent on one side.
  - `function normalise(text: string): string`: CRLF becomes LF, trailing whitespace is trimmed, and `@package \S+` becomes `@package THEME`. Examples and templates share the same slug tokens, so no other normalisation is needed.

- [ ] **Step 1: Write the failing tests**

- `describe.each(['basic-theme', 'advanced-theme', 'store-theme'])`, `it('<theme>: shared style files match between example and template')`: for each file in `SHARED_FILES` and not in `INTENTIONAL_DIFFERENCES[theme]`, both files exist and `normalise(example) === normalise(template)`, with the path as the assertion message.
- `describe.each(THEME_DIRS)`, `it('<theme> SCSS leaves root, heading, link and quote styling to theme.json')`. Across `src/scss/**/*.scss`, using `topLevelRules`. A rule selects X when one of its selectors, after unwrapping a single `:where(…)`, has a comma-separated entry equal to X:
  - a rule selecting `body` declares none of `font-family`, `font-size`, `line-height`, `color` or `background-color`;
  - a rule selecting `h1`–`h6` declares none of `font-family`, `font-size`, `font-weight`, `line-height` or `color`;
  - a rule selecting `a` declares no `color`;
  - a rule selecting `blockquote` declares none of `font-style`, `color`, `border*` or `padding*`.
- `describe.each(THEME_DIRS)`, `it('<theme> quote and pullquote carry the quote look in theme.json')`: for every theme except the basic example, `styles.blocks['core/quote']` and `styles.blocks['core/pullquote']` both have `typography.fontStyle === 'italic'` and the `color.text` value above (ruling 10).
- `describe.each(THEME_DIRS)`, `it('<theme> fluid type reaches its maximum inside the parity canvas')`: `settings.typography.fluid.maxViewportWidth ?? settings.layout.wideSize`, in px, is at most `1600`. **Regression guard:** it passes before the change (every theme's `wideSize` is 1200px today) and keeps a later `theme.json` edit from pushing the fluid maximum past what the parity canvas reaches (ruling 14).

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/styles-drift.test.ts`. Expected: FAIL (the advanced/store `_variables` drift, the template `body` and heading declarations, and the quote and pullquote entries). The fluid-type regression guard passes.

- [ ] **Step 3: Copy the template partials, remove the declarations, add the quote styles**

- [ ] **Step 4: Run the tests and the gate, and confirm they pass**

Run: `pnpm --filter @stratawp/cli exec vitest run src/styles-drift.test.ts src/styles-consistency.test.ts && pnpm build && pnpm lint:css && pnpm review`
Expected: PASS, and 0/0.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "fix(themes): advanced and store follow their theme.json; add the example/template style drift check"
```

### Task 5: Header, footer, navigation and button styling into blocks

**Files (six themes unless noted):**

- Modify: `parts/header.html`, `parts/footer.html`. A chrome group wraps the existing `wp:pattern`. In the basic example, the skip-link `wp:html` stays first, outside the group.
- Modify: `templates/archive-product.html`, `page-cart.html`, `page-checkout.html` and `single-product.html` (store example and template). Add `"className":"site-header"` / `"className":"site-footer"` to the template-part blocks, as every other template has.
- Create: `assets/css/blocks/core/template-part.css` and `assets/css/blocks/core/navigation.css` (all six). Create `assets/css/blocks/core/button.css` and `assets/css/blocks/core/social-links.css` in every theme except the basic example.
- Modify: `src/scss/_header.scss`, `_footer.scss`, `_navigation.scss`, `_utilities.scss`. Remove every rule whose selector targets block markup (`.wp-block-*`, `.site-header`, `.site-footer`). Classic-only selectors stay (`.site-branding`, `.site-title`, `.site-description`, `.site-info`, `.strata-badge`, `.main-navigation`, `.menu`, `.menu-toggle`). Delete `.wp-block-group:hover`, which only sets a transition.
- Modify: root `package.json`. `lint:css` also lints `"examples/*/assets/css/**/*.css"` and `"packages/cli/templates/*/assets/css/**/*.css"`.
- Modify: `packages/cli/src/styles-drift.test.ts`. `SHARED_FILES` gains the four core block CSS paths. `INTENTIONAL_DIFFERENCES['basic-theme']` gains all four.
- Test: `packages/cli/src/styles-consistency.test.ts`

**Interfaces:**

- Consumes: `BlockStyles::enqueue_core_block_css()` (Task 2) loads these files in the canvas and on the front end. Parity elements `header-group` and `footer-group` (Task 1) measure the chrome groups.

**Chrome groups.** The group's attributes and its saved HTML (`has-<slug>-background-color has-background`, inline padding and border) must match.

- Every chrome group uses `"layout":{"type":"default"}` and wraps the pattern unchanged. The old wrapper padding becomes the group's padding, so the rendered box is the same as today. Explicit padding also cancels the default padding WordPress gives `.wp-block-group.has-background`.
- The chrome lives in the parts, not in the `*-default` patterns, so a dark alias inserted into a part (Task 7) is not painted over.

| Part   | Basic example                                     | All other themes                                                                                                                                                                                         |
| ------ | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| header | `backgroundColor: base`, padding `0` on all sides | `backgroundColor: base`, padding `1.5rem 2rem` (top, right, bottom, left as `1.5rem`, `2rem`, `1.5rem`, `2rem`), `border.bottom` `{ color: "var:preset\|color\|neutral", width: "1px", style: "solid" }` |
| footer | `backgroundColor: neutral`, padding `3rem 2rem`   | the same, plus `border.top` `{ color: "var:preset\|color\|neutral", width: "1px", style: "solid" }`                                                                                                      |

**Core block CSS** (flat selectors, values from today's SCSS):

- `template-part.css`:
  - `.wp-block-template-part.site-header`: `position: sticky; top: 0; z-index: 100`.
  - `.wp-block-template-part.site-footer`: `text-align: center`.
  - In the non-basic themes, also the header `box-shadow` and its `:hover` shadow, written as `color-mix(in srgb, var(--wp--preset--color--contrast) 5%, transparent)` and `… 8% …`, plus the `transition`.
  - In the same themes, the header keeps `backdrop-filter: blur(10px)` (ruling 7), so the front end is unchanged. Every `_header.scss` that sets it today (all but the basic example) loses it in this task, and `template-part.css` carries it.
  - `.site-footer .is-style-no-bullets` and the footer columns' mobile rule move here.
- `navigation.css`: the responsive container padding, open/close button border, `.has-background` open-button hover, submenu container colours and padding, and submenu link padding.
  - Drop the invalid `border: var(--wp--preset--color--contrast)` declaration, which renders nothing today.
  - In the non-basic themes, add the `.wp-block-navigation-item a::after` underline: a gradient from `var(--wp--preset--color--primary)` to `var(--wp--preset--color--secondary)`, hidden at `max-width: 768px`.
  - **Deliberate deviation from the spec** (ruling 11). The spec moves navigation styling into `theme.json` `styles.blocks`. The submenu rules need `.wp-block-navigation:not(.has-background) …` selectors, which `theme.json` can't express, so they stay in `navigation.css`. `wp_enqueue_block_style` loads it in both the editor and the front end, which gives the same parity. If a value `theme.json` can express moves (link colour or decoration, typography), it goes into the existing `core/navigation` entry instead, not into `navigation.css`.
- `button.css` (non-basic): the `.wp-block-button__link` transition, `::before` sheen (`color-mix(in srgb, var(--wp--preset--color--base) 20%, transparent)`), and the hover lift and shadow (`color-mix(... contrast 15% ...)`), plus `:active`.
- `social-links.css` (non-basic): the `.wp-block-social-links a` hover transform and colour, without `!important`.

The spec's "footer double padding" is the SCSS wrapper padding stacked on the block's own padding. It is now declared once, on the chrome group, and the rendered box keeps its size, because the basic `404` visual baseline shows the footer.

**Ruling (flag for Jon, call (a)):** in the advanced and store examples and all three templates, the `≤768px` `:root` token override no longer reaches the header and footer. On mobile the side padding goes from 16px to 32px, and the footer's vertical padding from 32px to 48px. Desktop values are unchanged.

- [ ] **Step 1: Write the failing tests** (`styles-consistency.test.ts`)

- `it('<theme> header and footer parts carry their chrome on a group block')`:
  - parse the first `wp:group` comment of each part as JSON;
  - assert `backgroundColor`, the padding sides, the border (non-basic) and `layout.type === 'default'` from the table;
  - check that the group contains `<!-- wp:pattern {"slug":"<ns>/header-default"} /-->` (or `footer-default`).
- `it('<theme> SCSS no longer styles block markup or the part wrappers')`: in `_header`, `_footer`, `_navigation` and `_utilities`, no selector from `topLevelRules` contains `.wp-block-`, `.site-header` or `.site-footer`.
- `it('<theme> every template uses the site-header and site-footer part classes')`: every `wp:template-part` with slug `header` in `templates/*.html` has `className` `site-header` (`footer` likewise).
- `it('<theme> core block CSS is plain CSS with palette colours')`:
  - the expected files exist (ruling 12): `template-part.css` and `navigation.css` in every theme, plus `button.css` and `social-links.css` in every theme except the basic example. Without this the loop below passes on an empty directory, so the test would pass before the change;
  - the directory holds no other file: each file name is one of `template-part`, `navigation`, `button` or `social-links`;
  - each file contains no `&`, `$`, `@use`, `@import` or `//`;
  - each file does not match `/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i`.
- `it('<theme> sticky header keeps its backdrop blur')`: in every theme except the basic example, `template-part.css` contains `backdrop-filter: blur(10px)` (ruling 7).
- `it('<theme> navigation CSS holds only what theme.json cannot express')` (ruling 11): a rule in `navigation.css` that declares `color` or `text-decoration` has a selector containing `:not(`, `.has-background`, `:hover`, `:focus` or `::after`. A plain link colour or decoration belongs in `theme.json` `core/navigation`. Today's rules pass this, so it is a regression guard.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/styles-consistency.test.ts src/styles-drift.test.ts`. Expected: FAIL, including the core block CSS test (the files don't exist yet). The navigation regression guard passes.

- [ ] **Step 3: Edit the parts, templates and SCSS, write the CSS files, extend `lint:css`**

- [ ] **Step 4: Run the tests and the gate, and confirm they pass**

Run: `pnpm --filter @stratawp/cli test && pnpm lint:css && pnpm build && pnpm review`
Expected: PASS, and 0/0.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(themes): header and footer chrome on group blocks, navigation and button styles as block CSS"
```

### Task 6: Custom block CSS through `block.json`, with palette presets

**Files:**

- Modify: `src/blocks/hero/style.css` and `src/blocks/feature-card/style.css` (six themes)
- Create: `src/blocks/portfolio-grid/style.css` and `src/blocks/team-members/style.css` (advanced example and template). Their `block.json` gains `"style": "file:./style.css"`.
- Create: `src/blocks/featured-products/style.css` and `src/blocks/product-categories/style.css` (store example and template), with the same `block.json` change.
- Modify: `src/scss/_woocommerce.scss` (store example and template, byte-identical today; check both before editing, ruling 9):
  - Remove lines 6-200: the "Featured Products Block" header comment, `.strata-featured-products` (9-121), the "Product Categories Block" header and `.strata-product-categories` (126-200). The "WooCommerce Product Grid Enhancements" header at 202-204 and the `.woocommerce` rules from 205 stay.
  - Remove the whole `@media (max-width: 1024px)` block (296-308), which holds only block rules.
  - In the `@media (max-width: 768px)` block (310-336), remove only the block-specific rules (311-318). The media block and its `.woocommerce` rules (320-335) stay.
- Test: `packages/cli/src/blocks-consistency.test.ts`

**Colour mapping for `hero` and `feature-card`** (literal colour → preset). These two blocks have no colour literals afterwards:

| Literal                        | Preset                                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `#fff` / `#ffffff`             | `--wp--preset--color--base`                                                                  |
| `#000` / `#000000` / `#111827` | `--wp--preset--color--contrast`                                                              |
| `#0000ff` / `#3b82f6`          | `--wp--preset--color--primary`                                                               |
| `#000099` / `#2563eb`          | `--wp--preset--color--secondary`                                                             |
| `#eee` / `#eeeeee` / `#e5e7eb` | `--wp--preset--color--neutral`                                                               |
| `#6b7280`                      | `color-mix(in srgb, var(--wp--preset--color--contrast) 60%, var(--wp--preset--color--base))` |
| any `rgba(…)` box-shadow       | `var(--wp--preset--shadow--light)`                                                           |

- The basic example's values equal its palette, so its hero and feature card render the same as today. Its hover shadow `0 0 50px rgba(10,10,10,.1)` is exactly the `light` preset.

**Store query blocks: the rules move verbatim** (ruling 2). Every rule inside `.strata-featured-products` and `.strata-product-categories` moves into `featured-products/style.css` and `product-categories/style.css` with its declarations unchanged:

- the grid and `.columns-2` to `.columns-6`; the cards (`.product-item`, `.category-item`) with their `:hover` `translateY(-5px)` and shadow; `.product-link`, `.category-link`;
- `.product-image` (with its `img`, the image hover `scale(1.05)` and `.sale-badge`), `.product-info`, `.product-title`, `.product-rating` (with `.star-rating`), `.product-price` (with `del`), `.product-actions` (with `.button` and its hover `translateY(-2px)`);
- `.category-image`, `.category-info`, `.category-name`, `.category-count`, `.category-description`;
- the `1024px` and `768px` media rules removed from `_woocommerce.scss`.

Rewrites while moving, and nothing else:

- The nesting is flattened into plain selectors that start with the block root (`.strata-featured-products .product-image .sale-badge`).
- One flattened selector, `.strata-featured-products .product-actions .button:hover`, is 0,4,0, over the 0,3,1 lint cap for `src/**/*.css`. Write it as `:where(.strata-featured-products) .product-actions .button:hover` (0,3,0). WooCommerce's button hover sets no `transform` or `box-shadow`, so nothing outranks it.
- A colour becomes a preset only when it exactly equals a palette colour of that theme's `theme.json` (three-digit hex expanded, case ignored): `#fff` becomes `var(--wp--preset--color--base)` and `#eee` becomes `var(--wp--preset--color--neutral)`. `var(--wp--preset--color--primary, #0000ff)` loses its fallback, because the preset is always defined.
- Every other literal stays as it is: `#ff4444`, `#ffc107`, `#999`, `#666`, `rgba(0, 0, 0, 0.1)` and `rgba(0, 0, 0, 0.15)`. The store front end does not change. (`#f9f9f9` is in the `.woocommerce` rules, which stay in SCSS.)

**Advanced query blocks.** `portfolio-grid` and `team-members` have no styling today:

- They get the same grid on `.portfolio-grid` and `.team-grid` (the wrappers from `render.php`), with the same `.columns-N` and media rules.
- Their cards (`.portfolio-item`, `.team-member`) copy the store card rule as moved above, literals included.

- [ ] **Step 1: Write the failing tests** (`blocks-consistency.test.ts`, over `blockDirs`)

- `it('<block> ships plain CSS through block.json style')`: `style.css` exists, `block.json` `style === 'file:./style.css'`, and the file has no `&`, `$`, `@use`, `@import` or `//`.
- `it('<block> CSS uses a preset wherever a colour equals the palette')`: for every block, no hex literal in the CSS equals a palette colour of that theme's `theme.json` (three-digit hex expanded, case ignored), and no `var(--wp--preset--…)` has a fallback.
- `it('hero and feature-card CSS has no colour literals')`: for `hero` and `feature-card` only, there is no match for `/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i`.
- `it('query blocks lay out a columns-N grid')`: for `portfolio-grid`, `team-members`, `featured-products` and `product-categories`, the CSS contains `display: grid` and a selector with `.columns-N` for N in 2 to 6.
- `it('store query blocks keep every card rule from _woocommerce.scss')` (ruling 2): `featured-products/style.css` has a selector with each of `.product-item:hover`, `.product-link`, `.product-image`, `.sale-badge`, `.product-info`, `.product-title`, `.product-rating`, `.star-rating`, `.product-price`, `.product-actions` and `.button:hover`, and contains `translateY(-5px)`, `#ff4444` and `rgba(0, 0, 0, 0.15)`. `product-categories/style.css` has `.category-item:hover`, `.category-link`, `.category-image`, `.category-info`, `.category-name`, `.category-count` and `.category-description`, and contains `translateY(-5px)` and `#666`.
- `it('the store stylesheet no longer styles the custom blocks')`: neither `_woocommerce.scss` contains `.strata-featured-products` or `.strata-product-categories`, and both still contain `@media (max-width: 768px)` followed by the `.woocommerce` `li.product` rule (ruling 9).

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/blocks-consistency.test.ts`. Expected: FAIL.

- [ ] **Step 3: Write the CSS and update the `block.json` files and `_woocommerce.scss`**

- [ ] **Step 4: Run the tests and the gate, and confirm they pass**

Run: `pnpm --filter @stratawp/cli exec vitest run src/blocks-consistency.test.ts && pnpm lint:css && pnpm build && test -f examples/store-theme/dist/blocks/featured-products/style.css && test -f examples/advanced-theme/dist/blocks/portfolio-grid/style.css && pnpm review`
Expected: PASS, both files exist, and 0/0.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(blocks): grid CSS for the query blocks, palette presets instead of colour literals"
```

### Task 7: The dark section style replaces the dark duplicates

**Files (six themes):**

- Create: `styles/section-dark.json`
- Modify: the 18 `patterns/<name>-dark.php` files, rewritten as aliases. The names are author-box, boxes-three, boxes-two, cta-button, cta-stacked, footer-default, footer-mega, footer-stacked, footer-three-columns, header-default, header-notification-bar, newsletter-signup, pricing-four-columns, pricing-three-columns, pricing-two-columns, product-box, testimonials and testimonials-image.
- Modify: the 12 light patterns per theme that set `"borderColor":"contrast"` (ruling 8): author-box, boxes-two, boxes-three, cta-button, cta-stacked, newsletter-signup, pricing-two-columns, pricing-three-columns, pricing-four-columns, product-box, testimonials and testimonials-image. Drop the attribute and its `has-border-color has-contrast-border-color` classes, and keep the border width.
  - The border then uses `currentColor`. That is `contrast` in a light section, so the light look is unchanged, and `base` inside the dark one.
- Modify: `.github/workflows/release-theme.yml` (copy `"${THEME_DIR}"/styles` next to `assets`) and `packages/cli/src/utils/deploy-config.ts` (`deployInclude` gains `'styles/**'`). Without them the section style never ships.
- Modify: `packages/cli/src/styles-drift.test.ts` (`SHARED_FILES` gains `styles/section-dark.json`)
- Create: `packages/cli/src/patterns-consistency.test.ts`

**Interfaces:**

- **`styles/section-dark.json`:**
  - `$schema` `https://schemas.wp.org/trunk/theme.json`, `version: 3`, `title: "Dark"`, `slug: "section-dark"`, `blockTypes: ["core/group", "core/columns", "core/column"]`.
  - `styles.color`: `background` is `var:preset|color|contrast` and `text` is `var:preset|color|base`.
  - `styles.elements`:
    - `link.color.text` and `heading.color.text` are `var:preset|color|base`;
    - `button.color` has `background` `var:preset|color|base` and `text` `var:preset|color|contrast`.
  - Add further element colours only where a current dark twin sets them on descendants. Compare each pair with `git diff --no-index` before rewriting it.
- **Alias shape** (the PHP header keeps `Title`, `Slug: <ns>/<name>-dark` and `Categories`, and adds `Inserter: no`). The wrapper copies the light pattern's outer `align`, and leaves it out when the light pattern has none:

```html
<!-- wp:group {"align":"full","className":"is-style-section-dark","layout":{"type":"default"}} -->
<div class="wp-block-group alignfull is-style-section-dark">
  <!-- wp:pattern {"slug":"<ns>/<name>"} /-->
</div>
<!-- /wp:group -->
```

- This removes the undefined `var:preset|color|background` from `footer-default-dark.php` in every theme.
- **Ruling (flag for Jon, call (b)):** eight dark twins darkened inner cards, not the section: boxes-two, boxes-three, cta-stacked, the three pricing tables and the two testimonials patterns. Their aliases now render a dark band around outlined cards.
  - This includes `pricing-three-columns-dark`, which `page-pricing.php` references in all six themes. So the basic example's pricing page changes, against "the basic front end stays identical", and its `home`/`404` baselines won't show it.
  - **Decided (Jon, 2026-12-13): keep those eight as full copies.** Their `-dark` files stay as they are, apart from adding `Inserter: no` to their headers. Only the other ten become aliases, so nothing visible changes, and `page-pricing` keeps its current look in every theme. The tests read the list from `export const DARK_FULL_COPIES: string[]` in `patterns-consistency.test.ts`, which is set to the eight names: `['boxes-two', 'boxes-three', 'cta-stacked', 'pricing-two-columns', 'pricing-three-columns', 'pricing-four-columns', 'testimonials', 'testimonials-image']`.

- [ ] **Step 1: Write the failing tests** (`patterns-consistency.test.ts`, `describe.each(THEME_DIRS)`)

- `it('<theme> defines the dark section style for groups and columns')`: the JSON values above.
- `it('<theme> keeps every dark slug as a hidden alias of its light pattern')`. For each of the 18 names not in `DARK_FULL_COPIES`:
  - the header has `Slug: <ns>/<name>-dark` and `Inserter: no`;
  - the markup after `?>`, with whitespace collapsed, matches the alias shape;
  - the referenced light file exists with `Slug: <ns>/<name>`;
  - the wrapper's `align` equals the light pattern's first block `align`.
- `it('<theme> hides the dark full copies from the inserter')`: each name in `DARK_FULL_COPIES` has `Slug: <ns>/<name>-dark` and `Inserter: no`, and its markup is not the alias shape. With the eight names it checks each of them.
- `it('<theme> light section patterns let borders follow the text colour')`: none of the 18 light files contains `"borderColor":"contrast"` or `has-contrast-border-color`. Before the change, the 12 files listed above fail it in every theme.
- `it('release zip and deploy ship styles/')`: `release-theme.yml` contains `"${THEME_DIR}"/styles`, and `deploy-config.ts` contains `'styles/**'`.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/patterns-consistency.test.ts`. Expected: FAIL.

- [ ] **Step 3: Write the style file, the aliases, the border edits and the packaging lines**

- [ ] **Step 4: Run the CLI tests (pattern slug resolution included) and the gate, and confirm they pass**

Run: `pnpm --filter @stratawp/cli test && pnpm build && pnpm review`
Expected: PASS, and 0/0.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(themes): dark section style; dark patterns become hidden aliases of the light ones"
```

### Task 8: Pattern markup fixes and THEME-014

**Files:**

- Modify (store example and template):
  - `patterns/woocommerce/{product-hero,sale-banner,shop-by-category,featured-products-showcase}.php`
  - `templates/{archive-product,page-cart,page-checkout,single-product}.html`
- Modify (six themes): the `templates/*.html` that carry `"className":"site-content"` (index, page, single, 404, search, blank, no-title), `patterns/page-home.php`, `page-about.php`, `product-box.php`, `newsletter-signup.php`, `posts.php`, `comments.php` and `templates/single.html`
- Create: `packages/theme-review/src/rules/presets.ts`. Modify: `packages/theme-review/src/rules/index.ts` (import, and add `THEME_014` after `THEME_013`)
- Modify (docs): `packages/theme-review/README.md`, `docs/ai-tooling.md` and the three `packages/cli/templates/*/.ai/skills/theme-review/SKILL.md` (a THEME-014 row in each rule table). Append `@stratawp/theme-review`: minor to `.changeset/editor-parity-styling.md`.
- Test: `packages/theme-review/src/__tests__/rules-presets.test.ts`, `packages/cli/src/patterns-consistency.test.ts`

**Markup rulings.** Each attribute change is made in the block comment and the saved HTML together.

- **Spacing slugs.** In both `var:preset|spacing|N` and `var(--wp--preset--spacing--N)`:
  - `10` and `20` become `x-small`;
  - `30` becomes `small`;
  - `40` becomes `medium`;
  - `50` becomes `large`;
  - `60` becomes `x-large`.
  - The numeric slugs are undefined today and render as 0, so store spacing grows. That is intended.
- **`product-hero.php`:**
  - the `wp:cover` gets the saved markup WordPress 6.7 produces for a cover with `url`: an `<img class="wp-block-cover__image-background" alt="" src="…" data-object-fit="cover"/>` after the overlay span;
  - white text becomes `"textColor":"base"` with `has-base-color has-text-color`.
- **`sale-banner.php`:** `backgroundColor` moves out of `style` to the top level, with `has-primary-background-color has-background`. White text is fixed as in product-hero.
- **`shop-by-category.php`:** `style.backgroundColor` (a CSS variable) becomes top-level `"backgroundColor":"neutral"` with its classes.
- **Dead classNames:** remove `site-content`, `stacked`, `welcome`, `post-meta`, `entry-footer`, `entry-comments` and `is-style-outline-background` from block markup (patterns, block templates and `parts/*.html`). No block CSS uses them. Where a class sits in both the attributes and the HTML, remove both. Classic PHP keeps its classes until phase 4 (ruling 5).

**THEME-014 interface:**

- `export const THEME_014: Rule`:
  - `id: 'THEME-014'`;
  - `description: 'markup only references presets that theme.json defines'`;
  - `severity: 'warning'`, `appliesTo: ['block', 'hybrid']`.
- It scans files matching `/^(patterns\/.+\.php|templates\/.+\.html|parts\/.+\.html|styles\/.+\.json)$/` (`patterns/woocommerce/` included) for `/var:preset\|([a-z-]+)\|([a-z0-9-]+)/g`.
  - Each unknown slug gives one finding, with `file`, `line` (via `lineOf`) and the message `` `Unknown ${type} preset "${slug}"; theme.json defines: ${list}` ``.
- `export function definedPresetSlugs(themeJson: unknown): Map<string, Set<string> | null>`. Defined slugs come from the root `settings` and every `settings.blocks.*`, by type:

  | Type        | Source                    | WordPress-defaults flag       |
  | ----------- | ------------------------- | ----------------------------- |
  | color       | `color.palette`           | `color.defaultPalette`        |
  | gradient    | `color.gradients`         | `color.defaultGradients`      |
  | duotone     | `color.duotone`           | `color.defaultDuotone`        |
  | spacing     | `spacing.spacingSizes`    | `spacing.defaultSpacingSizes` |
  | font-size   | `typography.fontSizes`    | `typography.defaultFontSizes` |
  | font-family | `typography.fontFamilies` | none, so always checked       |
  | shadow      | `shadow.presets`          | `shadow.defaultPresets`       |
  - A type whose flag is not explicitly `false` maps to `null` (unchecked), because WordPress then supplies slugs a static check can't see.
  - Unknown types are ignored. A missing or invalid `theme.json` gives no findings (THEME-006 reports it).

- [ ] **Step 1: Write the failing tests**

`rules-presets.test.ts` (with `runRule` and `goodBlockFiles()`):

- `it('flags an undefined colour slug with file and line')`: `var:preset|color|background` with `defaultPalette: false` and palette `[base]` gives one warning on `patterns/x.php` at the right line.
- `it('accepts slugs defined at the root or under settings.blocks')`.
- `it('skips a type while WordPress defaults are on')`: `var:preset|spacing|40` with no `defaultSpacingSizes: false` gives `[]`.
- `it('scans nested patterns, templates, parts and styles')`.
- `it('always checks font families')`.
- `it('is registered after THEME-013')`: the `RULES` ids end with `['THEME-013', 'THEME-014']`.

`patterns-consistency.test.ts`:

- `it('<theme> uses only named spacing presets')`: no `var:preset|spacing|\d` and no `--wp--preset--spacing--\d`.
- `it('<theme> keeps colours in block attributes, not in style')`: no block comment's JSON (with `<?php … ?>` replaced by `"X"` before parsing) has `style.backgroundColor` or a literal `style.color.text`. A preset reference such as `var:preset|color|base` is not a literal and passes (ruling 5).
- `it('<theme> has no dead classNames')`: none of the seven names appears in a `className` attribute or a `class` attribute. It scans only block markup: `patterns/**/*.php`, `templates/*.html` and `parts/*.html` (ruling 5). Classic PHP (`parts/*.php`, `header.php`, `footer.php` and the like) is out of scope: `parts/content.php` still prints `entry-footer` for the classic templates, and phase 4 removes those files.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/theme-review exec vitest run src/__tests__/rules-presets.test.ts && pnpm --filter @stratawp/cli exec vitest run src/patterns-consistency.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the rule, then fix the markup in all six themes**

- [ ] **Step 4: Run the tests and the full review, and confirm they pass**

Run: `pnpm --filter @stratawp/theme-review test && pnpm --filter @stratawp/cli test && pnpm build && pnpm review`
Expected: PASS, and review reports 0 errors and 0 warnings for all six themes, with THEME-014 active.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(theme-review): THEME-014 flags undefined preset slugs; fix store spacing, invalid store patterns and dead classNames"
```

### Task 9: Fonts reach the editor through `theme.json`

**Files:**

- Modify: `packages/core/src/Components/Fonts.php`
- Create: `packages/core/tests/Stubs/WP_Theme_JSON_Data.php` (a minimal class with `__construct(array $data)`, `get_data(): array` and `update_with(array $new): self`, which records the update). Modify: `packages/core/tests/bootstrap.php` (require it when the class does not exist).
- Modify: `src/scss/_variables.scss` in the three templates and the advanced and store examples (shared and drift-checked since Task 4), ruling 6. See "Theme font variables" below.
- Test: `packages/core/tests/Unit/FontsTest.php`, `packages/cli/src/styles-consistency.test.ts`

**Interfaces:**

- Consumes: the existing options, modes and `get_font_pairings()`. Modes and pairings do not change.
- Produces:
  - **Hooks.**
    - Always, next to the admin hooks: `add_option_<name>` and `update_option_<name>` call `queue_google_font_resolution` for `stratawp_font_loading_mode`, `stratawp_font_mode`, `stratawp_font_pairing` and the four `stratawp_custom_*` options.
    - When not disabled: `add_filter( 'wp_theme_json_data_theme', [ $this, 'filter_theme_json' ] )`.
    - In `google-api` mode only, while the stored faces don't match the current URL: `add_action( 'enqueue_block_assets', [ $this, 'enqueue_google_fonts' ] )`. That hook covers the front end and the canvas.
    - `wp_head` and `wp_enqueue_scripts` are no longer used, and `output_font_css_variables()` is removed.
  - `public function get_selected_fonts(): array{ heading: FontSpec, body: FontSpec }`, where `FontSpec` is `array{ family: string, category: string, weights: int[], system: bool }`, from the pairing or the custom options.
  - `public function get_google_fonts_url(): ?string`: the css2 URL that `enqueue_google_fonts()` builds today, extracted; `null` when both fonts are system fonts.
  - `public static function parse_font_faces( string $css ): array<string, list<array{ fontFamily: string, fontStyle: string, fontWeight: string, src: string[], unicodeRange?: string, fontDisplay: string }>>`, keyed by family, from the `@font-face` blocks of a css2 response.
  - `public function queue_google_font_resolution(): void` adds `resolve_google_font_faces` on `shutdown` once per request.
  - `public function resolve_google_font_faces(): void`.
    - In `google-api` mode, it requests `get_google_fonts_url()` with `wp_remote_get` and a current desktop Chrome `user-agent`, so Google serves woff2.
    - On a 200 response it stores the option `stratawp_google_font_faces` as `[ 'url' => <url>, 'faces' => parse_font_faces( body ) ]`, with autoload off.
    - On any error it stores nothing and does not warn.
  - `public function get_self_hosted_faces( string $family, int[] $weights ): array`.
    - It looks in `get_theme_file_path( 'assets/fonts' )` (the child first) for `<sanitize_title(family)>.woff2` (a variable font, with weight `"<min> <max>"` from `$weights`), `<slug>-<weight>.woff2` and `<slug>-<weight>-italic.woff2`.
    - `src` is `file:./assets/fonts/<file>` and `fontDisplay` is `swap`.
    - No files gives `[]`: the family alone, with the theme's own faces or `@fontsource`, as the self-hosted mode documents today.
    - The result can be changed through `apply_filters( 'stratawp_font_faces', $faces, $family, $mode )`.
  - `public function filter_theme_json( \WP_Theme_JSON_Data $data ): \WP_Theme_JSON_Data`. It returns `$data->update_with( [ 'version' => 3, 'settings' => …, 'styles' => … ] )`:
    - **`settings.typography.fontFamilies`** is the theme's existing list (from `$data->get_data()`, so the theme's slugs survive) minus any `stratawp-*` slugs, plus:
      - `{ slug: 'stratawp-heading', name: 'Heading', fontFamily, fontFace }`;
      - `{ slug: 'stratawp-body', name: 'Body', fontFamily, fontFace }`.
      - `fontFamily` is `'Family Name', <category>`, or the system stack as-is when `system` is true. The current code wraps that stack in quotes, which is wrong.
      - `fontFace` comes from the stored Google faces (Google URLs) or from `get_self_hosted_faces`.
    - **`styles.typography.fontFamily`** is `var:preset|font-family|stratawp-body`, and **`styles.elements.heading.typography.fontFamily`** is `var:preset|font-family|stratawp-heading`.
    - **`styles.typography.fontSize`** (`<n>px`) and **`lineHeight`** are set only when `stratawp_base_font_size` / `stratawp_line_height` were saved (`get_option` returns `false` otherwise).
    - **`styles.css`** is the theme's existing `styles.css` with `:root{--font-heading:var(--wp--preset--font-family--stratawp-heading);--font-body:var(--wp--preset--font-family--stratawp-body);}` appended. These compatibility variables serve SCSS that reads them, and they reach the canvas too.
  - The class docblock describes the modes as delivering through `theme.json`.

**Theme font variables** (ruling 6). Today the templates' `_variables.scss` sets `--font-heading` and `--font-body` to `var(--wp--preset--font-family--system-font)` on `:root`. That overrides the Fonts component's variables on the front end, so an enabled pairing never reaches the SCSS that reads them.

- Readers after Task 4: `_header.scss` (`.site-title`) and `_content.scss` (`.entry-title`) still use `var(--font-heading)`. Both are classic selectors that phase 4 removes. Nothing reads `--font-body` once Task 4 drops it from `body`, but it stays for derived themes.
- So the lines are aliased, not deleted:
  - `--font-heading: var(--wp--preset--font-family--stratawp-heading, var(--wp--preset--font-family--system-font));`
  - `--font-body: var(--wp--preset--font-family--stratawp-body, var(--wp--preset--font-family--system-font));`
- With Fonts on, the `stratawp-*` presets exist and win. With Fonts off (the default) the fallback gives today's value, so the front end does not change. The old comment ("The Fonts component overrides these at wp_head") is rewritten to say this.
- If phase 4 removes the last readers first, delete both lines instead.
- The basic example keeps its own `--font-*` lines (it is on the intentional-differences list). Nothing in it reads them.

**Ruling (flag for Jon):** the Google css2 endpoint returns a stylesheet, not font files, so it can't be a `fontFace` `src` itself. Resolving it on settings save gives real Google (gstatic) font URLs in `fontFace`, and the canvas gets them through `theme.json` with no extra hook. The stylesheet enqueue stays as the fallback.

- [ ] **Step 1: Write the failing tests** (`FontsTest`, extending `mock_options`)

- Update `test_initialize_on_fresh_install_registers_no_frontend_hooks`: `wp_theme_json_data_theme` and `enqueue_block_assets` are never added; the admin hooks and the `update_option_stratawp_font_pairing` hook are added.
- Replace tests 4 and 5:
  - `test_google_api_mode_filters_theme_json_and_falls_back_to_the_stylesheet_until_resolved`: the filter is added once, `enqueue_block_assets` once, and `wp_head` and `wp_enqueue_scripts` never.
  - `test_self_hosted_mode_filters_theme_json_without_remote_requests`: the filter once, and `enqueue_block_assets` never.
- `test_filter_keeps_theme_families_and_adds_heading_and_body`: given a theme with `system-font`, the families are `['system-font', 'stratawp-heading', 'stratawp-body']`, and `styles.typography.fontFamily === 'var:preset|font-family|stratawp-body'`.
- `test_system_body_font_is_not_quoted`: with the `inter-system` pairing, the body `fontFamily` starts with `-apple-system`.
- `test_google_faces_use_stored_google_urls`: with stored `{ url: <current>, faces }`, `fontFace[0].src[0]` starts with `https://fonts.gstatic.com/`.
- `test_parse_font_faces_reads_family_weight_style_src_and_range`: a two-block css2 fixture with Latin and Latin-Ext ranges.
- `test_resolution_failure_stores_nothing_and_keeps_the_stylesheet_fallback`: `wp_remote_get` returns a `WP_Error` stub; `update_option` is never called.
- `test_self_hosted_faces_come_from_theme_font_files`: a temp theme with `playfair-display-700.woff2` gives a `src` of `file:./assets/fonts/playfair-display-700.woff2` and weight `700`.
- `test_child_theme_font_files_win`: when the child and parent both have the file, the child path is used.
- `test_base_size_and_line_height_apply_only_when_saved`.
- `test_compat_variables_append_to_existing_theme_css`: `styles.css` keeps the theme's CSS and contains `--font-body:var(--wp--preset--font-family--stratawp-body)`.
- Keep test 7 (`sanitize_font_loading_mode`).
- `styles-consistency.test.ts`, `describe.each(THEME_DIRS)` without the basic example: `it('<theme> font variables defer to the Fonts presets')`. In `_variables.scss`, `--font-heading` is exactly `var(--wp--preset--font-family--stratawp-heading, var(--wp--preset--font-family--system-font))`, and `--font-body` is the same with `stratawp-body` (ruling 6).

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `(cd packages/core && composer test -- --filter FontsTest); pnpm --filter @stratawp/cli exec vitest run src/styles-consistency.test.ts`. Expected: FAIL in both.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the core gate and the theme checks, and confirm they pass.** Run: `(cd packages/core && composer test && composer phpcs && composer phpstan) && pnpm --filter @stratawp/cli exec vitest run src/styles-consistency.test.ts src/styles-drift.test.ts && pnpm build && pnpm lint:css`. Expected: PASS.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(core): Fonts delivers the chosen pairing through theme.json so the editor matches"
```

### Task 10: Minimal template

**Files:**

- Create: `packages/cli/src/minimal-files.ts`
- Modify: `packages/cli/src/create.ts` (the minimal branch of `createBasicStructure`: write `theme.json` at lines 516-531, `main.css` at lines 549-553 and the parts at about lines 634-661 from the builders)
- Modify: `packages/cli/src/minimal-functions.ts` (`buildMinimalFunctionsPhp`)
- Test: `packages/cli/src/__tests__/minimal-template.test.ts`

**Interfaces:**

- Produces:
  - `export function buildMinimalThemeJson(): Record<string, unknown>`:
    - `$schema`, `version: 3`;
    - `settings`: `{ appearanceTools: true, layout: { contentSize: '800px', wideSize: '1200px' }, typography: { fontFamilies: [{ slug: 'system-font', name: 'System Font', fontFamily: 'system-ui, sans-serif' }] } }`;
    - `styles`: `{ typography: { fontFamily: 'var:preset|font-family|system-font' } }`.
  - `export function buildMinimalMainCss(name: string): string`: only the header comment `/* Main stylesheet for <name> */`. The `body` font rule moves to `theme.json`.
  - `export function buildMinimalHeaderPart(): string` and `export function buildMinimalFooterPart(): string`: the current parts with the outer group's `tagName` removed. The templates' `wp:template-part` already renders `<header>`/`<footer>`, so today's parts nest a second landmark. **Ruling:** this a11y fix rides along because the same lines are being moved.
  - `buildMinimalFunctionsPhp(slug)` adds an `after_setup_theme` closure:
    - it calls `add_theme_support( 'editor-styles' )`;
    - when `dist/.vite/manifest.json` exists, it calls `add_editor_style( 'dist/' . $css )` for each entry in the manifest's `['src/js/editor.ts']['css']`.
    - `src/css/editor.css` stays as the editor stylesheet.

- [ ] **Step 1: Write the failing tests**

- `it('writes theme.json version 3 with base typography')`.
- `it('main.css has no body font rule')`: no match for `/body\s*\{/`.
- `it('parts render one landmark each')`: neither part's markup contains `"tagName"`.
- `it('functions.php declares editor styles and registers the editor entry CSS')`: the output contains `add_theme_support( 'editor-styles' )`, `add_editor_style(` and `'src/js/editor.ts'`.
- `it('functions.php stays valid PHP')`: write it to a temp file and run `php -l` when `php` is on `PATH`, otherwise skip.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/__tests__/minimal-template.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the builders and use them in `create.ts`**

- [ ] **Step 4: Run the CLI tests and typecheck, and confirm they pass.** Run: `pnpm --filter @stratawp/cli test && pnpm --filter @stratawp/cli typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "feat(cli): minimal template gets theme.json v3 typography and editor styles"
```

### Task 11: Make the parity job blocking

**Precondition:** do not start until Task 12 Step 4 shows `mismatched: 0` in all six parity reports. This is the last code change of the phase.

**Files:**

- Modify: `.github/workflows/parity.yml`:
  - remove `continue-on-error: true` and its "Report-only until editor parity phase 3" comment from the `parity` job;
  - the `Editor parity` step env gains `STRATAWP_PARITY_STRICT: '1'`;
  - the "Warn when the parity report is missing" step becomes an error (`::error::` and `exit 1`).
- Modify: `CLAUDE.md` (Testing: the parity job blocks at 0 mismatches), `.ai/skills/testing/SKILL.md`, `.ai/PROJECT_RULES.md` (a dated decision with the run URL: strict parity, how to triage a failure, and the no-weakening rule). Append `@stratawp/cli`: minor (templates) to `.changeset/editor-parity-styling.md`.
- Test: `packages/testing/src/__tests__/parity-workflow.test.ts` (new, reads the workflow as text)

- [ ] **Step 1: Write the failing test**

- `it('runs parity strictly and blocks the merge')`: the `parity` job has no `continue-on-error`, and the `Editor parity` step sets `STRATAWP_PARITY_STRICT: '1'`.
- `it('keeps the full matrix')`: `theme: [basic-theme, advanced-theme, store-theme]` and `wp: ['6.7', 'latest']`.

- [ ] **Step 2: Run it and confirm it fails.** Run: `pnpm --filter @stratawp/testing exec vitest run src/__tests__/parity-workflow.test.ts`. Expected: FAIL.

- [ ] **Step 3: Edit the workflow and the docs**

- [ ] **Step 4: Run the gate.** Run: `pnpm ai:check`. Expected: PASS.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "ci(parity): block merges on editor parity mismatches"
```

### Task 12: Verify on CI

This task needs the maintainer's go-ahead to push and open a pull request. wp-env only runs in CI.

- [ ] **Step 1: Run the local gate.** Run: `pnpm ai:check && (cd packages/core && composer test && composer phpcs && composer phpstan)`. Expected: PASS.

- [ ] **Step 2: With Jon's OK, push `feat/editor-parity-phase3` and open the PR.** The body opens with calls (a) and (b) from "Rulings and calls for Jon", then lists the other rulings marked "flag for Jon" (Tasks 9 and 10), the maintainer rulings 1-11 and the spec deviation for navigation (ruling 11), with no attribution lines.

- [ ] **Step 3: Read the six parity reports**

Run: `gh run download <run-id> --dir /tmp/parity-phase3`, where the run ID comes from `gh run list --workflow parity.yml --branch feat/editor-parity-phase3 --limit 1`. For each `parity-report.json`, read `mismatched` and `byProperty`, and the `mismatches` attachment for any failing page.

- [ ] **Step 4: Drive every report to 0**

For each remaining mismatch, find the owning task below. Add a failing consistency test there that pins the corrected markup or CSS, fix it, rerun Step 1, push, and repeat Step 3.

| Report shows                                                                       | Usual cause                                                                                                                  | Fix in                                                       |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `font-size` / `line-height` off by one fluid step (30px vs 28.5px)                 | The canvas is narrower than `layout.wideSize`. Check that the job ran with `PARITY_VIEWPORT`, and the theme's fluid maximum. | Task 1, Task 4                                               |
| `root` / `p` / `button` `font-family`, `color`, `p` `max-width`                    | Something still overrides `theme.json` on one side                                                                           | Task 3, Task 4                                               |
| `h2` `font-weight`, `a` `color`, heading colour in a dark section                  | Example SCSS                                                                                                                 | Task 4                                                       |
| `blockquote` / `input`                                                             | Quote moved to `theme.json`; form controls in `_base`                                                                        | Task 4, Task 3                                               |
| `header`, `footer`, `header-group`, `footer-group`, `button` padding or background | Chrome or button CSS present on one side only                                                                                | Task 5                                                       |
| `group` padding                                                                    | A block CSS or SCSS rule on `.wp-block-group`                                                                                | Task 5, Task 6                                               |
| `validity`, or a `p` in the admin font with colour `rgb(30, 30, 30)`               | The editor shows an invalid-block or placeholder notice                                                                      | Task 8 (fix the markup)                                      |
| `missing`                                                                          | The element exists on one side only (for example a dynamic block's empty state)                                              | The pattern's task, or the block's `render.php` / `edit.tsx` |

**Never reach 0 by weakening the check.** Do not edit `PARITY_ELEMENTS` or the property lists, skip or filter pages, or re-record anything. An ignore needs Jon's written ruling that the difference is not visible, recorded in `.ai/PROJECT_RULES.md` with the run URL.

- [ ] **Step 5: Confirm the front end held**

- `gh workflow run visual.yml --ref feat/editor-parity-phase3 -f mode=compare`, then `gh run watch`. Expected: PASS, because the basic example is unchanged. On failure, fix the change. Never re-record the baselines without Jon.
- `gh pr checks`: a11y, smoke, perf (Lighthouse 100) and CI are green.

- [ ] **Step 6: Run Task 11, push, and confirm the six parity jobs pass in strict mode.** Ask Jon whether to mark them as required checks; that is a repository settings change, which is his call.

- [ ] **Step 7: Record the result.** Update the spec's Product gate "Baseline → target" row with the final numbers per theme and WordPress version: `0 / <checked>`. Then commit and push.

```bash
git add docs/superpowers/specs/2026-12-12-editor-parity-design.md .ai/PROJECT_RULES.md
git commit -m "docs: record editor parity at 0 mismatches"
git push
```
