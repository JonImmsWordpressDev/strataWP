---
'@stratawp/cli': minor
---

Scaffolded themes now include a site-build playbook (`.ai/skills/site-build/`), a brief form (`.ai/site-brief.md`) and a `.wp-env.json`, so an AI agent can take a written brief to a checked local site.

`stratawp deploy` and `stratawp bundle` no longer ship agent files: `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `GEMINI.md`, `HANDOFF.md`, `copilot-instructions.md`, `.ai/`, `.aiignore`, `.claude/`, `.cursor/`, `.windsurf/`, `.mcp.json`, `.stratawp/`, `.wp-env.json` and `.wp-env.override.json`, at any depth and in any capitals. This covers the files `pnpm ai:setup` writes.

If an earlier deploy put any of these on a server: with `deleteRemoved: true` the next deploy removes the ones the last successful deploy from your computer uploaded, and `stratawp deploy <env> --dry-run` lists them first. With `deleteRemoved` off they stay on the server, so delete them by hand. Delete any others by hand, for example files uploaded from another computer.
