# @stratawp/testing API

Every entry point of the package and everything each one exports. This is the public API that 1.0 keeps stable: an entry point or export not listed here is not part of it. `packages/testing/src/__tests__/public-api.test.ts` fails when an entry point exports a name this page does not mention, stops exporting one it does, or re-exports a dependency the page does not list. Nothing is deprecated.

| Entry point                     | Needs                                       | For                                                        |
| ------------------------------- | ------------------------------------------- | ---------------------------------------------------------- |
| `@stratawp/testing`             | `vitest`, `react`, `react-dom`              | Block test helpers, WordPress mocks and matchers           |
| `@stratawp/testing/vitest`      | `vitest`, `react`, `react-dom`              | The same, plus Testing Library and Vitest's test functions |
| `@stratawp/testing/setup`       | `vitest`, and `jsdom` or `happy-dom`        | A Vitest `setupFiles` entry                                |
| `@stratawp/testing/playwright`  | `@playwright/test`                          | WordPress editor helpers and axe for Playwright specs      |
| `@stratawp/testing/config`      | `@playwright/test`                          | Playwright configs for the smoke, visual and parity suites |
| `@stratawp/testing/parity`      | `@playwright/test`                          | The editor parity check's building blocks                  |
| `@stratawp/testing/screenshots` | `playwright` (loaded only when it captures) | The screenshot capture behind `stratawp screenshots`       |

The package also installs one command, `stratawp-screenshots` (below).

## `@stratawp/testing`

Block test helpers, the WordPress mocks and the custom matchers. Everything here is also exported from `@stratawp/testing/vitest`.

### Block testing

| Export                                             | Kind     | What it is                                                                                                                                                  |
| -------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderBlockEdit(EditComponent, props?, options?)` | function | Renders an edit component with Testing Library. Props default to `attributes: {}`, a `vi.fn()` `setAttributes`, `isSelected: false` and a fixed `clientId`. |
| `renderBlockSave(SaveComponent, props?, options?)` | function | Renders a save component, with `attributes: {}` by default.                                                                                                 |
| `testBlockRegistration(blockName, expectedConfig)` | function | Asserts `wp.blocks.getBlockType(blockName)` exists and matches the given `title`, `category` and `attributes`; returns the block type.                      |
| `createMockAttributes(blockType, overrides?)`      | function | Sample attributes for `core/paragraph`, `core/heading` and `core/image` (empty for other blocks), merged with `overrides`.                                  |
| `testBlockAttributes(EditComponent, attributes)`   | function | Renders the edit component and returns its `setAttributes` mock and a `rerender(newAttributes)`.                                                            |
| `testBlockSaveOutput(SaveComponent, attributes)`   | function | Renders the save component and returns its HTML.                                                                                                            |
| `createMockBlockContext(overrides?)`               | function | A block context object (`clientId`, `isSelected`, `isMultiSelected`, `hasSelectedInnerBlock`, `index`).                                                     |
| `waitForBlockRender(callback, options?)`           | function | Retries `callback` until it stops throwing or `options.timeout` (1000 ms) passes.                                                                           |
| `BlockConfiguration`                               | type     | The block settings `testBlockRegistration` compares.                                                                                                        |
| `RenderOptions`                                    | type     | Testing Library's render options, re-exported from `@testing-library/react`.                                                                                |

### WordPress mocks

| Export                     | Kind     | What it is                                                                                                                                           |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setupWordPressMocks()`    | function | Mocks `@wordpress/blocks`, `data`, `i18n`, `components`, `block-editor`, `element` and `api-fetch` with the objects below, and sets the global `wp`. |
| `clearWordPressMocks()`    | function | Clears the calls recorded on every mock function.                                                                                                    |
| `mockWordPressBlocks`      | object   | The `@wordpress/blocks` mock (`wp.blocks`).                                                                                                          |
| `mockWordPressData`        | object   | The `@wordpress/data` mock (`wp.data`).                                                                                                              |
| `mockWordPressi18n`        | object   | The `@wordpress/i18n` mock (`wp.i18n`).                                                                                                              |
| `mockWordPressComponents`  | object   | The `@wordpress/components` mock (`wp.components`).                                                                                                  |
| `mockWordPressBlockEditor` | object   | The `@wordpress/block-editor` mock (`wp.blockEditor`).                                                                                               |
| `mockWordPressElement`     | object   | The `@wordpress/element` mock (`wp.element`).                                                                                                        |
| `mockWordPressApiFetch`    | `vi.fn`  | The `@wordpress/api-fetch` default export (`wp.apiFetch`); resolves to `{ ok: true, json() }` with an empty object.                                  |

### Matchers

`setupCustomMatchers()` adds the five matchers to Vitest's `expect`. Each is also exported as a plain function that returns a matcher result (`{ pass, message }`).

| Export                                         | Kind     | What it is                                                                        |
| ---------------------------------------------- | -------- | --------------------------------------------------------------------------------- |
| `setupCustomMatchers()`                        | function | Calls `expect.extend` with the matchers below.                                    |
| `toHaveBlockClass(element, blockName)`         | matcher  | The element has the `wp-block-<namespace>-<name>` class.                          |
| `toBeRegisteredBlock(blockName)`               | matcher  | `wp.blocks.getBlockType` knows the block.                                         |
| `toHaveBlockAttributes(block, attributeNames)` | matcher  | The object's `attributes` has every named key.                                    |
| `toBeValidWordPressBlock(element)`             | matcher  | The element has a `data-type` attribute and a `wp-block` or `wp-block-*` class.   |
| `toBeValidBlockMarkup(markup)`                 | matcher  | The string has an opening `<!-- wp:` delimiter and a closing or self-closing one. |

## `@stratawp/testing/vitest`

Everything from `@stratawp/testing` (above), plus:

- every export of `@testing-library/react` (`render`, `screen`, `fireEvent`, `waitFor`, `within`, ...), at the version this package depends on (`^14`),
- every export of `@testing-library/user-event` (`userEvent`, ...), at `^14`,
- from `vitest` (the version your project installs): `expect`, `describe`, `it`, `test`, `beforeAll`, `afterAll`, `beforeEach`, `afterEach` and `vi`.

The Testing Library exports are part of this entry's API through their own major versions: a Testing Library major bump in this package's dependencies is a breaking change of `@stratawp/testing`. The test pins which modules are re-exported, not each of their names.

## `@stratawp/testing/setup`

Exports nothing. List it in Vitest's `setupFiles`: it loads the `@testing-library/jest-dom` matchers, calls `setupWordPressMocks()`, stubs `window.matchMedia`, `IntersectionObserver` and `ResizeObserver`, and filters out a few known noisy React and jsdom console messages.

To type-check tests that use the jest-dom matchers, also add it to `types` in `tsconfig.json`: `"types": ["vite/client", "@stratawp/testing/setup"]`. Its declarations add the matchers to Vitest's `Assertion`.

```ts
// vitest.config.ts
export default defineConfig({
  test: { environment: 'happy-dom', setupFiles: ['@stratawp/testing/setup'] },
})
```

## `@stratawp/testing/playwright`

Helpers for Playwright specs against a WordPress site. Each takes a Playwright `Page` first.

| Export                                       | Kind     | What it is                                                                                                                                 |
| -------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `wpLogin(page, username?, password?)`        | function | Logs in through `wp-login.php` (`admin` / `password` by default, the wp-env login).                                                        |
| `wpLogout(page)`                             | function | Logs out.                                                                                                                                  |
| `isLoggedIn(page)`                           | function | Opens `/wp-admin/` and returns whether it stayed there (no redirect to the login).                                                         |
| `goToWPAdmin(page, path?)`                   | function | Opens `/wp-admin/<path>` and waits for the admin bar.                                                                                      |
| `waitForWPAdmin(page)`                       | function | Waits for the admin bar (`#wpadminbar`).                                                                                                   |
| `openBlockEditor(page, postType?)`           | function | Opens a new post (or other post type) in the block editor.                                                                                 |
| `postEditorUrl(postId)`                      | function | The post editor URL for a post ID.                                                                                                         |
| `siteEditorUrl({ postType, postId })`        | function | The Site Editor canvas URL for a template or template part.                                                                                |
| `openPostEditor(page, postId)`               | function | Opens a post in the editor, dismisses its modals and returns the canvas once stylesheets and patterns are ready.                           |
| `openSiteEditor(page, { postType, postId })` | function | The same for a template or template part in the Site Editor.                                                                               |
| `editorCanvas(page)`                         | function | The editor canvas: the `editor-canvas` iframe's frame, or the page when the editor is not iframed. Times out after `EDITOR_READY_TIMEOUT`. |
| `dismissEditorModals(page)`                  | function | Presses Escape (up to three times) while an editor modal, such as the welcome guide, is open.                                              |
| `stylesheetsLoaded(doc?)`                    | function | For `waitForFunction`: true once every stylesheet link has loaded.                                                                         |
| `patternsResolved(doc?)`                     | function | For `waitForFunction`: true once no `core/pattern` block is left unresolved in the canvas.                                                 |
| `EDITOR_READY_TIMEOUT`                       | number   | How long each editor readiness wait may take (30000 ms).                                                                                   |
| `insertBlock(page, blockName)`               | function | Inserts a block through the inserter.                                                                                                      |
| `getBlock(page, blockType)`                  | function | A locator for the first block of that type.                                                                                                |
| `getSelectedBlock(page)`                     | function | A locator for the selected block.                                                                                                          |
| `typeInBlock(page, blockType, text)`         | function | Clicks a block and types into it.                                                                                                          |
| `updateBlockAttribute(page, name, value)`    | function | Opens the settings sidebar and fills the control whose `aria-label` contains `name`.                                                       |
| `selectBlock(page, blockType)`               | function | Selects a block.                                                                                                                           |
| `deleteBlock(page, blockType)`               | function | Selects and removes a block.                                                                                                               |
| `moveBlockUp(page, blockType)`               | function | Moves a block up.                                                                                                                          |
| `moveBlockDown(page, blockType)`             | function | Moves a block down.                                                                                                                        |
| `blockExists(page, blockType)`               | function | Whether the editor holds a block of that type.                                                                                             |
| `getBlockCount(page, blockType?)`            | function | How many blocks (of that type) the editor holds.                                                                                           |
| `publishPost(page)`                          | function | Publishes the post and waits for the snackbar notice.                                                                                      |
| `saveDraft(page)`                            | function | Saves the post as a draft.                                                                                                                 |
| `previewPost(page)`                          | function | Opens the preview and returns its page.                                                                                                    |
| `takeA11yScreenshot(page, name)`             | function | Saves a full-page screenshot to `screenshots/<name>.png`.                                                                                  |
| `setupConsoleErrorTracking(page)`            | function | Returns an array that collects the page's console errors.                                                                                  |
| `makeAxeBuilder(page)`                       | function | An `@axe-core/playwright` `AxeBuilder` limited to WCAG 2.1 A/AA, excluding the admin bar.                                                  |
| `WCAG_AA_TAGS`                               | array    | The axe tags `makeAxeBuilder` uses: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`.                                                            |

Re-exported from `@playwright/test` (the version your project installs): `test`, `expect`, and the types `Page`, `Locator`, `Browser` and `BrowserContext`.

## `@stratawp/testing/config`

Playwright configs that the monorepo and scaffolded themes share. Each reads `WP_BASE_URL`, then falls back to the wp-env URL (`http://localhost:8888`), unless `baseURL` is given.

| Export                        | Kind     | What it is                                                                                                                                                                   |
| ----------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSmokeConfig(options)`  | function | The smoke suite: Chromium locally, Chromium, Firefox and WebKit in CI (`STRATAWP_E2E_BROWSERS` or `options.browsers` override that), and a check that the site is reachable. |
| `createVisualConfig(options)` | function | Visual compare: Chromium only, `toHaveScreenshot` with `maxDiffPixelRatio` (0.01 by default), baselines under `<testDir>/__screenshots__/`.                                  |
| `createParityConfig(options)` | function | Editor parity: Chromium only at `PARITY_VIEWPORT`, one worker, an admin login saved in global setup and `parity-report.json` merged in teardown (in `outputDir`).            |
| `PARITY_VIEWPORT`             | object   | `{ width: 1920, height: 1080 }`: wide enough that fluid type matches between the front end and the editor canvas.                                                            |
| `SmokeConfigOptions`          | type     | `testDir`, `baseURL?`, `browsers?`.                                                                                                                                          |
| `VisualConfigOptions`         | type     | `testDir`, `baseURL?`, `maxDiffPixelRatio?`.                                                                                                                                 |
| `ParityConfigOptions`         | type     | `testDir`, `baseURL?`, `outputDir?` (`parity-results` by default).                                                                                                           |
| `SmokeBrowser`                | type     | `'chromium' \| 'firefox' \| 'webkit'`.                                                                                                                                       |

## `@stratawp/testing/parity`

The building blocks of the editor parity check (`pnpm test:parity`): which elements and properties are compared, how computed styles are collected and compared, and the report.

| Export                                     | Kind     | What it is                                                                                                                |
| ------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `PARITY_ELEMENTS`                          | array    | The elements compared on a pattern page, each with its front-end and editor selector and its properties.                  |
| `TEMPLATE_PARITY_ELEMENTS`                 | array    | The subset compared on a template.                                                                                        |
| `FRONT_SCOPE`                              | array    | Front-end scope selectors for a pattern page, first match wins.                                                           |
| `EDITOR_SCOPE`                             | array    | Editor canvas scope selectors for a pattern page.                                                                         |
| `FRONT_TEMPLATE_SCOPE`                     | array    | Front-end scope selectors for a template.                                                                                 |
| `EDITOR_TEMPLATE_SCOPE`                    | array    | Editor canvas scope selectors for a template.                                                                             |
| `collectStyles({ scope, side, elements })` | function | Runs in the page (`page.evaluate`): the computed styles of the first visible match of each element, as a `StyleSnapshot`. |
| `waitForFonts()`                           | function | Runs in the page: waits for web fonts, at most five seconds.                                                              |
| `waitForAnimations(timeout?)`              | function | Runs in the page: waits for running animations and transitions, at most `timeout` ms (2000).                              |
| `collectInvalidBlocks()`                   | function | Runs in the editor page: the names of the blocks the editor marks invalid.                                                |
| `normalizeValue(property, value)`          | function | Normalises a computed value (colours, half-pixel rounding, font family lists) so equal-looking values compare equal.      |
| `compareSnapshots(page, front, editor)`    | function | The `Mismatch` list between two snapshots, including elements missing on one side.                                        |
| `countChecked(front, editor)`              | function | How many checks a comparison made.                                                                                        |
| `validityMismatches(page, invalidBlocks)`  | function | One `validity` mismatch per invalid block.                                                                                |
| `recordParityResult(outputDir, result)`    | function | Appends one page's result to `<outputDir>/results.jsonl` for the teardown to merge.                                       |
| `buildReport(theme, wordpress, results)`   | function | Merges page results into a `ParityReport` with totals and counts by property.                                             |
| `renderSummary(report, limit?)`            | function | A markdown table of the first `limit` (25) mismatches and a totals line.                                                  |
| `parseSeedOutput(stdout)`                  | function | Reads the JSON the parity seed script prints between its `PARITY_JSON_BEGIN` and `PARITY_JSON_END` markers.               |
| `ParityProperty`                           | type     | The CSS properties compared.                                                                                              |
| `ParityElement`                            | type     | `key`, `front`, `editor` selectors and `properties`.                                                                      |
| `StyleSnapshot`                            | type     | Computed values by element key; `null` when the element was not found.                                                    |
| `Mismatch`                                 | type     | `page`, `element`, `property` (or `missing`, `validity`), `front`, `editor`.                                              |
| `ParityPageResult`                         | type     | `page`, `checked`, `mismatches`.                                                                                          |
| `ParityReport`                             | type     | `theme`, `wordpress`, `pages`, `checked`, `mismatched`, `byProperty`, `results`.                                          |
| `SeedOutput`                               | type     | What `parseSeedOutput` returns: `stylesheet`, `frontTemplate`, `pages`.                                                   |
| `SeededPage`                               | type     | `slug`, `id`, `url`, `pattern`.                                                                                           |

## `@stratawp/testing/screenshots`

The viewport screenshot capture that `stratawp screenshots`, the MCP `capture_screenshots` tool and the `stratawp-screenshots` command share. Importing it does not load Playwright; `launchChromium()` loads it when a capture starts.

| Export                                       | Kind     | What it is                                                                                                                        |
| -------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `capturePages(options, deps?)`               | function | Captures every route at every width and returns a `CaptureResult` (shots and failures). `deps` replaces the browser in tests.     |
| `launchChromium()`                           | function | Loads Playwright and launches Chromium.                                                                                           |
| `resolveCaptureOptions(input, env, config?)` | function | The `CaptureOptions` to use: explicit input, then the package.json config, then `WP_BASE_URL` (base URL only), then the defaults. |
| `readScreenshotConfig(pkg)`                  | function | Reads `stratawp.screenshots.routes` and `widths` from a parsed package.json.                                                      |
| `parseRoutes(input, source?)`                | function | Validates site paths from a comma list or array.                                                                                  |
| `parseWidths(input, source?)`                | function | Validates widths (200 to 3840 px) from a comma list or array.                                                                     |
| `parseList(value)`                           | function | Splits a comma list, dropping empty items.                                                                                        |
| `normalizeBaseUrl(input)`                    | function | Validates an http(s) site URL without credentials and returns its origin and path, trailing slashes removed.                      |
| `planShots(routes, widths)`                  | function | The `PlannedShot` list (route, width, file name) for a capture.                                                                   |
| `routeSlug(route)`                           | function | The file-name slug for a route (lowercase, at most 60 characters; `/` is `home`).                                                 |
| `viewportFor(width)`                         | function | The viewport for a width: 800 px high from 768 px up, 844 px below.                                                               |
| `writeShots(dir, shots)`                     | function | Writes the PNGs to a directory.                                                                                                   |
| `runScreenshotsCli(argv, io, deps?)`         | function | The `stratawp-screenshots` command; resolves to its exit code.                                                                    |
| `parseArgs(argv)`                            | function | Parses that command's arguments.                                                                                                  |
| `USAGE`                                      | string   | That command's help text.                                                                                                         |
| `DEFAULT_BASE_URL`                           | string   | `http://localhost:8888`.                                                                                                          |
| `DEFAULT_ROUTES`                             | array    | `/` and a 404 path.                                                                                                               |
| `DEFAULT_WIDTHS`                             | array    | `1280` and `390`.                                                                                                                 |
| `DEFAULT_OUT_DIR`                            | string   | `.stratawp/screenshots`.                                                                                                          |
| `ScreenshotOptionsError`                     | class    | Bad user input (the command exits 2 on it).                                                                                       |
| `CaptureOptions`                             | type     | `baseUrl`, `routes`, `widths`.                                                                                                    |
| `CaptureInput`                               | type     | Unvalidated `baseUrl?`, `routes?`, `widths?` (strings or arrays).                                                                 |
| `CaptureResult`                              | type     | `shots` and `failures`.                                                                                                           |
| `Shot`                                       | type     | `route`, `width`, `name`, `png`.                                                                                                  |
| `CaptureFailure`                             | type     | `route`, `width`, `message`.                                                                                                      |
| `PlannedShot`                                | type     | `route`, `width`, `name`.                                                                                                         |
| `CaptureDeps`                                | type     | `launch` and `checkReachable`, for tests.                                                                                         |
| `BrowserLike`                                | type     | The slice of a Playwright browser the capture uses.                                                                               |
| `ContextLike`                                | type     | The slice of a browser context.                                                                                                   |
| `PageLike`                                   | type     | The slice of a page.                                                                                                              |
| `RunIo`                                      | type     | `cwd`, `env`, `out` and `err` for `runScreenshotsCli`.                                                                            |
| `RunDeps`                                    | type     | Replacements for `capture` and `writeShots`, for tests.                                                                           |

## The `stratawp-screenshots` command

```bash
stratawp-screenshots capture [--routes=/,/blog] [--widths=1280,390] [--out=dir] [--base-url=url]
```

Captures viewport-sized PNGs of a running site. Routes and widths default to `stratawp.screenshots` in the project's package.json, then `/`, a 404 path, 1280 and 390; the base URL to `WP_BASE_URL`, then `http://localhost:8888`. Exit codes: 0 all captured, 1 a capture failed or the site or browser is unavailable, 2 a usage or config problem.
