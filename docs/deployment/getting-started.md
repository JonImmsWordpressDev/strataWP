# Getting Started with StrataWP Deployment

> **Beta.** `stratawp deploy`, `rollback`, `sync` and `bake` are new and may change in a minor release. Please [report problems](https://github.com/JonImmsWordpressDev/StrataWP/issues).

StrataWP includes a powerful deployment system that makes it easy to deploy your WordPress themes from local development to production servers.

## Quick Start

### 1. Configure Your Deployment Environment

Run the interactive setup wizard from your theme directory:

```bash
cd /path/to/your-theme
pnpm stratawp deploy:setup
```

The wizard will guide you through:

- Choosing an environment name (production, staging, etc.)
- Selecting deployment type (FTP, SFTP or SSH; Git is not available yet)
- Entering connection details (host, port, username, password)
- Configuring build and database migration settings

### 2. Deploy Your Theme

Once configured, deploy with a single command:

```bash
pnpm stratawp deploy production
```

That's it! StrataWP will:

- Build your theme automatically
- Upload only the necessary files
- Back up the remote theme folder (SSH copies it into `~/.stratawp-backups/<slug>/`, outside the web root, and `stratawp rollback` restores it; SFTP and FTP take no backup, so to go back you redeploy an earlier commit)
- **Flush WordPress cache and OPcache** (SSH deployments)
- **Clean up old backups** automatically
- **Validate the deployment** (file checks, WP health)
- Show you a detailed deployment summary

## Deployment Types

### SFTP (Recommended for Shared Hosting)

SFTP provides secure, encrypted file transfer and is perfect for shared hosting environments like cPanel, Plesk, etc.

**Example Configuration:**

```bash
Environment: production
Type: SFTP
Host: ftp.example.com
Port: 22
Username: your-username
Remote Path: /public_html/wp-content/themes/my-theme
```

### FTP (FTPS by default)

StrataWP connects to FTP servers over TLS (FTPS) unless you turn it off:

- On port 21 (or any port but 990) it uses explicit TLS (`AUTH TLS`).
- On port 990 it uses implicit TLS.
- The server's certificate is verified.

Most hosts support FTPS. Use SFTP when your host offers it.

If a server supports neither FTPS nor SFTP, set `"secure": false` on the environment. `deploy:setup` asks about this. Plain FTP sends your password and files in plain text, and StrataWP warns on every connection.

### SSH host keys (SFTP, SSH/rsync, database pulls)

Every SSH connection checks the server's host key against `~/.ssh/known_hosts`, as OpenSSH does:

- **Known key:** connects.
- **Unknown host:** refused. The error shows the key's SHA256 fingerprint and the `ssh-keyscan` command to trust it. `deploy:setup` shows the fingerprint and offers to trust it for you. Check it against the fingerprint your host publishes first.
- **Changed key:** always refused. This can mean someone is intercepting the connection, or the server was rebuilt. Confirm the new fingerprint with your host, then remove the old entry with `ssh-keygen -R <host>`.

If you have connected to the server with `ssh` or `rsync` before, its key is already in `known_hosts`.

Two optional settings per environment:

```json
{
  "hostKeyChecking": "accept-new",
  "knownHostsPath": "~/.ssh/known_hosts_deploy"
}
```

- `"hostKeyChecking": "accept-new"` records a new host's key on first connect. Changed keys are still refused.
- `"knownHostsPath"` reads a different known_hosts file.

### SSH/rsync (Recommended for VPS/Cloud)

SSH deployment with rsync acceleration. Ideal for VPS and cloud servers with SSH access. Includes post-deploy automation: cache flush, OPcache reset, backup cleanup, validation, and FSE template sync.

**Example Configuration:**

```bash
Environment: production
Type: SSH
Host: ssh.example.com
Port: 22
Username: your-username
Private Key: ~/.ssh/id_rsa
Remote Path: /var/www/html/wp-content/themes/my-theme
```

### Git (Managed WordPress Hosting)

Coming soon. Perfect for WP Engine, Flywheel, and other managed hosts with Git deployment.

## What Gets Deployed

### Included Files ✅

- `dist/` - Built JavaScript and CSS
- `*.php` - All PHP files (functions.php, templates, etc.)
- `theme.json` - Block theme configuration
- `style.css` - Theme stylesheet
- `templates/`, `parts/`, `patterns/` - FSE templates
- `vendor/` - PHP dependencies
- `assets/` - Images and other static assets

### Excluded Files ❌

- `node_modules/` - Node.js dependencies
- `src/` - Source TypeScript/JavaScript files
- `.git/` - Git repository
- `package.json`, `tsconfig.json`, `vite.config.ts` - Build configs
- `.env` files and logs
- Development and IDE files

You can customize what gets deployed using a `.deployignore` file (similar to `.gitignore`).

### Files You Removed Locally

With `"deleteRemoved": true` on an environment, `deploy` deletes from the server the files you removed from the theme since the last successful deploy to that environment (a template or pattern you deleted, an old `dist/` file). `deploy:setup` turns it on for every environment it creates. A config without the key keeps the old behaviour, leaves those files on the server, and `deploy` prints how many were left behind.

What is deleted, and what is not:

- Only files listed in the record of the last successful deploy of this theme folder to this remote (`~/.stratawp/deployments/`). Files that something else put on the server are never touched.
- Only paths inside the environment's `remotePath`. A recorded path with `..`, an absolute path or an empty name is refused.
- Nothing on a first deploy, or with `--fresh`, because there is no record to compare against.
- `deploy --dry-run` lists every file it would delete.

SFTP, FTP and SSH (with or without rsync) delete the same way: one file at a time over the connection, or `rm -f` over SSH.

### Bundling a Theme (`stratawp bundle`)

To get a deployable copy of the theme without a server connection (a zip for a host's theme uploader, a GitHub release asset, or a folder to rsync yourself), run from the theme folder:

```bash
stratawp bundle                 # pnpm build, then copy to bundle/<slug>/
stratawp bundle --zip           # also write bundle/<slug>.zip
stratawp bundle --out release   # output somewhere else
stratawp bundle --no-build      # reuse the dist/ you already built
```

The slug is the `Text Domain` in `style.css` (the folder name when there is none). The bundle holds only what WordPress needs: `style.css`, `theme.json`, root `*.php` files, `screenshot.*`, `readme.txt`, `inc/`, `templates/`, `parts/`, `patterns/`, `styles/`, `assets/`, `languages/`, `dist/` (with `dist/.vite/manifest.json`, without `*.map` files), and `vendor/stratawp/core` (its `src/` and the Composer-free `autoload.php`, which bundle writes itself when the installed core has none: Composer installs of `stratawp/core` v2.5.0 and earlier). When `composer.json` requires `stratawp/core` and `vendor/` has no core yet (a fresh clone), bundle runs `composer install` first. It never includes `src/`, `node_modules/`, tests, build configs or dotfiles. Other Composer packages in `vendor/` are not bundled, and the command warns when it finds any.

Next to the theme folder it writes `bundle-manifest.json`, listing every bundled file with its size and SHA-256, so you can check what shipped. Add `bundle/` to your `.gitignore`.

Production builds no longer write source maps: `@stratawp/vite-plugin` leaves `build.sourcemap` at Vite's default (off). Set `build.sourcemap` in `vite.config.ts` if you want them.

## Environment Variables (Recommended)

For security, store credentials in environment variables rather than config files:

**Create a `.env` file:**

```env
STRATAWP_DEPLOY_PRODUCTION_PASSWORD=your_secure_password
STRATAWP_DEPLOY_LOCAL_URL=http://localhost:8888
STRATAWP_DEPLOY_REMOTE_URL=https://example.com
```

`deploy:setup` always saves a password or SSH key passphrase as a `${VAR_NAME}` reference (for example `${STRATAWP_DEPLOY_PRODUCTION_PASSWORD}`, or `..._PASSPHRASE`) and prints the variables to add to `.env`. What you type at its prompts is only used to test the connection; it is never written to the config file.

**Reference in config using `${VAR_NAME}` syntax:**

```json
{
  "password": "${STRATAWP_DEPLOY_PRODUCTION_PASSWORD}"
}
```

If a referenced variable is not set (or is empty) in the environment or `.env`, `deploy`, `deploy:test`, `rollback` and `sync:templates` stop before connecting, name every unresolved `${VAR}`, and exit 1, instead of sending the reference as the value.

**Important:** Add `.env` to your `.gitignore` to keep credentials out of version control!

## Command Reference

### Setup and Configuration

```bash
# Interactive setup wizard
pnpm stratawp deploy:setup

# List configured environments
pnpm stratawp deploy:list

# Test connection without deploying (exits 1 when the connection fails)
pnpm stratawp deploy:test production
```

### Deployment

```bash
# Deploy to an environment
pnpm stratawp deploy production

# Deploy without building first
pnpm stratawp deploy production --no-build

# Dry run (see what would be deployed)
pnpm stratawp deploy production --dry-run

# Deploy without confirmation prompt
pnpm stratawp deploy production --force

# Full deploy - upload ALL files (ignores manifest, useful when server is out of sync)
pnpm stratawp deploy production --fresh

# Deploy without creating a backup
pnpm stratawp deploy production --no-backup

# Deploy with debug output
pnpm stratawp deploy production --verbose

# Clear the Site Editor copies bake queued, after the upload
pnpm stratawp deploy production --clear-baked
```

### FSE Template Sync

Sync WordPress Full Site Editing templates between local and production databases:

```bash
# Sync all templates
pnpm stratawp sync:templates production --all

# Sync specific template
pnpm stratawp sync:templates production --template=home

# List templates on local and remote
pnpm stratawp sync:templates:list production

# Dry run
pnpm stratawp sync:templates production --all --dry-run
```

## Configuration Files

### Project Configuration

Located at: `.stratawp-deploy.json` (in your theme directory)

`deploy:setup` run in a theme folder (one with a `style.css` that has a `Theme Name` header) saves here, so each theme keeps its own environments. It prints the file it wrote. Scaffolded themes ignore the file in `.gitignore`.

When a theme gets this file for the first time and the global file has environments, `deploy:setup` lists them and offers to copy the ones you pick (with the global `defaults`), because once the project file exists the theme no longer reads the global one.

### Global Configuration

Located at: `~/.stratawp/deploy-config.json`

`deploy:setup` saves here only when it is run outside a theme folder, and says so. A theme with no `.stratawp-deploy.json` still reads this file, so setups made before 3.0.2 keep working. Every theme on the machine without its own project file sees these environments.

Because of that, a command that changes a site refuses to use an environment from this file unless the environment's `remotePath` ends in the theme's folder name (for example `/var/www/wp-content/themes/my-theme` for a theme in a folder called `my-theme`). This covers `deploy`, `rollback`, `sync:templates` and `bake:clear` (and the clear after a deploy). The refusal prints the `remotePath` it would have used and exits 1. Run `stratawp deploy:setup` in the theme folder to give the theme its own project file, or pass `--use-global-config` to use the global environment anyway. Read-only commands (`deploy:list`, `deploy:test`, `bake:plan`, `bake`) are not checked.

### Example Configuration

**SFTP (Shared Hosting):**

```json
{
  "version": "1.0",
  "environments": {
    "production": {
      "type": "sftp",
      "host": "ftp.example.com",
      "port": 22,
      "username": "username",
      "password": "${STRATAWP_DEPLOY_PRODUCTION_PASSWORD}",
      "remotePath": "/public_html/wp-content/themes/my-theme",
      "buildBefore": true,
      "deleteRemoved": true,
      "database": {
        "enabled": true,
        "localUrl": "http://localhost:8888",
        "remoteUrl": "https://example.com"
      }
    }
  }
}
```

**SSH (VPS/Cloud — recommended):**

```json
{
  "version": "1.0",
  "environments": {
    "production": {
      "type": "ssh",
      "host": "ssh.example.com",
      "port": 22,
      "username": "deploy",
      "privateKey": "~/.ssh/id_rsa",
      "passphrase": "${STRATAWP_SSH_PASSPHRASE}",
      "remotePath": "/var/www/html/wp-content/themes/my-theme",
      "buildBefore": true,
      "deleteRemoved": true,
      "backup": {
        "enabled": true,
        "keepLast": 3
      },
      "postDeploy": {
        "clearCache": true,
        "resetOpcache": true,
        "wpCliCommands": []
      },
      "database": {
        "enabled": true,
        "localUrl": "http://localhost:8888",
        "remoteUrl": "https://example.com"
      }
    }
  }
}
```

## Database Sync

StrataWP provides powerful database synchronization between environments.

### Pull Production Database to Local

```bash
# Pull database from production
pnpm stratawp sync:db:pull production

# Options
--tables=wp_posts,wp_postmeta   # Sync specific tables only
--no-url-replace                # Skip automatic URL replacement
--dry-run                       # Preview without making changes
```

### SSH-Based Sync (Recommended)

Most production databases only allow local connections (`127.0.0.1`). StrataWP handles this by SSHing into the server and running `wp db export` remotely.

**Configure in `.stratawp-sync.json`:**

```json
{
  "environments": {
    "local": {
      "name": "local",
      "url": "http://local.test",
      "database": {
        "host": "localhost",
        "user": "root",
        "password": "",
        "database": "wordpress"
      }
    },
    "production": {
      "name": "production",
      "url": "https://example.com",
      "ssh": {
        "host": "ssh.example.com",
        "port": 22,
        "user": "deploy",
        "key": "~/.ssh/id_rsa"
      },
      "wpPath": "/var/www/html",
      "database": {
        "host": "127.0.0.1",
        "user": "prod_user",
        "password": "${STRATAWP_SYNC_PRODUCTION_DB_PASSWORD}",
        "database": "wp_production"
      }
    }
  }
}
```

Any value that is exactly `${VAR}` is read from the environment or from `.env` in the theme directory, as in the deploy config. A sync stops before connecting when a referenced variable is unset, and `stratawp doctor` warns when `.stratawp-sync.json` holds a literal database password or SSH passphrase. Scaffolded themes ship a `.gitignore` that keeps `.env`, `.stratawp-sync.json` and `.stratawp-snapshots/` out of git.

**For encrypted SSH keys:**

```bash
# Set passphrase via environment variable
STRATAWP_SSH_PASSPHRASE="your-passphrase" pnpm stratawp sync:db:pull production

# Or you'll be prompted to enter it
```

### URL Replacement

When syncing, URLs are automatically replaced:

- `https://example.com` → `http://local.test`

This handles PHP serialized strings correctly (recalculates string lengths).

**FSE Template Sync:** If you use the WordPress Site Editor, template customizations are stored in the database. Use `stratawp sync:templates` to deploy them:

```bash
stratawp sync:templates production --all
```

## Deployment Workflow

1. **Develop locally** - Work on your theme with hot reload
2. **Build** - StrataWP builds your theme automatically
3. **Deploy** - Upload to production with one command
4. **Post-deploy** - Cache flush, OPcache reset, backup cleanup (automatic for SSH)
5. **Validate** - File checks, WP health check, HTTP health check (automatic for SSH)
6. **Bake** - Bring Site Editor edits back into the theme and clear the database copies (see [Bake Site Editor edits into the theme](#bake-site-editor-edits-into-the-theme))

## Troubleshooting

### Deploy Commands Not Found

If you get `command not found: stratawp` or `unknown command 'deploy'`, run the CLI through pnpm from the theme folder. Themes have `@stratawp/cli` as a dev dependency, pinned to the version that created them:

```bash
pnpm install
pnpm stratawp --help
```

`pnpm stratawp update --check` shows whether a newer CLI is out.

### Connection Failed

- Verify your host, port, and credentials
- Check if SFTP is enabled on your server
- Try using port 21 for FTP or 22 for SFTP
- **"Host key for … is not in known_hosts"**: see [SSH host keys](#ssh-host-keys-sftp-sshrsync-database-pulls). Confirm the fingerprint, then trust it.
- **"Host key for … does not match"**: the server's key changed. Don't connect until your host confirms the new fingerprint.
- **FTP fails since FTPS became the default**: switch to SFTP if your host offers it. Only as a last resort, set `"secure": false`.
- Contact your hosting provider if issues persist

### Build Failed

- Ensure you have a valid `vite.config.ts` in your theme
- Check that all dependencies are installed (`pnpm install`)
- Verify your build command works: `pnpm build`

### Permission Denied

- Check that your FTP user has write permissions
- Verify the remote path exists
- Some hosts require specific directory permissions

### Files Not Deploying

- Check your `.deployignore` file
- Ensure files exist in your build output (`dist/`)
- Use `--dry-run` to see what would be deployed

### Manifest Out of Sync / Changed Files Not Uploading

StrataWP records what each deploy uploaded in `~/.stratawp/deployments/<environment>--<hash>.json`, where the hash covers the theme folder, deploy type, host, port and remote path. Each theme and server pair therefore has its own record, even when several themes use an environment called `production`. A failed deploy is kept in the history but never becomes the record the next deploy compares against.

If the server changed outside StrataWP (a manual upload, a restore), the record can still disagree with what is on the server, and a deploy may upload fewer files than you expect.

**Solution:** Use the `--fresh` flag to bypass the record and upload all files:

```bash
pnpm stratawp deploy production --fresh
```

This treats all files as new, uploads everything, then saves a new record.

## Bake Site Editor edits into the theme

When someone saves a template, a template part or the site's styles in the Site Editor, WordPress stores a copy in the database, and that copy overrides the theme file. Two problems follow:

- **Edits never reach git.** A client's changes on production exist only in the production database.
- **Deployed fixes stay invisible.** While a Site Editor copy of `single` exists, the site renders it and ignores the `templates/single.html` you deploy.

Bake solves both. `bake:plan` shows where the site and the theme differ, `bake` writes the edits you want to keep into the theme files, and `bake:clear` (or `deploy`) removes the database copies so the files take effect. Run every bake command from the theme directory, never from the monorepo root.

### Step by step

```bash
# 1. See what differs. Read-only.
stratawp bake:plan production

# 2. Preview, then bake. Writes theme files only, never the site.
stratawp bake production --dry-run
stratawp bake production

# 3. Review and commit what bake wrote.
git status
git diff
git add templates/ parts/ theme.json .stratawp-bake.json   # and assets/fonts/ if fonts were copied
git commit -m "Bake Site Editor edits"

# 4. Remove the database copies so the files take effect.
stratawp bake:clear production --dry-run
stratawp bake:clear production

# 5. Commit the updated manifest, then confirm nothing differs.
git add .stratawp-bake.json && git commit -m "Record cleared Site Editor copies"
stratawp bake:plan production      # ends with "Drift: 0 item(s) differ from the theme."
```

For step 4, choose how the copies are removed:

- **`bake:clear`** only clears. Use it when the server already has the theme files you just committed, for example when the only change was keeping your own files.
- **`stratawp deploy production --clear-baked`** uploads the theme first and clears after a successful upload and validation. Use it when bake wrote new or changed files, so the server has them before the copies go.

### Reading the plan

Each line names a theme file, why it differs, and what bake proposes:

```
templates/archive.html  database copy is older than the file commit  → clear (suggested, first contact: database 2026-08-09, file 2026-11-10)
templates/page.html     database copy is newer than the file commit  → bake (suggested, first contact: database 2026-08-09, file 2026-06-28)
parts/sidebar.html      new in the Site Editor                       → bake (suggested, first contact: database 2026-02-02, file no commit date)
    ⚑ uploads URL /wp-content/uploads/2025/07/logo.webp (line 4)
```

- **→ bake** writes the Site Editor copy into the file. **→ clear** keeps the file and queues the database copy for removal. **→ CONFLICT** means both sides changed, and you choose. **→ skip** repeats an earlier skip. Items with nothing to do are counted as "in step".
- **In step, but the site uses its own copy** lists the templates, parts and Global Styles that match the theme and still have a database copy. Nothing differs, but later edits to the file will not show until the copy is cleared. A line says "queued for clearing" when `bake` has queued the copy already; otherwise run `bake`, which asks to queue it and leaves the file alone. Synced patterns are not listed, because they do not override a pattern file.
- **database copy is back since it was cleared → CONFLICT** means you kept the file and cleared this copy, and the same copy is on the site again (the edit was made again, or the copy was restored from the trash). Choose again.
- **Suggested, first contact** means bake has no record of this item yet, so it suggests whichever is newer: the Site Editor save or the file's last git commit. Check these before accepting them. An accidental Site Editor save can be newer than a file you simply haven't needed to change, and baking it would replace your design. Answering no skips the item and leaves the database copy in place. To keep your file and still remove the database copy, let bake write the file, restore yours with `git checkout -- <file>`, and run `bake` again: the item becomes "file changed since last bake → clear".
- After the first bake, the manifest records what each side looked like, so the reasons become "database changed since last bake", "file changed since last bake" or "both changed since last bake".
- **⚑ flags** are values that tie the baked file to this one site, such as an uploads URL. They are written as they are and listed under "Open flags" until they are gone from the theme.
- Copies saved for other themes are listed and ignored.
- Synced patterns are planned like templates, as `patterns/<slug>.php` (see "Synced patterns" below). One that bake can't write safely is listed as "not baked", with the reason, and so is every unsynced pattern.

`bake:plan` takes `--only templates,parts,patterns,styles` to limit the kinds, `--json` for machine-readable output and `--theme <slug>` when the theme folder's name is not the theme slug on the site. It exits 1 only on an error, never because something differs.

### Baking into the theme files

`stratawp bake <environment>` pulls Site Editor edits of templates, template parts, synced patterns and Global Styles into the theme's `templates/`, `parts/`, `patterns/` and `theme.json`, together with the fonts they use. It reads the site and never writes to it. For each item it asks whether to bake the database copy into the file, clear the database copy, or skip it; baked files are made portable (menus inlined, site URLs and the `theme` attribute rewritten) and new files are registered in `theme.json`. A `.stratawp-bake.json` manifest records what was baked, so a second run finds everything in step and writes nothing. Database copies that were baked or cleared are only queued in the manifest; they are removed from the site by `bake:clear` or by `deploy` (see below), not by `bake`.

```bash
stratawp bake local [--only templates,parts,patterns,styles] [--dry-run] [--yes-to-safe] [--accept-suggested] [--force] [--theme slug]
```

- `--dry-run` prints what would be written, registered and queued, and writes nothing.
- `--yes-to-safe` applies items where only one side changed since the last bake without asking. It also queues the database copies of in-step templates, parts and Global Styles for clearing. Without it and without a TTY they are left alone, which is not an error.
- `--accept-suggested` accepts first-contact suggestions without asking. Conflicts always need a decision.
- Interactively, non-conflict items get a yes/no question; only conflicts offer database / file / skip / show both. Without a TTY, conflicts, safe items without `--yes-to-safe` and suggestions without `--accept-suggested` are left unresolved (exit code 1).
- A theme without `theme.json` still gets the baked file, but bake never creates `theme.json`; it prints the `templateParts` or `customTemplates` entry to add by hand.
- `--force` writes even when a target file has uncommitted git changes. Without it, bake refuses and lists the files.
- Global Styles are baked into `theme.json`, which must already exist with `"version": 3`; bake never creates it, and without it the styles item is refused with the reason. Only the `settings` and `styles` values are rewritten; the rest of the file, its indentation and its line endings stay as they are.
- Fonts are baked with whatever uses them, so `--only fonts` is rejected: use `--only styles`, `templates`, `parts` or `patterns`. Only local font files are written. Font Library files are copied from the site into `assets/fonts/` and referenced as `file:./assets/fonts/<file>`; hosted fonts are downloaded over https (5 MiB a file, 25 MiB a run, `woff2`, `woff`, `ttf` or `otf` only; the run limit covers site files too). Font sources in `theme.json` never carry a remote URL. A source that already points at a font file in the theme, such as a style variation's `assets/fonts/<name>/` subfolder, is kept as it is.
- Other URLs in the Global Styles record, such as a background image or a `url()` or `@import` in custom CSS, are flagged, not rewritten: they go into `theme.json` as they are, and the next `bake:plan` lists them under "Open flags" until they are gone from `theme.json`.
- A font that cannot be copied (a failed download, a missing file, a file that already exists in the theme with different bytes) is flagged and its family is left out of `theme.json`; the flag says the styles still reference it. The next `bake:plan` lists the font under "Fonts to copy" again until it is copied or no longer used. Flags never change the exit code or stop the bake.
- Parts of the Global Styles record that `theme.json` cannot hold, such as changes to WordPress default presets, are reported and not baked. Installed fonts that nothing uses are listed and not copied.
- `--dry-run` fetches no font; it lists each font copy and where it comes from (site file or URL), the `theme.json` top-level keys it would change, the reported items and the unused fonts.

Bake writes all files or none, then runs the theme review and prints findings for the files it wrote.

### Synced patterns

A synced pattern (`wp_block`) is baked into `patterns/<slug>.php`. The file has this header, then the pattern's blocks, made portable like a template:

```php
<?php
/**
 * Title: Call to action
 * Slug: my-theme/call-to-action
 * Baked from: wp_block 41
 */
?>
```

- The slug's namespace is the theme's `Text Domain` from `style.css`, or the theme slug if there is none. Theme review expects that namespace.
- Only the blocks after the header are compared with the Site Editor copy, so a header edit (a new title, say) is not a change.
- In each template, part and pattern a bake writes, `<!-- wp:block {"ref":41} /-->` becomes `<!-- wp:pattern {"slug":"my-theme/call-to-action"} /-->`. This happens when pattern 41 is baked or kept in the same run, or its file is already in step. A ref that carries pattern overrides is kept and flagged, because a `wp:pattern` block can't carry them.
- After that swap, editing the pattern in one place no longer updates every template that uses it. The theme file is the one copy. Edit it, and every template showing the pattern picks up the change.
- Not baked, with the reason:
  - a slug that is not a plain slug;
  - a `patterns/<slug>.php` that bake didn't write (no `Baked from: wp_block <id>` header for this pattern);
  - a slug another file in `patterns/` already registers;
  - content that holds `<?`, which PHP would run in a pattern file.
- Unsynced patterns are ordinary inserter patterns, and bake never writes them. `bake:plan` lists each one as not baked, whatever `--only` selects, in the text and JSON output and in the MCP `bake_plan` tool: `pattern "Pricing" → not baked: unsynced pattern: copy it into patterns/ by hand, or make it synced`. To keep one in the theme, copy its blocks into a file in `patterns/` yourself, or make it synced in the Site Editor so the next bake writes it. Pattern categories are not written.

### Clearing the database copies

A baked file only takes effect once the database copy is gone, because the Site Editor copy overrides the theme file. Clearing removes the copies `bake` queued in `.stratawp-bake.json`:

```bash
stratawp bake:clear production [--yes] [--dry-run] [--verbose] [--theme slug]
pnpm stratawp deploy production --clear-baked
```

- `bake:clear` asks first. Without a terminal it needs `--yes`; otherwise it lists what is waiting and exits 1.
- `deploy` clears after a successful upload and validation. It asks in a terminal, and `--clear-baked` confirms without asking. `deploy --force` doesn't confirm the clear: it only skips the upload confirmation, so in a terminal the clear still asks. Without a terminal and without `--clear-baked`, deploy clears nothing and reports how many copies are waiting. An FTP environment skips clearing with a note.
- `--dry-run` lists what would be cleared and changes nothing. On `deploy` it reads the site to build that list, so it can wait for the read timeout if the host is slow or unreachable.
- Templates, parts and synced patterns are moved to the trash, and Global Styles is reset the way "Reset styles" does. To undo the reset, pick the earlier version in the Site Editor's Styles revisions (the reset is saved as a revision). `--verbose` also prints an equivalent one-line JSON backup of the old Global Styles record; it is never written to a file.
- To restore a template, part or synced pattern: `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'` (leaving the trash restores the post's original slug, and WordPress untrashes to draft, so the publish step restores the published status). List trashed ones with `wp post list --post_type=wp_template,wp_template_part,wp_block --post_status=trash`. If you restore a template that used a synced pattern, restore the pattern too: its database copy still refers to the pattern by ID. If `EMPTY_TRASH_DAYS` is 0 the trash is disabled, so templates, parts and patterns are not cleared and are reported as failed.
- Synced patterns are cleared after the templates and parts that used them. Right before trashing one, the site checks again that nothing outside the trash still uses it. It then drops WordPress's cache of the theme's pattern files, so the new `patterns/` file is registered at once.
- Skipped and left in the queue: items edited on the site since the bake; items whose inlined menu was edited since it was inlined (`bake:plan` keeps listing the menu while the item is queued; run `bake` first: an unchanged file is refreshed, and a file you changed since the bake is a conflict, where database re-inlines the menu and file keeps your links); Global Styles while `theme.json` doesn't hold all of the record yet (a font that failed to copy, a value missing from `theme.json`, or WordPress default presets, which `theme.json` cannot hold); items with no theme file; synced patterns that anything else on the site still uses, such as a page, or a template that is not cleared in the same run (trashing the pattern would break that use, so the reason names each use: replace the uses, or run `bake` and skip the pattern to keep it); and templates, parts and patterns whose file changed since the bake (compared with the hash `bake` recorded in `.stratawp-bake.json`, ignoring line endings and trailing spaces), because the file may no longer hold the site's edit. Run `bake` again: it lists the item as a file change, and keeping the file records its new hash. Global Styles are checked by what `theme.json` holds instead, so adding to `theme.json` after a styles bake doesn't hold the reset back. An item `.stratawp-bake.json` has no file hash for is cleared as before.
- After a `deploy` clear that cleared something, the WordPress cache is flushed again (SSH environments, unless `postDeploy.clearCache` is false). After `bake:clear`, flush any page cache yourself.
- `deploy` uses the theme folder's name as the theme slug (there is no `--theme` on deploy). If none of the queued items are found on the site, nothing is dropped, `bake:clear` exits 1, and the warning suggests checking `--theme` and the environment and lists the keys to remove from `environments.<env>.pendingClear` by hand if they really are gone.
- If the manifest cannot be written after a clear, the cleared items are still printed with the keys to remove from `pendingClear` by hand.
- Commit `.stratawp-bake.json` after clearing.

### Local environments

Bake reads `ssh` environments over SSH with the site's WP-CLI. An environment can also be `type: "local"`, which bake reads through a local WP-CLI; `stratawp deploy` refuses it.

```json
{
  "environments": {
    "local": { "type": "local", "wpCli": "wp", "wpPath": "/path/to/wordpress" }
  }
}
```

- `wpCli` is the command, split on whitespace (for example `wp` or `npx wp-env run cli wp`).
- `wpPath` is optional and is passed as `--path`.

Then use its name like any other environment:

```bash
stratawp bake:plan local [--only templates,parts,patterns,styles] [--json] [--theme slug]
```

### Show Site Editor drift on pull requests

Edits made in a site's Site Editor can sit un-baked while the theme moves on. The reusable `bake-drift.yml` workflow runs `stratawp bake:plan <environment> --json` against an environment on every pull request and posts one comment (updated on later pushes) with each template, part and Global Styles item that differs: needs bake, needs clear, skipped or conflict, plus the in-step count. It is read-only, like `bake:plan`: it never writes to the site or the repository.

In the theme repository, add `.github/workflows/bake-drift.yml`:

```yaml
name: Bake drift
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  drift:
    uses: JonImmsWordpressDev/strataWP/.github/workflows/bake-drift.yml@main
    with:
      environment: production
      theme: my-theme # the theme slug on the site; defaults to the folder name
      # theme-dir: wp-content/themes/my-theme   # when the theme is not the repository root
      # fail-on-conflict: true                  # fail the check when an item changed on both sides
      # cli-version: latest
    secrets:
      ssh-private-key: ${{ secrets.STRATAWP_SSH_KEY }}
      ssh-known-hosts: ${{ secrets.STRATAWP_KNOWN_HOSTS }}
      dotenv: ${{ secrets.STRATAWP_DOTENV }}
      # deploy-config: ${{ secrets.STRATAWP_DEPLOY_CONFIG }}
```

Credentials come from repository secrets:

- `ssh-private-key` is written to a file whose path is in `STRATAWP_BAKE_SSH_KEY`, so point the environment at it with `"privateKey": "${STRATAWP_BAKE_SSH_KEY}"`. Use a key that can only run WP-CLI reads if you can.
- `ssh-known-hosts` holds the server's `known_hosts` lines (`ssh-keyscan -p <port> <host>`). Host keys are checked, so without it the connection fails unless the environment sets `"hostKeyChecking": "accept-new"`.
- `dotenv` is appended to the theme's `.env`, which fills the `${VAR}` values in the deploy config (host, username, passphrase and so on).
- `deploy-config` is the whole `~/.stratawp/deploy-config.json`, for repositories that do not commit `.stratawp-deploy.json`.

The job outputs `drift` and `conflicts` counts and also writes the comment to the run summary. Pull requests from forks get no secrets, so the job cannot reach the site there. The comment needs `@stratawp/cli` with `formatPlanComment` (exported from `@stratawp/cli/bake`), so pin `cli-version` to that release or later.

## Next Steps

- [Advanced deployment](./ADVANCED-DEPLOYMENT.md): SSH keys, FSE template sync and plugin deployment
- [Configuration files](#configuration-files) and [environment variables](#environment-variables-recommended) on this page
- [Bake Site Editor edits into the theme](#bake-site-editor-edits-into-the-theme) once clients edit the live site

## Need Help?

- [GitHub Issues](https://github.com/JonImmsWordpressDev/strataWP/issues)
- [Documentation](https://github.com/JonImmsWordpressDev/strataWP)
