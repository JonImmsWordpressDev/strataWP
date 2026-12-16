# Editor Parity: Design Spec

Date: 2026-12-12
Status: Draft, awaiting maintainer review
Delivery: one spec, **four PRs** (phases 1 to 4 below), each with its own plan.

## Product gate

| Field | Answer | Score |
| --- | --- | --- |
| **User + evidence** | Jon (dogfood), and the admins and editors on client sites built with StrataWP. Evidence comes from a read-only audit of all three examples, all three CLI templates and the minimal template (2026-12-12). It found three things. (1) The editor canvas gets a 33-line stub stylesheet that overrides `theme.json` and Global Styles in all six bundled themes. (2) None of the 20 custom blocks registers or runs in the editor. (3) Header, footer, navigation, form and quote styling lives only in front-end SCSS. No user has reported these problems yet. | 1 |
| **Metric** | Parity mismatches: the number of checked computed-style properties that differ between the editor canvas and the front end, across the seeded patterns and templates of the three example themes. Phase 2 builds the harness that measures it. | 2 |
| **Baseline → target** | Baseline from the phase 2 run (2026-12-13, PR #100), as mismatches / checks: basic 518 / 1461 on WordPress latest (518 / 1452 on 6.7); advanced 516 / 1461 (521 / 1452 on 6.7); store 561 / 1581 (566 / 1572 on 6.7), measured in PR #101 after a theme-activation fix. The riskiest-assumption check passed for all three themes: every page flags the root font and colour, and 40-46 pages flag the content width. Target: 0 mismatches on the checked property list for all three examples, enforced in CI. | 2 |
| **Riskiest assumption** | That comparing computed styles for a fixed property list catches the differences editors actually notice. If it doesn't, the metric reads green while the canvas still looks wrong. Cheap test (first task in phase 2): run the harness on today's `main`. It must flag the known stub differences (body font, body colour, content width) on all three examples. If it misses any of them, fix the property list before going further. | 2 |
| **Hours** | Proposed, needs Jon's confirmation. Build: phase 1 about 8h, phase 2 about 8h, phase 3 about 20h, phase 4 about 8h, so about 44h in total. Maintenance: about 2h per quarter, to keep the parity job and the example/template drift check green across WordPress releases. | 1 |
| **AI builds only** | Not applicable: no model calls at runtime. | n/a |

No field scores 0. The two scored 1 need Jon's input: whether any client has hit this, and confirmation of the hours.

## Intent

Admins and editors who build pages, posts and templates in the block editor and the Site Editor should see what the site will render, and editing should feel seamless. Today the editor shows a different font, colour and column width; it shows none of the header, footer or navigation styling; and it cannot run any of the theme's custom blocks.

This comes before the planned "bake" work (exporting Site Editor changes from the database into theme files). Bake protects editor work once clients are editing; parity makes that editing trustworthy in the first place.

## Goals

- The editor canvas and the front end render the same typography, colours, widths, spacing, header and footer, navigation, forms and quotes for every shipped pattern and template.
- Every custom block registers, works in the editor, and previews what it renders on the site.
- `theme.json` is the source of truth for styling. An admin who changes something in Global Styles sees it in both places.
- Editors can choose the theme's block styles and a dark section style from the Styles panel, and find patterns in sensible categories.
- CI fails when the editor and the front end drift apart.

## Non-goals

- Changing the visual design of any theme. The front end stays as it is, except where noted under phase 3.
- Bake, sync of template parts and Global Styles, and headless front-end styling. These are separate projects.
- Fixing the CSS framework pipeline (Tailwind, UnoCSS, Panda), which is broken in its own right (see "Later").
- Loading the editor through the Vite dev server with HMR (see "Later").

## Anti-goals

These would make the work a failure even if parity were reached:

- **Front-end regressions:** Lighthouse dropping below 100, new render-blocking CSS or remote font requests, a11y violations, or `pnpm review` warnings.
- **Fighting Global Styles:** editor CSS that overrides what an admin sets in Global Styles, which is the current bug.
- **Parity by flattening:** loading the whole front-end bundle into the editor so it matches by brute force, which drags in classic-theme CSS and raises specificity above `theme.json`.
- **More drift:** examples and templates moving further apart.

## Constraints

- `pnpm review`: 0 errors and 0 warnings on every example and template, never reached through `review.rules` or `review.ignore`.
- `pnpm lint:css`: specificity at most 0,3,1 and nesting depth at most 3.
- `pnpm ai:check` passes. The a11y, smoke and perf workflows stay green.
- WordPress floor 6.7 (`Requires at least` in every `style.css`); PHP 8.1.
- `packages/core` is vendored. Changes reach the templates through `sync-template-vendor.mjs` on prepack, and derived themes copy `packages/core/src` by hand. Core changes must keep working with existing manifests and with themes that haven't been updated.
- Every example has a twin under `packages/cli/templates/`, and the minimal template is generated in `packages/cli/src/create.ts`. Every change lands in all of them.
- Patterns follow the global rules: native blocks, `wp:html` only when it earns its place, no bare HTML comments between blocks, and watch for `theme.json` `<p>` margins.
- No mention of external projects or competitors in code, comments, docs, commits or branch names.

## Approaches considered

- **A. `theme.json` first.** Everything `theme.json` can express moves into it. Remaining CSS becomes per-block CSS registered through `block.json` `style` or `wp_enqueue_block_style`, which WordPress loads in both the editor and the front end. The editor stub goes. This is the most work, but it's native and admins can restyle anything.
- **B. Load the front-end stylesheet in the editor.** Fast, but `add_editor_style` rewrites `body` to `.editor-styles-wrapper` at higher specificity, so SCSS would beat Global Styles. It also hauls in dead classic-theme CSS.
- **C. A, plus a bridge (chosen by Jon).** Do A, and from the start load a small shared base (reset and form styles, scoped with `:where()`) in both places. That gets the editor and site matching before A is complete.

## Phase 1 (PR 1): Make custom blocks work

Today, none of the 20 custom blocks works, in any theme. There are three causes:

1. **They never register.** `Blocks::initialize()` hooks `register_blocks` on `init` at priority 10, which then `require_once`s `inc/blocks-generated.php`. That file calls `add_action( 'init', ... )` at priority 10 while priority 10 is already running, and WordPress does not run callbacks added to the priority currently being iterated. Files: `packages/core/src/Components/Blocks.php:26-40`, `examples/*/inc/blocks-generated.php`.
2. **The editor gets raw TypeScript.** Each `block.json` points `editorScript` at `file:./edit.tsx` or `file:./index.tsx`. That file is never compiled, so the browser can't run it. WordPress also derives the `.asset.php` path assuming `.js`, so dependencies are never declared either.
3. **Release builds can't load them.** Blocks register from `src/blocks/<name>`, but release zips and deploys exclude `src/`.

Changes:

- **Registration:** the generated file declares a function, and `Blocks` calls it directly inside its own `init` callback. The generated file must no longer add its own hook. The core component must still work with old generated files that do add a hook. Its exact compatibility shape is left to the builder.
- **Build:** the vite-plugin blocks plugin adds each block's editor entry as a build input. For each block it emits `dist/blocks/<name>/` containing `block.json` (with paths rewritten to the compiled files), `index.js`, `index.asset.php` (the `wp-*` dependencies and a content hash), `render.php` and compiled `style.css`. `@wordpress/*` imports are treated as externals mapped to `wp.*` globals. The builder chooses how: a small in-house mapping, or an existing extraction plugin that passes the third-party intake checklist.
- **Register from `dist/blocks`.** `blocks-generated.php` registers from `dist/blocks/<name>`. A theme's blocks resolve against the theme that ships them: the parent's from `get_template_directory()`, as today. When a child theme is active and ships its own `inc/blocks-generated.php`, `Blocks` loads that file too, resolved against `get_stylesheet_directory()`. Generated output stays deterministic.
- **Editor JS:** core gets a path for the theme's own `src/js/editor.ts`, enqueued on `enqueue_block_editor_assets` from the manifest. Today `editor.ts` invites developers to register block styles and variations there, but it never loads.
- **Dynamic block previews:** `portfolio-grid`, `team-members`, `featured-products` and `product-categories` replace their static placeholder with `ServerSideRender`, plus a helpful empty state.
- **Rich text:** `render.php` for `hero` and `feature-card` prints RichText attributes with `wp_kses_post()` instead of escaping them as plain text, so the formatting editors apply appears on the site.
- **Generator:** `stratawp block:new` scaffolds the working shape, with `index.tsx` registering `edit` and `save: () => null`, and its tests are updated. Where the generator writes framework classes into `render.php`, it passes them through `get_block_wrapper_attributes()` instead of adding a second `class` attribute.
- **Minimal template:** loads `inc/blocks-generated.php`.
- **Tests:** a core unit test that registration actually happens on `init`. A build test that `dist/blocks/<name>/` holds the expected files and a valid `.asset.php`. The phase 2 harness then covers inserting each block in the editor.

## Phase 2 (PR 2): Parity harness and baseline

Building the measuring tool before changing any styles gives the metric its baseline.

- **`packages/testing`:**
  - An `editorCanvas(page)` helper returning the `iframe[name="editor-canvas"]` frame.
  - `openPostEditor` / `openSiteEditor` helpers that dismiss the welcome guide.
  - A `createParityConfig()` with Chromium only and a `storageState` login done once in `globalSetup`.
- **Fixtures:** a seed step on wp-env inserts every `patterns/*.php` into its own page. It uses the `ob_start` / `include` / `kses_remove_filters` / `wp_slash` / `wp_insert_post` recipe, so the HTML is evaluated as WordPress would. The step is idempotent.
- **The check:** for each seeded page and for the `index`, `page` and `single` templates, load the front end and the editor canvas and compare `getComputedStyle` for a fixed property list on matched elements.
  - Elements: body/root, `h1` to `h3`, `p`, `a`, `.wp-element-button`, `blockquote`, form controls, the header and footer template parts, and the first `.wp-block-group` in post content.
  - Properties: font family, size, weight and line height; colour and background colour; max width and padding of the content column; border and padding of the header and footer.
  - The output is a per-theme mismatch report (JSON plus a job summary). Pixel diffs are not used here, because browser chrome and editor affordances differ.
- **Riskiest-assumption test first:** run it on `main` before anything else. It must flag the stub's body font, body colour and content width on all three examples.
- **CI:** a `parity.yml` workflow on pull requests that runs the three examples on wp-env with WooCommerce installed for the store theme. In phase 2 it only **reports** (`continue-on-error`), then becomes blocking at the end of phase 3.
  - The matrix covers WordPress 6.7 (the floor) and the latest release, pinned through the wp-env `core` setting. That pin is new: `.wp-env.json` pins nothing today.
- `e2e/block-editor.spec.ts`, which has never run in CI, either moves under the parity suite or is retired.

## Phase 3 (PR 3): Styling parity (approach C)

**3a. Remove what fights `theme.json`.** In all six bundled themes, delete from `src/css/editor.css`:

- the hard-coded body font, size, line height and colour;
- the `.wp-block` max-width rules;
- the unscoped block-specific rules.

Stop enqueuing editor CSS page-level across wp-admin (`Assets.php` `admin_enqueue_scripts`), and remove the dead `Setup.php` editor-style path.

**3b. The bridge.** A shared `_base.scss` holds the reset, form controls, `mark`/`code`/`pre` and the `b`/`strong` weight, with selectors wrapped in `:where()` so they never outrank `theme.json` or Global Styles. `main.scss` and the editor entry both import it, and the editor gets it through `add_editor_style`. Classic-markup partials (`.site`, `.main-navigation`, `.menu`) are not shared.

**3c. Move styling into `theme.json` and block CSS:**

- **Header and footer chrome:**
  - Background, padding and border go on the group block inside `parts/header.html` and `parts/footer.html`, as native block attributes or a section style.
  - The sticky header becomes block-level CSS that loads in both places.
  - The footer double padding goes away.
  - The four store WooCommerce templates use the same parts and classes as the rest of the site.
- **Navigation, quote, buttons and forms:** go into `theme.json` `styles.blocks` / `styles.elements`, extending the existing `core/navigation` and `core/template-part` entries. Hover effects that `theme.json` can't express go in block-level CSS.
- **Block CSS through `block.json` `style`:**
  - The store blocks' grid styles move out of `_woocommerce.scss`.
  - `portfolio-grid` and `team-members`, which have no CSS today, get their grids.
  - Literal colours become palette presets.
- **Block styles and a section style:**
  - `columns-reverse`, `shadow-light`, `shadow-solid` and `hidden-mobile` become registered block styles that editors can pick from the Styles panel.
  - A **dark section style** (a `theme.json` block style variation) replaces the 18 `*-dark.php` duplicate patterns in each theme. The duplicates stay registered under their slugs with `Inserter: no`, rebuilt on the light pattern plus the dark style. Existing `wp:pattern` references keep resolving, including `page-pricing.php` and any template saved in the database. They no longer appear in the inserter.
- **Fonts component:** writes the pairing the admin picked into `theme.json` through the `wp_theme_json_data_theme` filter, instead of printing CSS variables at `wp_head`, so the editor gets the same fonts.
  - Its modes and pairings stay as they are. Each mode's existing font source becomes the `fontFace` `src`: local files in self-hosted mode, Google URLs in `google-api` mode.
  - The component stays off by default, so default sites make no new requests.
  - A picked pairing overrides the theme's font families, which is the component's purpose today.
  - No woff2 files are added to core.
- **Advanced and store examples:** their SCSS overrides `theme.json` on the front end too (hard-coded palette variables, heading weights and sizes, link colours, an undefined `--font-body`). They are re-synced to their templates, which already defer to `theme.json`, and a drift check is added (see below). **This is the one intended front-end change** (the builder's call, flagged for Jon): those two examples will follow their `theme.json` as their templates already do.
- **Pattern markup fixes (store theme):**
  - Spacing slugs `10` to `60` are rewritten to the theme's `x-small` to `x-large`.
  - `product-hero` and `sale-banner` are fixed so the editor no longer reports them as invalid blocks.
  - `backgroundColor` moves out of `style`.
  - In all themes, the undefined `var:preset|color|background` becomes `base`, and the `site-content` class that never renders is fixed.
- **Dead classNames:** the seven classNames with no CSS anywhere are removed or implemented as block styles.
- **Minimal template:** `theme.json` version 3 with base typography; `editor-styles` support plus the editor stylesheet; body font moved out of `main.css`.
- **Drift check:** a test that the files this phase makes shared (`_base.scss`, `editor.css` and the theme.json-aliasing SCSS partials such as `_variables` and `_typography`) match between each example and its template once theme tokens are normalised. Patterns and theme-specific partials are out of scope, because examples intentionally differ in copy and look. (Superseded by #204: the bundled templates are now generated from the examples by `packages/cli/scripts/sync-templates.mjs`, so the basic template has the basic example's look and this per-file check is gone.) It follows the model of the existing companion-plugin byte-identity test. Intentional differences go on an explicit list.
- **New review rule:** a THEME-014 (warning) is added in the same PR that makes all themes pass it. It flags `var:preset|<type>|<slug>` references to slugs that `theme.json` doesn't define. A rule about editor styles being a stub is optional and the builder's call.

At the end of phase 3 the parity job becomes blocking, with 0 mismatches on all three examples.

## Phase 4 (PR 4): Editing experience

**Done (2026-12-13, PR #114).**

- Strict parity passed in all six cells before the final fix wave (run 49119211926).
- The basic theme's `home` visual baselines were re-recorded (run 49120672435) and the compare then passed (run 49121138430). The October baselines predated the sample images added in 9b9366d, and the phase rewrote the hero copy.
- Changes from the plan:
  - The logo went into `header-default` only, because `header-notification-bar` has no site title.
  - `loop_shop_columns` and `loop_shop_per_page` stay, because the block shop query still applies them.
  - `home.html` renders a hidden `home-content` pattern, so the Site Editor can resolve it.

- **Pattern categories:** register every category the patterns use (including `woocommerce` and the advanced/store page and pricing categories). The basic example moves from `frost-*` to `strata-basic-*`.
- **Starter patterns:** `page-home`, `page-about` and `page-pricing` declare `Block Types: core/post-content` and `Post Types: page`, so they appear in "Choose a pattern" for new pages.
- **Locking:** the header and footer template parts, post title and post content in templates are locked against accidental move or removal (`lock`). Section patterns that are mainly copy use `contentOnly`. Exactly which sections get it is the builder's call.
- **Logo:** header patterns include `wp:site-logo` alongside the site title, because the theme declares `custom-logo` support but nothing shows the logo.
- **Remote patterns:** turn off the remote Pattern Directory patterns and core block patterns, so the inserter shows only the theme's own patterns (50, or 51 in the store theme) rather than a mix designed for other themes.
- **Classic leftovers:**
  - Remove `header.php`, `footer.php`, `parts/*.php`, the Customizer and Navigation components, the classic `main.ts` menu JavaScript, the classic SCSS partials and the classic-only WooCommerce hooks.
  - This is a clean break for the examples and templates, with a changeset note. Derived client themes live in their own repositories and are unaffected until they choose to copy the change.
  - `index.php` stays as an empty file.
  - Theme detection changes from hybrid to block. The builder confirms the review rules and tests that depend on detection.
- **`$content_width`** comes from `theme.json` `contentSize` instead of the hard-coded 1200.

## Decided by Jon

- Parity comes before bake.
- Approach C: `theme.json` first, plus a shared base loaded in both places.
- Work order: blocks first, then styling, then editing experience, with the harness built alongside the styling work (here, as phase 2 just before it, so the baseline is measured first).

## Calls made in this doc (for Jon to check)

- Four PRs, with the harness as its own PR just before styling.
- The advanced and store examples' front end changes to follow their `theme.json`, as their templates already do.
- The 18 `*-dark.php` patterns per theme are removed in favour of a dark section style.
- Classic PHP templates and the Customizer are removed (phase 4), making the themes pure block themes. This is a clean break with a changeset note.
- The dark pattern slugs stay as hidden aliases, so existing references keep working.
- Parent-theme blocks register from the template directory, and a child theme's own blocks from the stylesheet directory.
- The Fonts component keeps its modes and pairings; it only changes how the chosen fonts reach the page (through `theme.json`).
- The drift check covers only the files phase 3 shares; the basic example keeps its look.
- The `home.html`/front-page change is moved to Later, because it would change what `/` renders.
- The parity check compares computed styles, not pixels.
- The CI matrix covers WordPress 6.7 and the latest release.

## Left to the builder

- How `@wordpress/*` externals and `.asset.php` files are produced in phase 1. Any new third-party plugin must pass the intake checklist.
- The compatibility shape for old `blocks-generated.php` files.
- The exact property list and element-matching rules in the parity check, as long as they pass the riskiest-assumption test.
- Which sections get `contentOnly`.
- Normalisation rules in the drift check.

## Later (separate projects)

- **What `/` shows:** making `home.html` a real posts listing and offering the marketing homepage as a static front page. It changes what `/` renders, so the Lighthouse, critical-CSS, smoke, a11y and visual baselines would all move, and it is not a parity issue. Left out of this project because of the no-front-end-regression anti-goal.

- **Editor on the Vite dev server:** inject `@vite/client` and the editor entry into the canvas iframe, and fix the dev-mode dequeue of the `stratawp-main-N` handles.
- **CSS framework pipeline:** the Tailwind ESM `require`, preset subpath exports, the `design-system:setup` regex that silently does nothing, content scanning of patterns/templates/parts, and the framework prompt being ignored for bundled templates.
- **Headless front end styling:** global styles and block-library CSS, plus the slug mismatches in `globals.css`.
- **Sync of template parts, Global Styles and navigation, and bake.** Decisions made so far: deploy offers to clear the database copies bake has captured, with a confirm step; client Global Styles are patched into `theme.json` directly.
