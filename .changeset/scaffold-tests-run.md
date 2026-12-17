---
'@stratawp/testing': minor
'@stratawp/cli': patch
---

A scaffolded theme's own tests run.

- `@stratawp/testing` lists `@axe-core/playwright` as a dependency (it was a dev dependency, so a theme's a11y specs could not load `@stratawp/testing/playwright`), and exports its Vitest setup as `@stratawp/testing/setup` (jest-dom matchers, WordPress mocks).
- The basic template has a `test` script and a `vitest.config.ts` (happy-dom, JSX compiled against React for tests, the setup above), and its example unit test now tests the theme's real blocks: every `block.json` uses apiVersion 3 and a valid name and has a render or save. Before, the test could not load (`@wordpress/element/jsx-dev-runtime`) and targeted a block that did not exist.
- CI now runs, from each scaffolded theme, `pnpm test`, the a11y specs (loaded) and bake's theme check, so a template that breaks for users fails the build.
