# Getting Started with StrataWP Deployment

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
- Selecting deployment type (FTP, SFTP, SSH, or Git)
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
- Create a backup on the remote server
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

### FTP (Basic File Transfer)

Standard FTP is less secure but widely supported. Use SFTP when possible.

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

## Environment Variables (Recommended)

For security, store credentials in environment variables rather than config files:

**Create a `.env` file:**

```env
STRATAWP_DEPLOY_PROD_PASSWORD=your_secure_password
STRATAWP_DEPLOY_LOCAL_URL=http://localhost:8888
STRATAWP_DEPLOY_REMOTE_URL=https://example.com
```

**Reference in config using `${VAR_NAME}` syntax:**

```json
{
  "password": "${STRATAWP_DEPLOY_PROD_PASSWORD}"
}
```

**Important:** Add `.env` to your `.gitignore` to keep credentials out of version control!

## Command Reference

### Setup and Configuration

```bash
# Interactive setup wizard
pnpm stratawp deploy:setup

# List configured environments
pnpm stratawp deploy:list

# Test connection without deploying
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

### Global Configuration

Located at: `~/.stratawp/deploy-config.json`

Contains all your deployment environments and can be shared across projects.

### Project-Specific Configuration

Located at: `.stratawp-deploy.json` (in your theme directory)

Overrides global configuration for project-specific settings.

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
      "password": "${STRATAWP_DEPLOY_PROD_PASSWORD}",
      "remotePath": "/public_html/wp-content/themes/my-theme",
      "buildBefore": true,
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
      "backup": {
        "enabled": true,
        "keepLast": 1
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
        "password": "prod_pass",
        "database": "wp_production"
      }
    }
  }
}
```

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
6. **Template sync** - Sync Site Editor templates if needed

## Troubleshooting

### Deploy Commands Not Found

If you get an error like `unknown command 'deploy'`, the CLI needs to be updated:

```bash
# From the StrataWP repository root
cd packages/cli

# Build the updated CLI
pnpm build

# Install globally
npm install -g .

# Verify deploy commands are now available
stratawp --help
```

**Why this happens:** After pulling the latest code from the repository, your globally installed `stratawp` command still points to the old build. You need to rebuild and reinstall to use new features.

### Connection Failed

- Verify your host, port, and credentials
- Check if SFTP is enabled on your server
- Try using port 21 for FTP or 22 for SFTP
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

StrataWP tracks deployments using a manifest file (`~/.stratawp/deployments/{environment}.json`). If the manifest gets out of sync with what's actually on the server (e.g., a failed upload that was marked successful, or manual server changes), you may see "0 files deployed" even though files have changed.

**Solution:** Use the `--fresh` flag to bypass the manifest and upload all files:

```bash
pnpm stratawp deploy production --fresh
```

This treats all files as new and uploads everything, then saves a fresh manifest.

**Alternative:** Manually delete the manifest file:

```bash
rm ~/.stratawp/deployments/production.json
```

## Local environments (for bake)

An environment can be `type: "local"`. It is for `stratawp bake:plan` and `stratawp bake`, which read a local site through WP-CLI; `stratawp deploy` refuses it.

```json
{
  "environments": {
    "local": { "type": "local", "wpCli": "wp", "wpPath": "/path/to/wordpress" }
  }
}
```

- `wpCli` is the command, split on whitespace (for example `wp` or `npx wp-env run cli wp`).
- `wpPath` is optional and is passed as `--path`.

Run it from the theme directory (never the monorepo root). It is read-only:

```bash
stratawp bake:plan local [--only templates,parts,styles] [--json] [--theme slug]
```

### Baking into the theme files

`stratawp bake <environment>` pulls Site Editor edits of templates, template parts and Global Styles into the theme's `templates/`, `parts/` and `theme.json`, together with the fonts they use. It reads the site and never writes to it. For each item it asks whether to bake the database copy into the file, clear the database copy, or skip it; baked files are made portable (menus inlined, site URLs and the `theme` attribute rewritten) and new files are registered in `theme.json`. A `.stratawp-bake.json` manifest records what was baked, so a second run finds everything in step and writes nothing. Database copies that were baked or cleared are only queued in the manifest; they are removed from the site by `bake:clear` or by `deploy` (see below), not by `bake`.

```bash
stratawp bake local [--only templates,parts,styles] [--dry-run] [--yes-to-safe] [--accept-suggested] [--force] [--theme slug]
```

- `--dry-run` prints what would be written, registered and queued, and writes nothing.
- `--yes-to-safe` applies items where only one side changed since the last bake without asking.
- `--accept-suggested` accepts first-contact suggestions without asking. Conflicts always need a decision.
- Interactively, non-conflict items get a yes/no question; only conflicts offer database / file / skip / show both. Without a TTY, conflicts, safe items without `--yes-to-safe` and suggestions without `--accept-suggested` are left unresolved (exit code 1).
- A theme without `theme.json` still gets the baked file, but bake never creates `theme.json`; it prints the `templateParts` or `customTemplates` entry to add by hand.
- `--force` writes even when a target file has uncommitted git changes. Without it, bake refuses and lists the files.
- Global Styles are baked into `theme.json`, which must already exist with `"version": 3`; bake never creates it, and without it the styles item is refused with the reason. Only the `settings` and `styles` values are rewritten; the rest of the file, its indentation and its line endings stay as they are.
- Fonts are baked with whatever uses them, so `--only fonts` is rejected: use `--only styles`, `templates` or `parts`. Only local font files are written. Font Library files are copied from the site into `assets/fonts/` and referenced as `file:./assets/fonts/<file>`; hosted fonts are downloaded over https (5 MiB a file, 25 MiB a run, `woff2`, `woff`, `ttf` or `otf` only; the run limit covers site files too). Font sources in `theme.json` never carry a remote URL. A source that already points at a font file in the theme, such as a style variation's `assets/fonts/<name>/` subfolder, is kept as it is.
- Other URLs in the Global Styles record, such as a background image or a `url()` or `@import` in custom CSS, are flagged, not rewritten: they go into `theme.json` as they are, and the next `bake:plan` lists them under "Open flags" until they are gone from `theme.json`.
- A font that cannot be copied (a failed download, a missing file, a file that already exists in the theme with different bytes) is flagged and its family is left out of `theme.json`; the flag says the styles still reference it. The next `bake:plan` lists the font under "Fonts to copy" again until it is copied or no longer used. Flags never change the exit code or stop the bake.
- Parts of the Global Styles record that `theme.json` cannot hold, such as changes to WordPress default presets, are reported and not baked. Installed fonts that nothing uses are listed and not copied.
- `--dry-run` fetches no font; it lists each font copy and where it comes from (site file or URL), the `theme.json` top-level keys it would change, the reported items and the unused fonts.

Bake writes all files or none, then runs the theme review and prints findings for the files it wrote.

### Clearing the database copies

A baked file only takes effect once the database copy is gone, because the Site Editor copy overrides the theme file. Clearing removes the copies `bake` queued in `.stratawp-bake.json`:

```bash
stratawp bake:clear production [--yes] [--dry-run] [--verbose] [--theme slug]
stratawp deploy production --clear-baked
```

- `bake:clear` asks first. Without a terminal it needs `--yes`; otherwise it lists what is waiting and exits 1.
- `deploy` clears after a successful upload and validation. It asks in a terminal, and `--clear-baked` confirms without asking. `deploy --force` doesn't confirm the clear: it only skips the upload confirmation, so in a terminal the clear still asks. Without a terminal and without `--clear-baked`, deploy clears nothing and reports how many copies are waiting. An FTP environment skips clearing with a note.
- `--dry-run` lists what would be cleared and changes nothing. On `deploy` it reads the site to build that list, so it can wait for the read timeout if the host is slow or unreachable.
- Templates and parts are moved to the trash, and Global Styles is reset the way "Reset styles" does. To undo the reset, pick the earlier version in the Site Editor's Styles revisions (the reset is saved as a revision). `--verbose` also prints an equivalent one-line JSON backup of the old Global Styles record; it is never written to a file.
- To restore a template or part: `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'` (leaving the trash restores the post's original slug, and WordPress untrashes to draft, so the publish step restores the published status). List trashed ones with `wp post list --post_type=wp_template,wp_template_part --post_status=trash`. If `EMPTY_TRASH_DAYS` is 0 the trash is disabled, so templates and parts are not cleared and are reported as failed.
- Skipped and left in the queue: items edited on the site since the bake; items whose inlined menu was edited since it was inlined (`bake:plan` keeps listing the menu while the item is queued; run `bake` first: an unchanged file is refreshed, and a file you changed since the bake is a conflict, where database re-inlines the menu and file keeps your links); Global Styles while `theme.json` doesn't hold all of the record yet (a font that failed to copy, a value missing from `theme.json`, or WordPress default presets, which `theme.json` cannot hold); and items with no theme file.
- After a `deploy` clear that cleared something, the WordPress cache is flushed again (SSH environments, unless `postDeploy.clearCache` is false). After `bake:clear`, flush any page cache yourself.
- `deploy` uses the theme folder's name as the theme slug (there is no `--theme` on deploy). If none of the queued items are found on the site, nothing is dropped, `bake:clear` exits 1, and the warning suggests checking `--theme` and the environment and lists the keys to remove from `environments.<env>.pendingClear` by hand if they really are gone.
- If the manifest cannot be written after a clear, the cleared items are still printed with the keys to remove from `pendingClear` by hand.
- Commit `.stratawp-bake.json` after clearing.

The whole workflow:

```bash
stratawp bake:plan production      # see what differs
stratawp bake production           # pull edits into theme files
git add -A && git commit           # commit the baked files
stratawp deploy production         # uploads, then clears (asks, or --clear-baked)
git add .stratawp-bake.json && git commit   # commit the updated manifest
```

## Next Steps

- Learn about [deployment configuration](./configuration.md)
- Set up [GitHub Actions for CI/CD](./github-actions.md)
- Read about [shared hosting specifics](./hosting-providers/shared-hosting.md)

## Need Help?

- [GitHub Issues](https://github.com/JonImmsWordpressDev/strataWP/issues)
- [Documentation](https://github.com/JonImmsWordpressDev/strataWP)
