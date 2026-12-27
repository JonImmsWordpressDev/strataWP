# Skills

Recipes for repeated StrataWP tasks. Open the one that matches the task before you start it.

Asked to build a website with StrataWP, not to change it? Follow [build-a-site-with-ai.md](../docs/guide/build-a-site-with-ai.md) instead.

## StrataWP (`.ai/skills/`)

| Task                                                | Skill                                                  |
| --------------------------------------------------- | ------------------------------------------------------ |
| Find where a change belongs in the monorepo         | [architecture](skills/architecture/SKILL.md)           |
| Write a spec before a multi-package or API change   | [feature-planning](skills/feature-planning/SKILL.md)   |
| Pass `pnpm ai:check` (ESLint, Prettier, tsc, PHPCS) | [code-quality](skills/code-quality/SKILL.md)           |
| Add or change a core component                      | [php-components](skills/php-components/SKILL.md)       |
| Add or change a block                               | [gutenberg-blocks](skills/gutenberg-blocks/SKILL.md)   |
| Add tests (Vitest, Playwright, wp-env)              | [testing](skills/testing/SKILL.md)                     |
| Work on deploy, bake, sync or rollback              | [deployment](skills/deployment/SKILL.md)               |
| Prepare a release (changesets, npm, theme zip)      | [releases](skills/releases/SKILL.md)                   |
| Keep `pnpm review` at 0 errors and 0 warnings       | [theme-review](skills/theme-review/SKILL.md)           |
| Screenshots and the visual compare                  | [visual-checks](skills/visual-checks/SKILL.md)         |
| Check your own diff before handing it over          | [agent-code-review](skills/agent-code-review/SKILL.md) |

## WordPress (`.claude/skills/`)

Upstream WordPress skills, kept in their own style. Start with `wordpress-router`, which picks the right one: block development, block themes and `theme.json`, the Interactivity API, the REST API, performance, plugin development, WP-CLI, PHPStan, and project triage.
