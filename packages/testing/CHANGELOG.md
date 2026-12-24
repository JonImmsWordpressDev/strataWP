# @stratawp/testing

## 1.0.1

### Patch Changes

- c42797e: New themes install with pnpm without the critical and high security advisories that came with their build and test tools: `pnpm-workspace.yaml` asks for the fixed versions, and image optimization uses svgo 4. `@stratawp/testing` no longer installs `@wordpress/jest-preset-default`, which it did not use.

## 1.0.0

### Major Changes

- cb9a1ab: 1.0: the public API is documented in `docs/api/testing.md` and pinned by a test, so no entry point exports a name that page does not list. Every current entry point and export stays, nothing is deprecated, and the Testing Library and Vitest re-exports of `@stratawp/testing/vitest` remain part of the API.

### Minor Changes

- 43a8345: `@stratawp/testing/setup` declares the jest-dom matchers on Vitest's `expect`, so a theme that adds it to `types` in `tsconfig.json` can type-check its tests. The basic template does, and its `typecheck` script now covers `__tests__` as well as `src`.

## 0.6.0

### Minor Changes

- 5f3448a: A scaffolded theme's own tests run.

  - `@stratawp/testing` lists `@axe-core/playwright` as a dependency (it was a dev dependency, so a theme's a11y specs could not load `@stratawp/testing/playwright`), and exports its Vitest setup as `@stratawp/testing/setup` (jest-dom matchers, WordPress mocks).
  - The basic template has a `test` script and a `vitest.config.ts` (happy-dom, JSX compiled against React for tests, the setup above), and its example unit test now tests the theme's real blocks: every `block.json` uses apiVersion 3 and a valid name and has a render or save. Before, the test could not load (`@wordpress/element/jsx-dev-runtime`) and targeted a block that did not exist.
  - CI now runs, from each scaffolded theme, `pnpm test`, the a11y specs (loaded) and bake's theme check, so a template that breaks for users fails the build.

## 0.5.0

### Minor Changes

- 695d217: **Breaking:** `@stratawp/testing` now depends on Vitest 3 (was Vitest 1), with `@vitest/ui` 3 to match. Tests that import `vitest` through `@stratawp/testing/vitest` run on Vitest 3; see the Vitest 2 and 3 migration guides for changes such as the single type argument of `MockInstance`.

- 6b62b10: **Breaking:** `@stratawp/testing` no longer installs `vitest`, `happy-dom`, `jsdom` or `@vitest/ui`. They are peer dependencies now, so a project's own test runner versions win: `vitest` is required (`^3.2.6`) when you use the main entry or `@stratawp/testing/vitest`, and `happy-dom`, `jsdom` and `@vitest/ui` are optional. Add the ones you use to your `devDependencies`. The Playwright entries (`/playwright`, `/config`, `/parity`, `/screenshots`) need none of them. Scaffolded themes declare `vitest` in their `devDependencies`.

## 0.4.0

### Minor Changes

- 91c01b5: Add the editor parity harness: `./parity` comparison modules and `createParityConfig`, which log in once, compare computed styles of seeded patterns between the front end and the block editor, and write a merged report. It is report-only unless `STRATAWP_PARITY_STRICT=1` is set.

  The dev block build now logs and skips a block that fails to compile, keeps building the others and the editor script, and no longer sends a full reload after a failed build.

  The bundled templates limit hero button formats to bold and italic, drop the editor console log, and the basic template no longer ships the stale `block-editor.spec.ts`.

### Patch Changes

- 4dd58cf: The parity check now compares at a wider 1920px viewport, measures the header and footer groups, and reports blocks the editor marks invalid. Theme review adds THEME-014, which warns when block markup references a preset slug that theme.json does not define.

  The CLI theme templates gain styling parity between the editor and the front end: a shared base stylesheet, header and footer built from blocks, block CSS, a Dark section style, and fixes to the query and other patterns.

  The minimal template gets theme.json v3 typography and editor styles.

  The default deploy config now includes `styles/**`, so Dark section style files ship with a deploy.

  The vendored core in the templates adds the BlockStyles component and delivers the chosen font pairing through theme.json.

- 4dbc46b: The CLI theme templates match the editor more closely: post content takes its line height from theme.json, the classic article spacing no longer reaches block templates and patterns, sized images and the page-home heading validate in WordPress 6.7 and current releases, and the page-link buttons use the current button markup.

  The editor parity harness reads settled styles: it waits for pattern blocks in the editor to resolve and for running CSS animations before reading styles, measures the first visible match of each element (skipping fully transparent ones, such as a closed mini-cart drawer), compares social links through their list item (the editor renders the anchor as a button), and seeds the comments page with comments open and one approved comment so the front end renders the comments section.

## 0.3.0

### Minor Changes

- b77730d: Add `stratawp-screenshots` (viewport screenshots of a running site, also via `stratawp screenshots`) and `createVisualConfig`, an opt-in Chromium visual compare preset. Generated themes ship a `test:visual` script, a visual spec and the `visual-checks` agent skill.

## 0.2.0

### Minor Changes

- 9754d46: Add AVIF output to the image pipeline, a strict shared Stylelint preset, and a cross-browser smoke-test preset, and ship all three in generated themes. The `playwright.config.ts` shipped by `@stratawp/testing` now uses the shared config factory: Chromium locally, Chromium, Firefox and WebKit in CI, with the `webServer` block removed and reporters changed to `list` locally and `github` plus `html` in CI. `@playwright/test` is now an optional peer dependency of `@stratawp/testing`.

## 0.1.1

### Patch Changes

- No-op release verifying the npm trusted publishing (OIDC) pipeline end to end — first publish with no token involved.
