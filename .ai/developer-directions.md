# Developer directions

Set by the maintainer. These win over every other file in `.ai/` and over `AGENTS.md`.

## Git and attribution

- Stage files by path. No `git add -A` or `git add .`.
- No attribution in commits or PR descriptions: no `Co-Authored-By` trailer, no "Generated with" line.
- Do not name other projects or competitors in code, comments, docs, commits or branch names.

## Releases and production

- Do not deploy to a production site from this monorepo. Production themes live in their own repositories.
- Before a new npm package's first release tag, publish it once by hand and add its trusted-publisher entry on npmjs.com (`.ai/skills/releases/SKILL.md` has the steps).

## Code

- PHP in `packages/core` follows the WordPress Coding Standards and passes PHPStan without new baseline entries.
- TypeScript is strict ESM, formatted by Prettier.
- CSS passes `@stratawp/stylelint-config` (nesting depth 3, specificity `0,3,1`) without disable comments.
- The examples are a framework showcase: keep them neutral, and take colors, spacing and type from `theme.json` presets, never hard-coded values.

## Planning

- Specs and plans live in `docs/superpowers/specs` and `docs/superpowers/plans`. A change that needs a spec does not start before the spec is approved.
