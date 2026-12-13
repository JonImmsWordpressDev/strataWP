---
description: Deploying this theme safely with the StrataWP CLI.
globs: .stratawp-deploy.json, .stratawp-bake.json, dist/**/*
---

# Deployment

This theme deploys with the StrataWP CLI (SFTP/FTP/SSH with pre-deploy snapshots).

> [!WARNING]
> Deploys mutate a live site. Never run `stratawp deploy`, `bake:clear`, `sync:db:push`, or any remote-mutating command unless the user explicitly asks for that exact operation in this session. Always prefer `--dry-run` first.

## Commands

```bash
stratawp deploy:setup                  # one-time interactive configuration
stratawp deploy:test production        # connection test (safe)
stratawp deploy production --dry-run   # preview what would change (safe)
stratawp deploy production             # real deploy (asks for confirmation)
stratawp sync:templates production --all   # push Site Editor templates (stored in DB, not files)
stratawp rollback:list                 # snapshots (deploys auto-snapshot first)
stratawp bake:plan production          # Site Editor edits that differ from the theme files (read-only, safe)
stratawp bake production --dry-run     # preview a bake (safe)
stratawp bake production               # write Site Editor edits into theme files (local files only)
stratawp bake:clear production         # trash the baked database copies (mutates the live site)
```

## What Ships

Only production files deploy: `dist/`, PHP files, `theme.json`, `style.css`, `vendor/`. Source (`src/`), `node_modules/`, and dev files (including `.ai/`, `AGENTS.md`, `.stratawp-bake.json` and `.stratawp-bake-staging/`) never ship.

## Rules

1. **Build before deploy** (`pnpm build`) unless using the CLI's built-in build step.
2. **Dry-run first, always.** Read the file list; if anything unexpected appears, stop and show the user.
3. **Site Editor changes live in the database** and override `templates/*.html`, `parts/*.html` and the styles in `theme.json`, so a deployed file fix stays invisible while a Site Editor copy exists. To bring the edits into git, run `stratawp bake:plan` and then `stratawp bake`; never copy them by hand. `bake` writes only theme files and `.stratawp-bake.json`, but `bake:clear` and `deploy --clear-baked` change the live site and fall under the warning above.
4. **Bake answers are the user's.** Show the plan before baking. A first-contact suggestion picks whichever is newer, and an old accidental Site Editor save can be newer than a design file nobody needed to touch, so never pass `--accept-suggested` or `--yes-to-safe` without the user agreeing to the items.
5. **Credentials** live in the deploy config / `.env` — never inline them in commands, code, or logs.
6. If something breaks post-deploy, snapshots exist: `stratawp rollback:list` / `rollback:diff` — but restoring is the user's call, not yours.
