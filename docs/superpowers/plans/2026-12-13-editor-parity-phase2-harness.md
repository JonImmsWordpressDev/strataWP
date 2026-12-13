# Editor Parity Phase 2 (Parity Harness and Baseline) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure how far the block editor canvas is from the front end, per example theme, and report it on every pull request, before any styling changes.

**Architecture:**
- **Pure core in `@stratawp/testing`.** The element and property list, value normalisation, comparison and report building live in a new `./parity` subpath and are unit-tested without a browser.
- **Playwright layer.** It adds editor helpers (canvas frame, post and Site Editor URLs, modal dismissal) and a `createParityConfig()` preset. The preset logs in once in `globalSetup` and saves `storageState`; a `globalTeardown` merges per-test results into `parity-report.json` and a markdown summary.
- **One spec at the repo root.** `e2e/parity/parity.spec.ts` is theme-agnostic. It reads the page list written by a PHP seed script, which runs through `wp-env run cli wp eval-file` and inserts each `patterns/*.php` of the active theme into its own page.
- **CI.** A new `parity.yml` workflow runs a matrix of three themes against WordPress 6.7 and the latest release, report-only.

**Tech Stack:** TypeScript, Playwright (`@playwright/test` ^1.61), Vitest, tsup, PHP (WP-CLI `eval-file`), wp-env 10, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-12-editor-parity-design.md` (phase 2, and the Product gate rows Metric, Baseline and Riskiest assumption).

## Global Constraints

- WordPress floor 6.7 and PHP 8.1.
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs.
- `pnpm ai:check` passes (lint, format:check, typecheck, test, review). `.superpowers/` is git-ignored scratch and is excluded from the format check.
- `pnpm review` stays at 0 errors and 0 warnings on all six themes, with no `review.rules` or `review.ignore`.
- No new third-party dependency. `@playwright/test` is already in the workspace; adding it and `@stratawp/testing` (`workspace:*`) to the root `devDependencies` is allowed.
- `@stratawp/screenshots`-style rule: the `./parity` pure modules must not import Playwright at load time. Only the config, setup and teardown files may import `@playwright/test`.
- **In phase 2 the harness only reports.** Tests pass even when mismatches exist. Failing on mismatches only happens under `STRATAWP_PARITY_STRICT=1`, which phase 3 turns on in CI.
- **No visual change to any theme in this phase**, except the Task 7 follow-ups, which change no styling.
- Docker is not available on the maintainer's machine, so anything that needs wp-env is verified in CI (Task 8).
- No mention of external projects or competitors in code, comments, docs, commits or branch names.

## Review Focus

1. **A modal covers the canvas:** the welcome guide, the "Choose a pattern" modal or the template-mode notice opens over the editor, and the collector reads the modal instead of the content. Pinned in Task 3 (modal dismissal) and Task 5 (the seed turns the guides off in user preferences).
2. **The canvas is not iframed:** a block below API version 3, such as some WooCommerce blocks on the store theme, makes WordPress render the canvas in the main document. `editorCanvas` must fall back to the page. Pinned in Task 3.
3. **An element exists on only one side:** a pattern with no `h1` or no button is not a mismatch when the element is missing on both sides, but it is a `missing` mismatch when only one side has it. Pinned in Task 1.
4. **Fonts not loaded yet:** computed `font-family` is stable, but metrics-dependent values are not, so both sides wait for `document.fonts.ready` before collecting. Pinned in Task 2.
5. **Seeding twice:** a re-run updates the same pages, creates no duplicates, and includes patterns in subfolders such as `patterns/woocommerce/`. Pinned in Task 6, where the workflow runs the seed twice and asserts the count is unchanged.

---

### Task 1: Parity core: elements, normalisation, comparison, report (pure)

**Files:**
- Create: `packages/testing/src/parity/types.ts`, `packages/testing/src/parity/elements.ts`, `packages/testing/src/parity/normalize.ts`, `packages/testing/src/parity/compare.ts`, `packages/testing/src/parity/report.ts`, `packages/testing/src/parity/index.ts`
- Test: `packages/testing/src/parity/__tests__/compare.test.ts`, `packages/testing/src/parity/__tests__/report.test.ts` (both `// @vitest-environment node`)

**Interfaces:**
- Produces:
  - `type ParityProperty = 'font-family' | 'font-size' | 'font-weight' | 'line-height' | 'color' | 'background-color' | 'max-width' | 'padding-top' | 'padding-right' | 'padding-bottom' | 'padding-left' | 'border-top-width' | 'border-bottom-width'`
  - `interface ParityElement { key: string; front: string; editor: string; properties: ParityProperty[] }`
    - `front` and `editor` are CSS selectors relative to the scope.
    - The empty string `''` means the scope element itself.
  - `const PARITY_ELEMENTS: readonly ParityElement[]`, with these keys:
    - `root`: the scope itself; font family, size and weight, line height, colour, background colour.
    - `h1`, `h2`, `h3`: font family, size and weight, line height, colour.
    - `p`: the first paragraph. Font family, size and weight, line height, colour, and **max-width**, which is the content column width.
    - `a`: `a:not(.wp-element-button)`; colour.
    - `button`: `.wp-element-button`; font family, size and weight, colour, background colour, padding (all four sides).
    - `blockquote`: font family and size, colour, padding-left.
    - `input`: `input[type=text], input[type=email], textarea`; font family and size, colour, background colour, padding-top, border-top-width.
    - `group`: `.wp-block-group`; padding (all four sides).
    - `header`: `header.wp-block-template-part`; background colour, padding-top, padding-bottom, border-top-width, border-bottom-width.
    - `footer`: `footer.wp-block-template-part`; the same properties as `header`.
    - Inside the post-content scope these two are absent on both sides, so they only produce results in the template comparisons (Task 5).
  - `type StyleSnapshot = Record<string, Partial<Record<ParityProperty, string>> | null>`, keyed by element key; `null` means the element was not found.
  - `interface Mismatch { page: string; element: string; property: ParityProperty | 'missing'; front: string | null; editor: string | null }`
  - `function normalizeValue(property: ParityProperty, value: string): string`
  - `function compareSnapshots(page: string, front: StyleSnapshot, editor: StyleSnapshot): Mismatch[]`
  - `interface ParityPageResult { page: string; checked: number; mismatches: Mismatch[] }`
  - `interface ParityReport { theme: string; wordpress: string; pages: number; checked: number; mismatched: number; byProperty: Record<string, number>; results: ParityPageResult[] }`
  - `function buildReport(theme: string, wordpress: string, results: ParityPageResult[]): ParityReport`
  - `function renderSummary(report: ParityReport, limit?: number): string`, a markdown table with a default limit of 25 rows plus a totals line.

- [ ] **Step 1: Write the failing tests**

`compare.test.ts`:
- `it('normalises font-family quotes, case and spacing')`: `normalizeValue('font-family', '"Outfit", sans-serif')` equals `normalizeValue('font-family', "outfit,sans-serif")`.
- `it('normalises colours to rgb()')`: `rgba(17, 24, 39, 1)` and `rgb(17,24,39)` both normalise to `rgb(17, 24, 39)`.
- `it('rounds px lengths to 0.5px')`: `'639.7px'` becomes `'639.5px'`, and `'none'` stays `'none'`.
- `it('reports a differing property once per element')`: `front.root = { 'font-family': 'Outfit' }` and `editor.root = { 'font-family': 'system-ui' }` give exactly `[{ page: 'p1', element: 'root', property: 'font-family', front: 'outfit', editor: 'system-ui' }]`.
- `it('treats an element missing on both sides as no mismatch')`: `front.h1 = null` and `editor.h1 = null` give `[]`.
- `it('reports an element present on one side only as missing')`: `front.button = {...}` and `editor.button = null` give one mismatch with `property: 'missing'`, `front: 'present'` and `editor: null`.
- `it('ignores a property absent from either snapshot')`: no mismatch is reported for a property that only one side collected.

`report.test.ts`:
- `it('totals checked and mismatched counts and groups by property')`.
- `it('renders a markdown summary with totals and at most limit rows')`: with 30 mismatches and the default limit, the output contains `| Page | Element | Property | Front | Editor |`, 25 data rows and a line matching `/30 mismatches across 2 pages/`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `pnpm --filter @stratawp/testing exec vitest run src/parity`
Expected: FAIL.

- [ ] **Step 3: Implement the five modules, with `index.ts` re-exporting them**

`checked` counts each element-property pair where both sides have a value, plus one per element present on at least one side for the `missing` check.

- [ ] **Step 4: Run the tests and confirm they pass** (same command; expected PASS)

- [ ] **Step 5: Commit**

```bash
git add packages/testing/src/parity/types.ts packages/testing/src/parity/elements.ts packages/testing/src/parity/normalize.ts packages/testing/src/parity/compare.ts packages/testing/src/parity/report.ts packages/testing/src/parity/index.ts packages/testing/src/parity/__tests__/compare.test.ts packages/testing/src/parity/__tests__/report.test.ts
git commit -m "feat(testing): add the editor parity comparison core"
```

### Task 2: In-page style collector and seed-output parser

**Files:**
- Create: `packages/testing/src/parity/collect.ts`, `packages/testing/src/parity/seed-output.ts`
- Modify: `packages/testing/src/parity/index.ts` (re-export both)
- Test: `packages/testing/src/parity/__tests__/collect.test.ts` (jsdom, the package default), `packages/testing/src/parity/__tests__/seed-output.test.ts` (node)

**Interfaces:**
- Consumes: `PARITY_ELEMENTS`, `ParityElement`, `StyleSnapshot` (Task 1).
- Produces:
  - `function collectStyles(input: { scope: string[]; side: 'front' | 'editor'; elements: ParityElement[] }): StyleSnapshot`
    - Self-contained, with no closures over module scope, so Playwright can serialise it for `evaluate`.
    - It uses the first `scope` selector that matches, for example `['.wp-block-post-content', '.is-root-container', 'body']`.
    - For each element it takes the first match inside the scope (or the scope itself when the selector is `''`) and reads `getComputedStyle` for that element's properties. When nothing matches, it returns `null` for that key.
  - `async function waitForFonts(): Promise<void>`, also self-contained: `Promise.race([document.fonts.ready, timeout(5000)])`.
  - `const FRONT_SCOPE: string[] = ['.wp-block-post-content', 'main', 'body']`
  - `const EDITOR_SCOPE: string[] = ['.wp-block-post-content', '.is-root-container', '.editor-styles-wrapper']`
  - `const FRONT_TEMPLATE_SCOPE: string[] = ['body']`
  - `const EDITOR_TEMPLATE_SCOPE: string[] = ['.editor-styles-wrapper', 'body']`
  - `interface SeededPage { slug: string; id: number; url: string; pattern: string }`
  - `interface SeedOutput { stylesheet: string; frontTemplate: string; pages: SeededPage[] }`
  - `function parseSeedOutput(stdout: string): SeedOutput`, which returns the JSON object between the lines `PARITY_JSON_BEGIN` and `PARITY_JSON_END`. If the markers are missing, it throws `Error('Parity seed output had no PARITY_JSON_BEGIN/END block')`.

- [ ] **Step 1: Write the failing tests**

`collect.test.ts` (jsdom; builds the DOM with `document.body.innerHTML` plus a `<style>` element):
- `it('reads computed styles from the first matching scope')`: given `<div class="wp-block-post-content"><p style="color: rgb(1, 2, 3)">x</p></div>`, the result has `p.color` equal to `'rgb(1, 2, 3)'`.
- `it('returns null for an element missing from the scope')`: with no `h1`, `h1` is `null`.
- `it('uses the scope itself for the root element')`.
- `it('falls back to the next scope selector')`: with no `.wp-block-post-content`, it uses `main`.
- `it('is serialisable')`: `new Function('return (' + collectStyles.toString() + ')')()` runs and gives the same result, which proves there are no outer references.

`seed-output.test.ts`:
- `it('extracts the seed object (stylesheet, frontTemplate, pages) between markers amid other output')`.
- `it('throws a clear error without markers')`.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/testing exec vitest run src/parity`. Expected: FAIL.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests and confirm they pass**

- [ ] **Step 5: Commit**

```bash
git add packages/testing/src/parity/collect.ts packages/testing/src/parity/seed-output.ts packages/testing/src/parity/index.ts packages/testing/src/parity/__tests__/collect.test.ts packages/testing/src/parity/__tests__/seed-output.test.ts
git commit -m "feat(testing): collect computed styles in page and parse parity seed output"
```

### Task 3: Editor helpers

**Files:**
- Modify: `packages/testing/src/utils/playwright-helpers.ts`
- Test: `packages/testing/src/__tests__/editor-helpers.test.ts` (node, with fake `Page` objects)

**Interfaces:**
- Produces (exported through `@stratawp/testing/playwright`):
  - `function postEditorUrl(postId: number): string`, which returns `/wp-admin/post.php?post=${postId}&action=edit`.
  - `function siteEditorUrl(opts: { postType: 'wp_template' | 'wp_template_part'; postId: string }): string`, which returns `/wp-admin/site-editor.php?postType=${postType}&postId=${encodeURIComponent(postId)}&canvas=edit`.
  - `async function editorCanvas(page: Page): Promise<Frame | Page>`. It returns the content frame of `iframe[name="editor-canvas"]` when the iframe is attached within 10s, and otherwise the page itself (a canvas that isn't iframed).
  - `async function dismissEditorModals(page: Page): Promise<void>`. While `.components-modal__screen-overlay` is visible, it presses Escape, up to 3 times.
  - `async function openPostEditor(page: Page, postId: number): Promise<Frame | Page>`: go to the post editor URL, wait for `.editor-styles-wrapper` (in the canvas), dismiss modals, and return the canvas.
  - `async function openSiteEditor(page: Page, opts): Promise<Frame | Page>`: the same, for the Site Editor.

- [ ] **Step 1: Write the failing tests**

- `it('builds editor URLs')`: `siteEditorUrl({ postType: 'wp_template_part', postId: 'basic-theme//header' })` equals `/wp-admin/site-editor.php?postType=wp_template_part&postId=basic-theme%2F%2Fheader&canvas=edit`.
- `it('returns the iframe content frame when present')`: a fake page whose `waitForSelector` resolves to a handle with `contentFrame()` returning frame `F` gives `F`.
- `it('falls back to the page when the canvas is not iframed')`: a fake `waitForSelector` that rejects with a timeout gives the page.
- `it('presses Escape until no modal overlay is visible, at most 3 times')`.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/testing exec vitest run src/__tests__/editor-helpers.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Import types only from `@playwright/test`, as the existing helpers do.

- [ ] **Step 4: Run the tests and confirm they pass**

- [ ] **Step 5: Commit**

```bash
git add packages/testing/src/utils/playwright-helpers.ts packages/testing/src/__tests__/editor-helpers.test.ts
git commit -m "feat(testing): add iframe-aware editor helpers"
```

### Task 4: `createParityConfig`, login setup, report teardown, package wiring

**Files:**
- Modify: `packages/testing/src/config.ts`
- Create: `packages/testing/src/parity-global-setup.ts`, `packages/testing/src/parity-global-teardown.ts`, `packages/testing/src/parity/record.ts`
- Modify: `packages/testing/tsup.config.ts` (entries `parity`: `src/parity/index.ts`, `'parity-global-setup'` and `'parity-global-teardown'`, each flat in `dist`), `packages/testing/package.json` (`exports['./parity']`)
- Test: `packages/testing/src/__tests__/parity-config.test.ts`, `packages/testing/src/__tests__/parity-teardown.test.ts` (node)

**Interfaces:**
- Consumes: `checkSiteReachable` (existing), `buildReport` / `renderSummary` (Task 1).
- Produces:
  - `interface ParityConfigOptions { testDir: string; baseURL?: string; outputDir?: string }`, where `outputDir` defaults to `'parity-results'`.
  - `function createParityConfig(options: ParityConfigOptions): PlaywrightTestConfig` returns:
    - Chromium only, `workers: 1`, `retries: 0`, `timeout: 90_000`;
    - `globalSetup` and `globalTeardown` resolved like `GLOBAL_SETUP`;
    - `use: { baseURL, storageState: '<outputDir>/.auth/admin.json', trace: 'retain-on-failure' }`;
    - `reporter`: CI gives `[['github'], ['html', { open: 'never' }]]`, otherwise `[['list']]`;
    - `metadata: { parityOutputDir: outputDir }`.
  - **Setup:** `parity-global-setup.ts` default export. It calls `checkSiteReachable(baseURL, fetch, 'parity tests')`, logs in with `WP_ADMIN_USER` / `WP_ADMIN_PASSWORD` (defaulting to `admin` / `password`) in a new context, and saves `storageState` to the path above. It also exports `loginAndSaveState(browser: BrowserLike, baseURL: string, path: string, creds): Promise<void>` as a seam for tests.
  - **Per-test results:** `function recordParityResult(outputDir: string, result: ParityPageResult): Promise<void>`, in `src/parity/record.ts` (re-exported from `./parity`). It appends one JSON line to `<outputDir>/results.jsonl` using `node:fs/promises`.
  - **Teardown:** `parity-global-teardown.ts` default export. It reads `results.jsonl`; builds the report with `STRATAWP_PARITY_THEME` (default `'unknown'`) and `STRATAWP_PARITY_WP` (default `'unknown'`); writes `<outputDir>/parity-report.json`; and appends `renderSummary` to `process.env.GITHUB_STEP_SUMMARY` when set, otherwise prints it. It exports `writeParityReport(outputDir: string, env: NodeJS.ProcessEnv): Promise<ParityReport>` for tests.

- [ ] **Step 1: Write the failing tests**

`parity-config.test.ts`:
- `it('runs Chromium only on one worker with a saved login state')`: projects are `['chromium']`, `workers` is 1, and `use.storageState` ends with `parity-results/.auth/admin.json`.
- `it('wires parity global setup and teardown')`: `globalSetup` ends with `parity-global-setup.js` and `globalTeardown` with `parity-global-teardown.js`.
- `it('honours WP_BASE_URL')`.
- `it('loginAndSaveState fills the login form and saves state to the path')`: a fake browser records `goto('/wp-login.php')`, fills of `#user_login` and `#user_pass`, a click on `#wp-submit`, and `storageState({ path })`.

`parity-teardown.test.ts` (temp dir):
- `it('merges results.jsonl into parity-report.json')`: two lines give `pages: 2`, and `mismatched` equals the sum.
- `it('appends the summary to GITHUB_STEP_SUMMARY when set')`.
- `it('writes an empty report when no results exist')`: `pages: 0` and `mismatched: 0`, with no throw.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/testing exec vitest run src/__tests__/parity-config.test.ts src/__tests__/parity-teardown.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement, add the `exports` entry, build**

Run: `pnpm --filter @stratawp/testing build`
Then check that `ls packages/testing/dist` includes `parity.js`, `parity-global-setup.js` and `parity-global-teardown.js`.

- [ ] **Step 4: Run the package tests and typecheck, and confirm they pass**

Run: `pnpm --filter @stratawp/testing test && pnpm --filter @stratawp/testing typecheck`
Expected: PASS.

- [ ] **Step 5: Commit** (the files above, staged by path)

```bash
git commit -m "feat(testing): add createParityConfig with saved login and a merged parity report"
```

### Task 5: Seed script, root config and the parity spec

**Files:**
- Create: `e2e/parity/seed.php`, `e2e/parity/parity.spec.ts`, `e2e/parity/tsconfig.json` (only if the root TypeScript config does not cover `e2e/`), `playwright.parity.config.ts` (repo root)
- Modify: `.wp-env.json` (add `"mappings": { "wp-content/stratawp-parity": "./e2e/parity" }`), root `package.json`, `.gitignore` (`parity-results/`, `.wp-env.override.json`, `e2e/parity/.seeded.txt`)

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces:
  - **`seed.php`**, run as `wp eval-file wp-content/stratawp-parity/seed.php`:
    - It turns off the editor guides for the user `admin` by updating `wp_persisted_preferences`, setting `core/edit-post` `welcomeGuide` to false, `core/edit-site` `welcomeGuide`, `welcomeGuideStyles`, `welcomeGuidePage` and `welcomeGuideTemplate` to false, and `core` `enableChoosePatternModal` to false.
    - It calls `kses_remove_filters()`.
    - For every `*.php` under `get_stylesheet_directory() . '/patterns'`, searched recursively and sorted, it:
      - renders the file with `ob_start` and `include`;
      - creates the slug `'parity-' . sanitize_title( <relative path without .php, '/' → '-'> )`;
      - updates the page found by `get_page_by_path( $slug, OBJECT, 'page' )`, or inserts a new one, using `wp_slash( [...] )` with `post_type` `page`, `post_status` `publish`, `post_title` `'Parity: ' . <relative path>` and `post_content` the rendered output.
    - It works out the template that renders `/`: `front-page` if `templates/front-page.html` exists, otherwise `home` if `templates/home.html` exists, otherwise `index`.
    - It then prints `PARITY_JSON_BEGIN`, then `wp_json_encode( { stylesheet: get_stylesheet(), frontTemplate, pages: [ { slug, id, url: get_permalink, pattern } ... ] } )`, then `PARITY_JSON_END`, each on its own line.
  - Root scripts:
    - `"parity:seed": "wp-env run cli wp eval-file wp-content/stratawp-parity/seed.php > e2e/parity/.seeded.txt"`
    - `"test:parity": "playwright test --config playwright.parity.config.ts"`
  - Root devDependencies: `"@playwright/test": "^1.61.1"` and `"@stratawp/testing": "workspace:*"`.
  - `playwright.parity.config.ts`: `export default createParityConfig({ testDir: './e2e/parity' })`.
  - **`parity.spec.ts`:**
    - It reads `e2e/parity/.seeded.txt` with `parseSeedOutput` and makes one `test(pattern)` per page.
    - Each test:
      1. goes to `url` and waits for `domcontentloaded`;
      2. runs `waitForFonts`, then collects `front = collectStyles({ scope: FRONT_SCOPE, side: 'front', elements: PARITY_ELEMENTS })`;
      3. calls `openPostEditor(page, id)`, then runs `waitForFonts` and collects in the returned canvas with `EDITOR_SCOPE`;
      4. compares the two with `compareSnapshots`, calls `recordParityResult`, and attaches the mismatches with `test.info().attach`;
      5. when `STRATAWP_PARITY_STRICT === '1'`, expects the mismatches to equal `[]`.
    - Three more tests (`template: <slug>`) compare whole templates, including the header and footer elements. They use `FRONT_TEMPLATE_SCOPE` / `EDITOR_TEMPLATE_SCOPE`, and open the editor through `openSiteEditor({ postType: 'wp_template', postId: `${stylesheet}//${slug}` })`:
      - `page`: front URL is the first seeded page;
      - `single`: front URL is `/?p=1`, the default post on wp-env;
      - `frontTemplate` from the seed output (for themes without a `home.html` or `front-page.html` this is `index`): front URL `/`.
    - Spec note: the spec lists `index`, `page` and `single`. The example themes ship a `home.html`, so `/` renders with `home`, and the plan compares the template that actually renders `/`. This is a ruling that keeps the comparison anchored to a real front-end URL.

- [ ] **Step 1: Check the PHP syntax**

Run: `php -l e2e/parity/seed.php`
Expected: `No syntax errors detected`.

- [ ] **Step 2: Typecheck the spec and the config**

Run: `pnpm install && pnpm --filter @stratawp/testing build && pnpm exec tsc --noEmit -p e2e/parity/tsconfig.json`. If the root has no TypeScript config covering `e2e/`, create `e2e/parity/tsconfig.json` extending `../../tsconfig.json` and including `*.ts`.
Expected: no errors.

- [ ] **Step 3: List the tests without a site**

Run: `printf 'PARITY_JSON_BEGIN\n{"stylesheet":"basic-theme","frontTemplate":"home","pages":[{"slug":"parity-x","id":1,"url":"http://localhost:8888/parity-x/","pattern":"x.php"}]}\nPARITY_JSON_END\n' > e2e/parity/.seeded.txt && pnpm exec playwright test --config playwright.parity.config.ts --list`
Expected: lists `x.php`, `template: page`, `template: single` and `template: home`. Remove the temp file afterwards.

- [ ] **Step 4: Run the gate**

Run: `pnpm lint && pnpm exec prettier --check "**/*.{ts,tsx,md,json}" "!.superpowers/**" && pnpm typecheck && pnpm test`
Expected: PASS.

- [ ] **Step 5: Commit** (the files listed above and `pnpm-lock.yaml`, staged by path)

```bash
git commit -m "feat: add the editor parity spec, pattern seed script and root parity config"
```

### Task 6: `parity.yml` workflow, retire the stale editor spec, docs

**Files:**
- Create: `.github/workflows/parity.yml`, `.changeset/parity-harness.md` (`@stratawp/testing`: minor)
- Delete: `examples/basic-theme/e2e/block-editor.spec.ts`, `packages/cli/templates/basic-theme/e2e/block-editor.spec.ts`
- Modify: `CLAUDE.md` (Testing: `pnpm parity:seed` and `pnpm test:parity`; what the report means; report-only until phase 3), `.ai/skills/testing/SKILL.md`, `.ai/PROJECT_RULES.md` (dated decision: computed-style parity on the seeded patterns, report-only, `STRATAWP_PARITY_STRICT`)

**Interfaces:**
- Consumes: Task 5 scripts and config.

**`parity.yml`:**
- **Triggers:** `push` to `main`, `pull_request` and `workflow_dispatch`. Permissions `contents: read`. Concurrency group `parity-${{ github.ref }}` with `cancel-in-progress: true`.
- **Job `parity`:**
  - Name: `Parity ${{ matrix.theme }} (WP ${{ matrix.wp }})`.
  - `continue-on-error: true`, with a comment that it is report-only until editor parity phase 3.
  - `timeout-minutes: 30`.
  - Matrix: `theme` is `[basic-theme, advanced-theme, store-theme]` and `wp` is `['6.7', 'latest']`, with `fail-fast: false`.
- **Steps**, in order (copy the prelude from `perf.yml`):
  1. checkout, pnpm, node 20, PHP 8.3 with Composer v2, `pnpm install --frozen-lockfile`;
  2. `pnpm --filter @stratawp/vite-plugin build` and `pnpm --filter @stratawp/testing build`;
  3. prepare `examples/${{ matrix.theme }}` with `COMPOSER_MIRROR_PATH_REPOS: '1'`: `composer install --no-interaction --no-progress` and `pnpm build`;
  4. **"Pin WordPress and plugins":** write `.wp-env.override.json` with a small inline `node -e` script:
     - `core` is `"WordPress/WordPress#6.7"` when `matrix.wp == '6.7'`, and omitted otherwise;
     - `plugins` is `["https://downloads.wordpress.org/plugin/woocommerce.latest-stable.zip"]` when `matrix.theme == 'store-theme'`;
  5. `pnpm exec wp-env start`;
  6. `pnpm exec wp-env run cli wp theme activate ${{ matrix.theme }}`;
  7. permalinks, using the two commands from `perf.yml` lines 73-76;
  8. `node scripts/wait-for-http.mjs http://localhost:8888/ 120000`;
  9. **seed twice and check idempotency:** `pnpm parity:seed`, then `cp e2e/parity/.seeded.txt /tmp/first.txt && pnpm parity:seed`, then a `node -e` script that parses both outputs (same markers; `pages` array) and exits 1 if the page counts or IDs differ;
  10. `pnpm exec playwright install --with-deps chromium`;
  11. `pnpm test:parity`, with `STRATAWP_PARITY_THEME: ${{ matrix.theme }}` and `STRATAWP_PARITY_WP: ${{ matrix.wp }}`;
  12. upload the artifact `parity-${{ matrix.theme }}-wp${{ matrix.wp }}` from `parity-results/` and `playwright-report/`, with `retention-days: 14` and `if: ${{ !cancelled() }}`.

- [ ] **Step 1: Write the workflow and validate its YAML**

Run: `pnpm exec prettier --check .github/workflows/parity.yml`, plus `actionlint .github/workflows/parity.yml` if actionlint is installed.
Expected: no error.

- [ ] **Step 2: Delete the two stale specs**

Run: `rg -n "block-editor.spec" --glob '!**/node_modules/**' .`
Expected: no references left, apart from docs updated in this task.

- [ ] **Step 3: Write the docs and the changeset**

- [ ] **Step 4: Run the gate**

Run: `pnpm lint && pnpm exec prettier --check "**/*.{ts,tsx,md,json}" "!.superpowers/**" && pnpm typecheck && pnpm test && pnpm review`
Expected: PASS, and review 0/0.

- [ ] **Step 5: Commit** (the workflow, both deletions, the docs and the changeset, staged by path)

```bash
git commit -m "ci: run the editor parity harness on pull requests (report-only)"
```

### Task 7: Phase 1 follow-ups

**Files (all six themes: examples and templates):**
- Modify: `src/blocks/hero/edit.tsx` (the button text `RichText` gets `allowedFormats={['core/bold', 'core/italic']}`)
- Modify: `src/js/editor.ts` (remove the `console.log('⚒️ StrataWP editor loaded!')` line)
- Modify: `packages/vite-plugin/src/plugins/blocks.ts`. In dev, a block that fails to compile is logged and skipped, and the other blocks and the editor script still build. When any block failed, the server does not send `full-reload`.
- Modify: `.changeset/parity-harness.md` (add `@stratawp/vite-plugin`: patch, with one sentence)
- Test: `packages/vite-plugin/src/plugins/__tests__/blocks.test.ts`, `packages/cli/src/blocks-consistency.test.ts`

**Interfaces:**
- Consumes: the phase 1 `buildBlocks` / dev watcher.

- [ ] **Step 1: Write the failing tests**

- `blocks.test.ts`: `it('keeps building other blocks when one fails in dev and skips the reload')`. With two blocks, where `broken/index.tsx` has a syntax error, after `configureServer`:
  - `dist/blocks/ok/index.js` exists;
  - `ws.send` was not called with `full-reload` after the change event on the broken block.
- `blocks-consistency.test.ts`:
  - `it('hero button text allows only bold and italic')`: every `hero/edit.tsx` contains `allowedFormats={['core/bold', 'core/italic']}` on the `buttonText` `RichText`.
  - `it('editor.ts does not log to the console')`: no `src/js/editor.ts` contains `console.log`.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/vite-plugin exec vitest run src/plugins/__tests__/blocks.test.ts && pnpm --filter @stratawp/cli exec vitest run src/blocks-consistency.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement across all six themes and the plugin**

- [ ] **Step 4: Run the tests, then `pnpm build && pnpm review`, and confirm they pass.** Expected: PASS, and 0/0.

- [ ] **Step 5: Commit** (by path)

```bash
git commit -m "fix: limit hero button formats, drop the editor console log, keep dev block builds going after a failure"
```

### Task 8: Baseline run and the riskiest-assumption check

This task needs the maintainer's go-ahead to push and open a pull request. CI is the only place wp-env runs.

**Files:**
- Modify: `docs/superpowers/specs/2026-12-12-editor-parity-design.md` (Product gate "Baseline → target" row: the measured numbers)
- Modify: `.ai/PROJECT_RULES.md` (baseline entry)

- [ ] **Step 1: Push the branch and open the PR, with Jon's OK.** The `parity.yml` run starts automatically.

- [ ] **Step 2: Download the six artifacts**

Run: `gh run download <run-id> --dir /tmp/parity-baseline` (the run ID comes from `gh run list --workflow parity.yml --branch feat/editor-parity-phase2 --limit 1`).

- [ ] **Step 3: Check the riskiest assumption**

For each theme on WordPress `latest`, `parity-report.json` must contain at least one mismatch for:
- `root` `font-family`;
- `root` `color`;
- `p` `max-width`.

If any of these is absent for any theme, the property or element list is wrong. Go back to Task 1 or Task 2, adjust it, and repeat from Step 1 before going further.

- [ ] **Step 4: Record the baseline**

For each theme and WordPress version, record `mismatched`, `checked` and `pages`. These go in the spec's Baseline row, and in a dated `PROJECT_RULES.md` entry with the run URL.

- [ ] **Step 5: Commit and push**

```bash
git add docs/superpowers/specs/2026-12-12-editor-parity-design.md .ai/PROJECT_RULES.md
git commit -m "docs: record the editor parity baseline"
git push
```
