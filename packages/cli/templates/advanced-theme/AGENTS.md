# Working on this theme

This is a WordPress block theme built on StrataWP: templates, parts and patterns in block markup, styles from `theme.json`, blocks and scripts in TypeScript compiled by Vite, and the StrataWP PHP core for setup, assets and block styles. These rules keep a change from breaking the build, the theme review or the framework updates.

## Before you start

- Read `.ai/developer-directions.md`. The theme's developer wrote it, and it overrides anything here.
- Read `.ai/PROJECT_RULES.md` for what this theme has already decided.
- Check the **Theme type** line in `.ai/agent-state.md`. If it is missing, run `pnpm ai:setup` once (see `.ai/ONBOARDING.md`).
- Building the site from a brief? Follow `.ai/skills/site-build/SKILL.md` in order. The approved brief is the approval for what it names, so a site build needs no separate `.ai/plans/` spec.

## Where changes go

| You want to change          | Edit                                                                                                                              | Never edit                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Colors, type, spacing       | `tokens/*.json` if the theme has a `tokens/` folder (it overwrites those presets in `theme.json`), otherwise `theme.json` presets | hard-coded values in CSS or markup           |
| Page layouts                | `templates/*.html`, `parts/*.html`, `patterns/*.php`                                                                              |                                              |
| A block                     | `src/blocks/<name>/`                                                                                                              | `dist/`, `inc/blocks-generated.php`          |
| Front-end or editor scripts | `src/js/main.ts`, `src/js/editor.ts`                                                                                              | `dist/`                                      |
| PHP behavior                | `inc/Components/`, or a `stratawp_*` filter in `functions.php`                                                                    | `vendor/stratawp/core/` (replaced on update) |
| CSS for one core block      | `assets/css/blocks/core/<block>.css`                                                                                              |                                              |

- pnpm only.
- Start new files from the CLI: `stratawp block:new`, `component:new`, `template:new`, `part:new`.
- Patterns use native blocks; `wp:html` only when no block can do it.
- Use the theme slug as the text domain everywhere: `style.css`, gettext calls, pattern slugs.
- Do not register post types or taxonomies in the theme; they belong in a plugin.
- Bundle assets with the theme. No remote scripts, styles or fonts.
- Plan a change that adds a block, a component or a new template family in `.ai/plans/` (from `SPEC-TEMPLATE.md`) and get it approved first.

## Before you finish

- `pnpm ai:check`: the build plus the checks this theme defines.
- `pnpm review` after touching `style.css`, `theme.json`, templates, parts, patterns or PHP. It must report 0 errors.
- Rendered output changed: check the page in the block editor and on the front end, and run the accessibility tests if the theme has them (`pnpm test:e2e`).

## Further reading

`.ai/SKILLS.md` lists the recipes in `.ai/skills/`. If the `@stratawp/mcp` server is configured, it offers the generators, the component catalog and read-only review and screenshot tools.
