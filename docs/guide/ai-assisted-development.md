---
title: AI-assisted development
description: Set up Claude Code, Cursor, Copilot, Gemini CLI, Codex or Windsurf in a StrataWP theme, with shared rules, skills and an MCP server.
group: More
order: 12
---

Every basic, advanced and store theme comes ready for AI coding agents such as Claude Code, Cursor, GitHub Copilot, Gemini CLI, Codex and Windsurf. The agent reads a set of instructions in the theme, so it follows StrataWP's rules instead of guessing.

If you want an agent to build a whole site and you have no theme yet, give it [Build a site with an AI agent](build-a-site-with-ai.md).

## What is in the theme

| File                          | What it is for                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                   | The rules every agent reads first: edit source files only, use pnpm, use the generators, plan before big changes, run the checks before saying it is done |
| `.ai/developer-directions.md` | **Your** standing instructions: brand rules, preferences, files not to touch. Fill this in.                                                               |
| `.ai/PROJECT_RULES.md`        | Notes the agent keeps about your theme's conventions and decisions                                                                                        |
| `.ai/plans/`                  | Short feature specs the agent writes for you to approve before it codes                                                                                   |
| `.ai/skills/`                 | Step-by-step recipes for StrataWP tasks: architecture, blocks and patterns, review, visual checks, deployment                                             |
| `.aiignore`                   | Folders agents should not read, such as `dist/`, `vendor/` and `node_modules/`                                                                            |

## Set up your agent

**Step 1. Write the instruction file for your tool.** Codex (and other tools that read `AGENTS.md`) need nothing. For Claude Code, Cursor, GitHub Copilot, Gemini CLI and Windsurf, run:

```bash
pnpm ai:setup
```

Pick your tool from the list. It writes a small file the tool reads by itself, such as `CLAUDE.md`, `.cursor/rules/theme.mdc` or `.github/copilot-instructions.md`. Use `pnpm ai:setup --all` to write them all, or name some: `pnpm ai:setup --agents=claude,cursor`.

**Step 2. Let the agent onboard.** Open the theme folder in your agent and say:

> Read AGENTS.md and complete your onboarding.

It reads the rules and your directions, notes the theme type, and records that it is done. Later sessions skip this.

**Step 3. Ask for something small.** For example:

> Add a testimonial block with a quote, a name and a photo.

For anything bigger than a small fix, the agent asks questions and writes a plan in `.ai/plans/` first. Approve the plan, then it builds.

**Step 4. Check the result.**

```bash
pnpm ai:check
```

This builds the theme and runs the review. It should end with `0 errors`. Then look at the change in your browser.

## Give the agent StrataWP tools (MCP)

[MCP](https://modelcontextprotocol.io/) lets an agent call tools instead of guessing. `@stratawp/mcp` gives it these tools:

| Tool                                                                                             | What it does                                                               |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `scaffold_block`, `scaffold_component`, `scaffold_template`, `scaffold_part`, `scaffold_pattern` | Create files, like the CLI generators. They do not overwrite unless asked. |
| `review_theme`                                                                                   | Runs the theme review                                                      |
| `detect_theme_type`                                                                              | Says whether the theme is block, classic or hybrid                         |
| `capture_screenshots`                                                                            | Takes screenshots of a running site                                        |
| `bake_plan`                                                                                      | Shows Site Editor changes on a local site (beta)                           |

Only the `scaffold_` tools write files, and only inside the folder the server runs in. The server also gives the agent a catalog of the theme's blocks, patterns, templates and parts.

Add it to your tool's MCP config (for Claude Code, `.mcp.json` in the theme folder):

```json
{
  "mcpServers": {
    "stratawp": {
      "command": "npx",
      "args": ["-y", "@stratawp/mcp"]
    }
  }
}
```

## Tips

- Small requests work better than big ones.
- Fill in `.ai/developer-directions.md` once, instead of repeating yourself in every chat.
- Do not accept work until `pnpm ai:check` passes.
- If an agent edits `dist/` or `vendor/stratawp/core/`, or uses npm, it has ignored `AGENTS.md`. Ask it to read it again.
