# First session in this theme

Do this once, not once per task. If `.ai/agent-state.md` already says `Done`, skip this file.

1. Run `pnpm install`, then `pnpm ai:setup` (or `pnpm ai:setup --agents=<name>`). It writes your agent's instruction file when it needs one and records the **Theme type** in `.ai/agent-state.md`.
2. Read `.ai/developer-directions.md` and `.ai/PROJECT_RULES.md`.
3. Look at what the theme has: `theme.json` presets, the components listed in `functions.php`, the entries in `vite.config.ts`, and `templates/`, `parts/`, `patterns/` and `src/blocks/`.
4. Write what you found (components, blocks, palette, type scale) into **Theme facts** in `.ai/PROJECT_RULES.md`.
5. Set `.ai/agent-state.md` to `Done`, with your agent and the date.
