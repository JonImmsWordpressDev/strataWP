# First session in this checkout

Do this once per checkout, not once per task. If `.ai/agent-state.md` already says `Done`, skip this file.

1. Generate your agent's instruction file if it needs one: `pnpm ai:setup` (or `pnpm ai:setup --agents=<name>`). Claude Code reads `CLAUDE.md`, and Codex, OpenCode and Jules read `AGENTS.md` directly, so they need nothing.
2. Run `pnpm install` and `pnpm build`, so the CLI, the Vite plugin and the examples resolve.
3. Read, in order: `.ai/developer-directions.md`, `.ai/PROJECT_RULES.md`, then the package map and commands in `CLAUDE.md`.
4. Open one example (`examples/basic-theme/`) next to `packages/core/src/Theme.php` to see how a theme boots core and lists its components.
5. Set `.ai/agent-state.md` to `Done`, with your agent and the date.

If something in steps 1 to 4 was wrong or missing, fix the doc that misled you in the same change.
