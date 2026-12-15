---
description: Vitest unit testing, Playwright accessibility E2E, and wp-env workflows for StrataWP.
globs: packages/**/*.test.ts, packages/testing/**/*, examples/*/tests/**/*, playwright.a11y.config.ts
---

# Testing

StrataWP has two test layers: fast Vitest unit tests across packages, and a Playwright accessibility E2E suite that gates CI.

## Unit Tests (Vitest)

```bash
pnpm test              # all workspaces via Turborepo
cd packages/sync && pnpm test   # single package
```

- Test files live next to sources as `*.test.ts`.
- `@stratawp/testing` provides shared Vitest and Playwright utilities — check it before writing bespoke helpers.
- New logic in `packages/*` should ship with unit tests; pure refactors must keep existing tests green.

## Accessibility E2E (Playwright + axe-core)

CI (`a11y.yml`) runs axe-core against each built example theme (basic, advanced and store) on wp-env and **fails on any WCAG 2.1 A/AA violation**.

Run locally:

```bash
pnpm exec wp-env start
pnpm exec wp-env run cli wp theme activate basic-theme
pnpm test:e2e
```

- Config: `examples/basic-theme/playwright.a11y.config.ts`.
- If you change rendered markup, styles affecting contrast/focus, or navigation behavior, run this suite before submitting.
- Never "fix" a violation by removing the element from the scan — fix the accessibility issue.

## Environment (wp-env)

- `.wp-env.json` at the repo root defines the WordPress environment.
- `pnpm exec wp-env start` / `stop` manage it; `pnpm exec wp-env run cli wp <command>` runs WP-CLI inside it.
- The Vite dev server (`pnpm dev` in a theme) provides HMR against the running site on port 3000.

## Performance Checks

- `pnpm test:perf` runs Lighthouse CI (`.lighthouserc.cjs`) — use it when a change could affect loading behavior (enqueue order, resource hints, conditional styles).

## Editor Parity

- `pnpm parity:seed` seeds one page per pattern in wp-env; `pnpm test:parity` compares computed styles between the front end and the block editor and writes a merged report to `parity-results/`.
- The editor side waits until every `core/pattern` block in the canvas has resolved into its blocks. Each side waits for fonts and running CSS animations (two-second cap), then reads the first visible match of each element (not `display: none` or `opacity: 0` on it or an ancestor, not `visibility: hidden`). Social links are compared through `.wp-block-social-link` (the editor renders the anchor as a button). The seed opens comments on the comments pattern's page and adds one approved comment so both sides render comments.
- Locally report-only: tests pass with mismatches unless `STRATAWP_PARITY_STRICT=1` is set. CI runs it strictly in `parity.yml` (all three themes, WordPress 6.7 and latest) and blocks the merge at 0 mismatches. Triage a failure from the `parity-report.json` in the failing cell's artifact; fix it in the theme or with a like-for-like harness readiness/visibility rule, never by skipping pages or ignoring properties.

## Definition of Done

A change is test-complete when:

1. `pnpm ai:check` passes (lint, format, typecheck, unit tests).
2. Affected-surface suites pass (`pnpm test:e2e` for front-end output, `pnpm test:perf` for loading changes).
3. New behavior has a test that fails without the change.
