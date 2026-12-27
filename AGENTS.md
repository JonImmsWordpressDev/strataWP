# Working on StrataWP

> **Asked to build a website with StrataWP?** Do not work in this repository. Read [docs/guide/build-a-site-with-ai.md](docs/guide/build-a-site-with-ai.md) and follow it.
> **Asked to change StrataWP itself?** Keep reading.

StrataWP is a WordPress theme framework in a pnpm and Turborepo monorepo: CLI and Vite plugin in TypeScript, a PHP core, and three example themes that become the CLI's bundled templates. `CLAUDE.md` is the reference for commands, packages and behavior. This file is the short list of rules that keep a change mergeable.

## Before you start

- Read `.ai/developer-directions.md`. The maintainer wrote it, and it overrides anything here.
- Read `.ai/PROJECT_RULES.md`. It records decisions already made (gates, bake rulings, parity baselines). Do not reopen one without a reason.
- First time in this checkout with an agent other than Claude Code or one that reads `AGENTS.md` natively: run `pnpm ai:setup` once, then note it in `.ai/agent-state.md`. Skip this on every later visit.

## Where changes go

| You want to change                   | Edit                                                    | Never edit                                        |
| ------------------------------------ | ------------------------------------------------------- | ------------------------------------------------- |
| A bundled theme template             | `examples/<theme>/`, then run the sync                  | `packages/cli/templates/<theme>/` (generated)     |
| StrataWP core                        | `packages/core/src/`                                    | `packages/cli/templates/*/vendor/stratawp/core/`  |
| The companion content plugin         | `plugins/strata-advanced-content/`                      | its copy under `packages/cli/templates/plugins/`  |
| Block registration or theme assets   | sources under `src/`                                    | `dist/`, `inc/blocks-generated.php`               |
| The core block list the review knows | bump `@wordpress/block-library`, then `blocks:snapshot` | `packages/theme-review/src/data/core-blocks.json` |

- Sync the templates with `pnpm --filter @stratawp/cli sync:templates`. CI fails when a template differs from what the sync writes.
- The template-only files (`AGENTS.md`, `.ai/`, `.aiignore`, `scripts/`, `pnpm-workspace.yaml` in each template) are edited in the template, once per theme, and kept identical across the three.
- Mirror `plugins/strata-advanced-content` into the bundled copy in the same change; a test compares them.
- `StrataWP\Theme::VERSION` and the `@stratawp/cli` version move together; a test checks it.

## How to build things

- pnpm only. No `npm install`, no `yarn`.
- Start new code from a generator: `stratawp block:new`, `component:new`, `template:new`, `part:new`. They write what the build and the review expect.
- Themes do not register post types or taxonomies (THEME-010). Content types belong in a plugin.
- Patterns use native blocks. `wp:html` only when no block can do it.
- Feature work that touches more than one package, or changes a public API, gets a spec first in `docs/superpowers/specs/` (or `.ai/plans/` from `SPEC-TEMPLATE.md`), approved before code. Small fixes do not.

## Before you finish

Run what applies, and report the commands you actually ran:

- `pnpm ai:check`: lint, Prettier, typecheck, unit tests and the theme review.
- `pnpm review` after touching an example, a template, `theme.json`, patterns or PHP. It must stay at **0 errors and 0 warnings**. Fix a new warning in the theme or the rule, never with `review.rules` or `review.ignore`.
- `pnpm lint:css` after touching theme CSS. No `stylelint-disable` comments.
- Rendered output changed: `pnpm test:e2e` (axe, WCAG 2.1 A/AA) and, with seeded pages, `pnpm test:parity`. Parity blocks merges at 0 mismatches in CI.
- Core PHP changed: the integration suite (`pnpm test:core:integration` in wp-env).
- Scaffolding, templates or vendored core changed: `scripts/scaffold-smoke.sh`.
- Bake changed: the bake specs in `docs/superpowers/specs/` describe the behavior its tests must keep.

Never deploy, publish or tag from a task. Releases go through `docs/releasing.md`.

## Further reading

- `.ai/SKILLS.md` lists the StrataWP recipes in `.ai/skills/` and the WordPress skills in `.claude/skills/`.
- `pnpm mcp:docs` serves this repo's docs over MCP. `packages/mcp` exposes the generators, the component catalog and read-only review, screenshot and `bake_plan` tools.
