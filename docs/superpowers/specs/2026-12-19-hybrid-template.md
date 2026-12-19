# Hybrid template for create-stratawp

Date: 2026-12-19. Issue: #292. Status: spec for review, no implementation until approved.

## Product gate

| Field | Answer | Score |
| --- | --- | --- |
| User + evidence | Agencies and freelancers building client sites that are not pure block themes. The third impartial audit (2026-12-17) gave "StrataWP only builds pure block themes" as the main reason an agency would not choose it: many client sites need classic PHP templates (custom loops, plugin template overrides, page builders on some pages) while still wanting `theme.json`, custom blocks and editable header and footer parts. | 2 |
| Metric | Scaffoldable theme types that pass `pnpm review` at 0 errors and 0 warnings, axe (WCAG 2.1 A/AA) and editor parity in CI. | 2 |
| Baseline → target | 1 type (block: basic, advanced, store, minimal) → 2 types (block and hybrid) in the first release after the template lands. Adoption itself (how many new themes pick `hybrid`) is unknown: there is no telemetry, so measure first by asking in the release notes and counting issues and replies over one quarter. | 1 |
| Riskiest assumption | That agencies want a hybrid *from StrataWP*, rather than keeping their own classic starter and adding blocks to it. If they do not, this is a fourth template to maintain with no users. Cheap test: before building, ask three agency contacts (or Jon's last five client builds: how many used PHP templates?) whether a scaffolded hybrid with the Vite pipeline would replace what they start from today. | 2 |
| Hours | Build: about 30 (example theme, scaffolder choice, review detection, bake guard, CI matrix rows, migration guide). Maintenance: about 3 a quarter (one more theme in every CI matrix, template sync, WordPress changes to classic theme support). | 2 |
| AI build | Not an AI feature. | n/a |

## What "hybrid" means here

A **classic theme** (WordPress resolves PHP templates through the template hierarchy) that also has:

- a `theme.json` (version 3) for settings, presets and styles;
- custom blocks built by the Vite plugin from `src/blocks/`, as in the block templates;
- block template parts in `parts/*.html` for the header and footer, rendered from PHP with `block_template_part()` and editable by editors (WordPress 6.1+, `add_theme_support( 'block-template-parts' )`);
- block patterns in `patterns/*.php`.

The one hard constraint: **the theme must not ship `templates/index.html`.** WordPress treats any theme with `templates/index.html` as a block theme (`wp_is_block_theme()`), and then ignores every PHP template. The hybrid template ships no `templates/` folder at all (see decision 2).

## 1. What the template contains

A new example, `examples/hybrid-theme`, synced into `packages/cli/templates/hybrid-theme` by `sync-templates.mjs` like the other three (decision 3). Compared with `basic-theme`:

| Area | basic-theme | hybrid-theme |
| --- | --- | --- |
| Templates | `templates/*.html` | `index.php`, `header.php`, `footer.php`, `single.php`, `page.php`, `archive.php`, `search.php`, `404.php`, `comments.php`, plus `template-parts/content*.php` for the loop |
| Header and footer | `parts/header.html`, `parts/footer.html` | the same block parts, rendered by `header.php` and `footer.php` through `block_template_part( 'header' )` and `block_template_part( 'footer' )` inside the usual `<!doctype html>`, `wp_head()`, `wp_body_open()` and `wp_footer()` shell |
| `theme.json` | full presets and styles, `templateParts` | the same presets and styles, `templateParts` for header and footer, no `customTemplates` |
| Blocks, patterns, tokens, fonts, images | as today | the same, unchanged |
| `functions.php` | `Theme` with the default components | the same components, plus `block-template-parts` support (decision 2) |
| Navigation | `core/navigation` in the header part | the same; a classic `register_nav_menus()` location is not added (decision 6) |
| Content area | the post content block in each template | `the_content()` inside a `.wp-site-blocks`-style wrapper with the layout classes, so block content gets the same constrained and wide widths as on a block theme (decision 5) |

`create-stratawp` lists it as a fifth choice, "Hybrid Theme: classic PHP templates with theme.json, blocks and block header and footer parts". It is not offered for the headless site type, which uses the theme only as a CMS.

## 2. Which core components apply

All of the default components work in a classic theme today; none checks `wp_is_block_theme()`.

| Component | In the hybrid | Notes |
| --- | --- | --- |
| Setup | yes | Its `add_theme_support` calls (title tag, thumbnails, HTML5, `wp-block-styles`, `align-wide`, `editor-styles`) are the classic-theme set already. Content width from `theme.json` applies unchanged. |
| Assets | yes | Enqueues from the manifest on `wp_enqueue_scripts`; HMR through `dist/hot` works the same. |
| Blocks | yes | Registers the built blocks; they work in post content and in the parts. |
| BlockStyles | yes | `wp_enqueue_block_style` works in classic themes. Classic themes do not load core block CSS separately by default, so the template should return `true` from `should_load_separate_core_block_assets` to keep per-block loading (decision 5). |
| Performance, Accessibility, CriticalCss, Fonts, Icons, ImageSizes, Updates | yes | Hook into `wp_head`, `render_block` and the update transient; nothing block-theme specific. The Accessibility component's `aria-current` filters matter more here, since classic menus are possible. |
| Headless | no | Not part of the hybrid template. |

No new core component is needed for the first version. A small helper in core, `strata_site_blocks_open()` / `_close()` or similar, could print the layout wrapper (decision 5); it is optional.

## 3. How templates and parts work

- **Template resolution.** WordPress picks the PHP template from the hierarchy. Because the theme has a `theme.json`, WordPress also enables `block-templates` support, which lets editors create block templates (for example a custom single-post template) in the editor. A block template wins over a PHP one at equal or higher specificity (`locate_block_template()`), so an editor's template would silently replace `single.php`. The template turns this off with `remove_theme_support( 'block-templates' )` so PHP stays the single source of truth for templates (decision 2).
- **Parts.** `parts/header.html` and `parts/footer.html` are block template parts. With `block-template-parts` support, editors edit them under Appearance > Template Parts, and those edits are saved as `wp_template_part` posts, exactly as in a block theme. `stratawp part:new` keeps working: it writes `parts/<slug>.html` and registers it in `theme.json`; the generated message should tell hybrid users to call `block_template_part( '<slug>' )` from PHP.
- **`stratawp template:new`.** It writes `templates/<slug>.html`, which in a hybrid theme either does nothing (with `block-templates` off) or, for `index`, turns the theme into a block theme. In a hybrid theme it should refuse with a message, and a later `--php` option could write a PHP template (decision 4).
- **Patterns.** Unchanged: `patterns/*.php` registered by WordPress, theme-only patterns by default.

## 4. Theme review

The review already knows `hybrid` (`--type=hybrid`, `stratawp.themeType` in `package.json`, rules with `appliesTo`). Two gaps:

- **Detection.** `detectThemeTypeFromFiles` says hybrid only when the theme has both `templates/*.html` and classic PHP templates. The hybrid template has no `templates/`, so it would be detected as **classic**, and THEME-007 (pattern headers), THEME-014 (presets) and THEME-015 (block markup) would not run on its parts and patterns. Fix: count `parts/*.html` (or `theme.json`) together with classic PHP templates as hybrid, and also set `"stratawp": { "themeType": "hybrid" }` in the template's `package.json` so the type is explicit (decision 7).
- **New rule (warning).** In a theme reviewed as hybrid, warn when `templates/index.html` exists, since it turns the theme into a block theme and its PHP templates stop being used. THEME-006's hybrid branch already avoids demanding `templates/index.html`; the new rule says the opposite for this template.

Existing rules that apply as they are: THEME-004 (`index.php`), THEME-013 (`wp_head()` and `wp_footer()`), the PHP scans (THEME-008 to THEME-012). The hybrid example must review at 0 errors and 0 warnings like the others.

## 5. Parity and the other CI checks

- **Editor parity.** The harness seeds one page per pattern and compares the front end with the block editor. It works on any theme that registers patterns, so `hybrid-theme` joins the `parity.yml` matrix. The front-end page is rendered by `page.php`, so this also checks that the PHP content wrapper gives block content the same layout as the editor, which is the main risk of the template (decision 5).
- **Accessibility, smoke and visual.** `hybrid-theme` joins the `a11y.yml` matrix and the smoke tests, with its own specs copied from `basic-theme` (same pages, same landmarks), and a `scaffold-hybrid` row once the CLI ships it. The scaffold smoke script (`scripts/scaffold-smoke.sh`) gets a hybrid scaffold.
- **Template sync.** `sync-templates.mjs` and the templates-consistency tests add `hybrid-theme`.

Every matrix grows by one theme; parity runs two WordPress versions, so that is two more parity jobs per run.

## 6. What bake does

`bake` reads `wp_template`, `wp_template_part`, `wp_block` posts and Global Styles.

- **Parts and synced patterns:** bake them as today. Edited parts land in `parts/<slug>.html`, which the PHP templates already render.
- **Templates:** refuse. With `block-templates` off there should be none, but a theme switched from block to hybrid, or one that turned support back on, may have some. Writing `templates/<slug>.html` into a hybrid theme is at best ignored and, for `index`, breaks it. `bake:plan` lists any such posts in `notBaked` with the reason "hybrid theme: templates are PHP files", and `bake` never writes `templates/` when the theme is reviewed as hybrid.
- **Global Styles:** bake as today when the site has a user Global Styles record. Whether the Styles screen is offered to classic themes depends on the WordPress version, so the record may just be empty; that already plans as "in step".
- **Fonts:** unchanged, follow the styles.

The type check reuses the theme review's `detectTheme()`, so bake and review agree on what a hybrid is.

## 7. Migration path from a classic theme

A guide, `docs/hybrid-themes.md`, not a command in the first version (decision 8):

1. Scaffold a hybrid theme next to the classic one, or copy its `package.json`, `vite.config.ts`, `theme.json`, `functions.php` boot code and `vendor/stratawp/core` into the classic theme.
2. Move the classic theme's CSS custom properties and editor colour and font settings (`add_theme_support( 'editor-color-palette' )` and similar) into `theme.json` presets, or into `tokens/` and run `stratawp tokens`. Remove the `add_theme_support` calls that `theme.json` replaces.
3. Replace the header and footer markup with `block_template_part()` calls one at a time, building each part from patterns; keep the PHP header until the part passes parity.
4. Move shortcodes and widgets that render content into blocks (`stratawp block:new`); keep CPTs and taxonomies in a plugin (THEME-010).
5. Run `pnpm review` with `--type=hybrid`, axe and parity; fix to 0 and 0.
6. Optional, later: replace PHP templates with block templates one by one; when `templates/index.html` exists the theme is a block theme and the remaining PHP templates are dead code.

## Decisions for Jon

1. **Shape.** Classic PHP templates plus block parts plus `theme.json` (this spec), or PHP templates that render `templates/*.html` with `do_blocks()`? *Recommend the first:* it is what WordPress supports directly, and the second is a block theme with extra steps.
2. **Block templates in a hybrid.** Turn off `block-templates` support so editors cannot create block templates that override PHP ones, or leave WordPress's default on? *Recommend off*, behind a filter (`stratawp_hybrid_block_templates`, default `false`): one source of truth for templates, and bake never has to write `templates/`.
3. **Source of the template.** A new `examples/hybrid-theme` synced like the others, or generated at scaffold time from `basic-theme` by swapping templates? *Recommend the example:* it gets the same CI (review, axe, parity) and the sync and consistency tests already exist; generation would be a second, untested code path.
4. **`template:new` in a hybrid theme.** Refuse with a message (first version), or add `--php` to write a PHP template now? *Recommend refuse now, `--php` later* once someone asks.
5. **Layout wrapper.** Print the content wrapper in each PHP template by hand, or add a small core helper so every hybrid theme gets the same layout classes? *Recommend the helper in core*, so a layout fix ships to every hybrid theme through `composer update stratawp/core`; also return `true` from `should_load_separate_core_block_assets` in the template.
6. **Classic menus.** Offer `register_nav_menus()` as well as `core/navigation`? *Recommend no:* the header part uses `core/navigation`, and two menu systems confuse editors. The migration guide says how to keep a classic menu during migration.
7. **Review detection.** Detect hybrid from `parts/*.html` or `theme.json` plus classic PHP templates, set `stratawp.themeType` in the template, or both? *Recommend both:* the explicit setting covers the template, detection covers migrated themes.
8. **Migration.** A guide only, or also a `stratawp migrate:hybrid` command? *Recommend the guide only* for the first version, until the riskiest assumption above has an answer.
9. **Ordering.** Run the cheap test (agency contacts or client-build count) before building, or build first? *Recommend the cheap test first*: it takes a day and could save the 30 hours.

## Out of scope

- Converting the existing basic, advanced or store examples.
- A hybrid headless option.
- Classic widget areas and Customizer settings.
