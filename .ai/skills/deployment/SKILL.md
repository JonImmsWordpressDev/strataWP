---
description: Deploying StrataWP themes (SFTP/FTP/SSH), baking Site Editor edits into theme files, database sync, snapshots, and rollback.
globs: packages/cli/src/deployers/**/*, packages/cli/src/commands/deploy/**/*, packages/cli/src/bake/**/*, packages/cli/src/commands/bake.ts, packages/sync/**/*
---

# Deployment & Sync

StrataWP ships a full deployment and environment-sync system through the CLI. Agents should understand it to modify it safely — and should treat live deploys as **user-initiated actions only**.

> [!WARNING]
> Never run `stratawp deploy`, `bake:clear`, `sync:db:push`, or any command that mutates a remote environment unless the user explicitly asks for that exact operation in this session.

## Deployment Architecture (`packages/cli/src/deployers/`)

- `base.ts` — abstract lifecycle: connect → backup → upload → delete orphans → postDeploy → validate → disconnect.
- `ftp.ts` — SFTP (`ssh2-sftp-client`) and FTP (`basic-ftp`).
- `ssh.ts` — SSH/rsync (`node-ssh`) with post-deploy hooks (cache flush, OPcache reset, custom WP-CLI commands), validation (file checks, WP-CLI health, HTTP health), and backup auto-cleanup (`backup.keepLast`).

Config lives in `.stratawp-deploy.json` (project; `deploy:setup` writes it when run in a theme folder), `~/.stratawp/deploy-config.json` (global; read only when the theme has no project file, and written by `deploy:setup` only outside a theme folder), and `.env` (credentials, referenced as `${VAR}`). Only `dist/`, PHP files, `theme.json`, `style.css`, and `vendor/` are deployed.

## Key Commands

```bash
stratawp deploy:setup                 # interactive configuration
stratawp deploy production            # deploy (creates pre-deploy snapshot)
stratawp deploy production --dry-run  # preview
stratawp deploy:test production       # connection test
stratawp sync:templates production --all   # FSE template sync via WP-CLI over SSH
stratawp sync:db:pull production      # pull remote DB with URL replacement
stratawp rollback:list                # snapshots
stratawp rollback:diff 1 2
stratawp bake:plan production         # read-only drift report: Site Editor copies vs theme files
stratawp bake production --dry-run    # what bake would write and queue
stratawp bake production              # writes theme files and .stratawp-bake.json, never the site
stratawp bake:clear production        # trashes the queued database copies (mutates the site)
```

## Bake (`packages/cli/src/bake/`)

Bake brings Site Editor edits (templates, parts, Global Styles and the fonts they use) from a site's database into the theme files, then clears the database copies so the files take effect. User docs: [Bake Site Editor edits into the theme](../../../docs/deployment/getting-started.md#bake-site-editor-edits-into-the-theme).

- **Reads** go through `wp eval` (`reader-script.ts`, run by `wp-exec.ts`) over SSH or a local WP-CLI. The reader takes its JSON from between markers because plugins can print notices.
- **Plan** (`plan.ts`, `classify.ts`): each item is in step, bake, clear, conflict or skipped, against the hashes in `.stratawp-bake.json`; with no record yet, it compares the database save date with the file's last commit (first contact).
- **Write** (`prepare.ts`, `write.ts`): portable files (menus inlined, site URLs and the `theme` attribute rewritten), staged in `.stratawp-bake-staging/` and written all or nothing. Global Styles merge into `theme.json` (`merge-styles.ts`), fonts copy to `assets/fonts/` (`fonts.ts`, `font-fetch.ts`).
- **Clear** (`clear.ts`, `clear-script.ts`) is the only part that writes to a site. It re-checks each queued item's hash in PHP right before acting, trashes templates and parts, and resets Global Styles. `deploy` runs the same clear after a successful upload.

Rules: bake itself must never write to a site; every new site write belongs in the clear path behind a confirmation, and must skip items edited since the bake. Fixtures use invented example.com content, never content read from a real site. The MCP `bake_plan` tool reads local environments only.

## Sync System (`packages/sync/`)

- `database/dump.ts` / `restore.ts` — MySQL export/import with automatic pre-restore backup.
- `database/url-replace.ts` — URL replacement that correctly recalculates PHP serialized string lengths. **Any change here needs unit tests against serialized fixtures** — silent corruption is the failure mode.
- `snapshots/manager.ts` — pre-deploy snapshots (theme tar.gz + gzipped SQL) in `.stratawp-snapshots/`.
- `diff/index.ts` — file and SQL dump comparison.

## Modification Guidelines

1. **Lifecycle changes go in `base.ts`**; transport-specific behavior goes in the concrete deployer. Don't duplicate lifecycle logic per transport.
2. **Fail safe.** Any new deploy step must leave the remote in a recoverable state — respect the snapshot/backup flow and never skip the pre-deploy snapshot by default.
3. **Credentials never in code or logs.** Support env-var indirection as the existing config does; redact secrets in verbose output.
4. **FSE template sync** operates on database-stored Site Editor templates via WP-CLI over SSH — file deploys do not cover them, which is why `sync:templates` exists as a separate command. To bring Site Editor edits into the theme files instead, use bake.
