---
title: Building and deploying
description: Build a StrataWP theme for production, make an upload-ready zip, add critical CSS, deploy over SSH, SFTP or FTP, and roll back if you need to.
group: Ship it
order: 4
---

This page covers getting your theme onto a live site. There are two ways:

- **The simple way:** `stratawp bundle` makes a clean copy (or zip) of the theme. You upload it however you like: the WordPress theme uploader, rsync or your own CI.
- **The built-in way (beta):** `stratawp deploy` uploads the theme over SSH, SFTP or FTP. Over SSH it also takes backups and can roll back.

Start with the simple way. Move to `stratawp deploy` if you want incremental uploads, server backups and rollback.

## Build

```bash
pnpm build
```

This compiles your scripts, styles and blocks into `dist/`. You should see `✓ built in …` and `✓ Compiled 2 block(s) into dist/blocks`.

Never edit `dist/`. It is rebuilt each time, and old hashed files are removed.

## Critical CSS (optional)

Critical CSS is the part of your stylesheet a page needs to draw. StrataWP can put it in the page itself and load the rest without blocking, so the page appears sooner.

You need a running site that has this theme active and built. Stop `pnpm dev` first, so the site uses the built files. Then:

```bash
pnpm build
pnpm stratawp critical --url http://my-site.local/ --url http://my-site.local/blog/
```

It fetches each page, keeps the rules those pages use, and writes `dist/critical/critical.css`. You should see one line per page with its size, then the total and the file name. Pass the pages people land on most.

- The basic template uses the file as soon as it exists. In advanced and store, add `use StrataWP\Components\CriticalCss;` and `new CriticalCss(),` to `functions.php`.
- A later build does not update the file. Run `critical` again after each build that changes your CSS or templates.
- `bundle` runs its own build and then includes the file. To ship exactly what you just made, use `pnpm stratawp bundle --no-build --zip`.
- To stop using it, delete `dist/critical/critical.css`.

## Bundle: a clean copy of the theme

The theme folder holds a lot that a server does not need: `node_modules/`, `src/`, tests and config files. `stratawp bundle` builds the theme and copies only what WordPress needs.

**Step 1. Set the version.** Update `Version:` in `style.css`, for example `Version: 1.1.0`.

**Step 2. Make the bundle.**

```bash
pnpm stratawp bundle --zip
```

You should see:

```text
✔ Build complete
✓ 197 files (805.0 KB)
  Theme:    bundle/my-theme
  Manifest: bundle/bundle-manifest.json
  Zip:      bundle/my-theme.zip
```

**What is in it:** `style.css`, `theme.json`, the root PHP files, `screenshot.png`, `readme.txt`, `inc/`, `templates/`, `parts/`, `patterns/`, `styles/`, `assets/`, `languages/`, `dist/` (without source maps) and `vendor/stratawp/core`.

**What is not:** `src/`, `node_modules/`, tests, build configs, dotfiles and secrets.

`bundle-manifest.json` lists every file with its size and SHA-256, so you can check what shipped. The `bundle/` folder is already in the theme's `.gitignore`.

If `composer.json` requires StrataWP core and `vendor/` does not have it, `bundle` runs `composer install` first. It does not include other Composer packages, and warns when it finds any. The minimal template has no StrataWP core, so its bundle has no `vendor/` folder.

If your design tokens fail the colour contrast check, `bundle` stops before building. See [Developing](./developing.md#design-tokens-and-themejson).

### Upload the zip in WordPress

1. In the live site's admin, go to **Appearance → Themes → Add New Theme → Upload Theme**.
2. Choose `bundle/my-theme.zip` and click **Install Now**.
3. If the theme is already installed, WordPress offers to replace it. Accept.

### Copy the folder with rsync

```bash
rsync -avz --delete bundle/my-theme/ user@example.com:/var/www/html/wp-content/themes/my-theme/
```

`--delete` removes files on the server that are no longer in the theme. Keep the trailing slashes.

### Deploy from GitHub Actions

This job bundles the theme on every push to `main` and copies it with rsync. Add `SSH_PRIVATE_KEY` and `SSH_KNOWN_HOSTS` (the output of `ssh-keyscan example.com`) as repository secrets.

```yaml
name: Deploy theme
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 12
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm stratawp bundle
      - name: Upload with rsync
        env:
          SSH_PRIVATE_KEY: ${{ secrets.SSH_PRIVATE_KEY }}
          SSH_KNOWN_HOSTS: ${{ secrets.SSH_KNOWN_HOSTS }}
        run: |
          mkdir -p ~/.ssh
          echo "$SSH_PRIVATE_KEY" > ~/.ssh/id_deploy && chmod 600 ~/.ssh/id_deploy
          echo "$SSH_KNOWN_HOSTS" > ~/.ssh/known_hosts
          rsync -az --delete -e "ssh -i ~/.ssh/id_deploy" \
            bundle/my-theme/ user@example.com:/var/www/html/wp-content/themes/my-theme/
```

## Deploy with `stratawp deploy`

> **Beta.** The `deploy` and `rollback` commands are new and may change. The first time you run one in a theme, it says so once. Please [report problems](https://github.com/JonImmsWordpressDev/strataWP/issues).

`stratawp deploy` builds the theme, uploads only the files that changed since the last deploy, and checks the result.

| Type                 | Use it for                             | Backups and rollback                                                                     |
| -------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------- |
| **SSH** (with rsync) | A VPS or cloud server you can SSH into | Yes. Also flushes the WordPress cache and OPcache, and checks the site after the upload. |
| **SFTP**             | Shared hosting with SFTP               | No backup. To go back, deploy an earlier commit.                                         |
| **FTP**              | Hosts with nothing better              | No backup. Uses TLS (FTPS) unless you turn it off.                                       |

### Step 1. Set up an environment

An **environment** is a named server, such as `production` or `staging`.

```bash
pnpm stratawp deploy:setup
```

It asks for the environment name, the type, the host and port, your login, and the theme's folder on the server (for example `/var/www/html/wp-content/themes/my-theme`). For SSH it also asks where to keep backups. Then it tests the connection and saves the environment.

Your password is never saved in the config. The one you type is used only to test the connection. The config holds a reference such as `${STRATAWP_DEPLOY_PRODUCTION_PASSWORD}`, and you put the real value in `.env` in your theme folder:

```text
STRATAWP_DEPLOY_PRODUCTION_PASSWORD=your-password
```

For an SSH key with a passphrase, the name ends in `_PASSPHRASE`. If a variable is not set, the command stops before it connects and names it. `.env` is in the theme's `.gitignore`. For SSH, a key file is better than a password.

When you first connect to a server, StrataWP checks its SSH host key against `~/.ssh/known_hosts`, like `ssh` does. `deploy:setup` shows the key's fingerprint and offers to trust it. Compare it with the fingerprint your host publishes before you say yes.

### Step 2. Test the connection

```bash
pnpm stratawp deploy:test production
```

It exits with code 1 when the connection fails, so you can use it in scripts.

### Step 3. Preview, then deploy

```bash
pnpm stratawp deploy production --dry-run
pnpm stratawp deploy production
```

The deploy prints the environment, host and **remote path**, then asks `Ready to deploy to production?`. Check the remote path before you answer.

### Files you deleted

`deploy:setup` writes `"deleteRemoved": true`. With it, a deploy also deletes from the server the files you removed from the theme since the last successful deploy. It only deletes files that an earlier deploy uploaded. `--dry-run` lists them first. Nothing is deleted on a first deploy, or with `--fresh`.

An environment made with an older version does not have this setting. Its removed files stay on the server, and each deploy says how many. Add `"deleteRemoved": true` to the environment to turn it on.

### Where settings and state live

| File                                 | What it holds                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `.stratawp-deploy.json` in the theme | The environments `deploy:setup` saves when you run it in a theme folder. Written readable by you only.       |
| `~/.stratawp/deploy-config.json`     | The older, global config shared by every theme. Read only when the theme has no `.stratawp-deploy.json`.     |
| `.env` in the theme                  | Passwords and other values the config references as `${NAME}`                                                |
| `~/.stratawp/deployments/`           | What each deploy uploaded, kept per theme folder and server. This is how the next deploy knows what changed. |

**Working on more than one theme?** Run `deploy:setup` in each theme folder: each theme gets its own `.stratawp-deploy.json`, so two themes can both have a `production` environment with different servers. The first time it creates a theme's file, `deploy:setup` lists the environments in the old global file and offers to copy the ones you pick.

If a theme has no config of its own, `deploy`, `rollback`, `sync:templates` and `bake:clear` refuse a global environment whose remote path does not end in this theme's folder name. It may belong to another theme. Run `deploy:setup` in the theme, or add `--use-global-config` if the path is right.

### What never gets uploaded

Whatever your include and ignore patterns say, these are refused at any depth: `.env` files, StrataWP's config and state files (`.stratawp-*.json`), `.stratawp-snapshots/`, `.stratawp-backups/`, SQL dumps and `auth.json`. So are the files an AI agent works with: `.ai/`, `.aiignore`, `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `GEMINI.md`, `.mcp.json`, `.claude/`, `.cursor/`, `.windsurf/`, `copilot-instructions.md`, `HANDOFF.md`, `.wp-env.json`, `.wp-env.override.json` and `.stratawp/`. `stratawp bundle` leaves them out too.

To skip more files, list them in `.deployignore` in the theme folder. Write one pattern per line, such as `docs/` or `patterns/*-dark.php`. Lines that start with `#` are comments.

### Useful flags

| Flag                  | What it does                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `--dry-run`           | Show what would be uploaded, change nothing                                                                             |
| `--force`             | Do not ask for confirmation                                                                                             |
| `--fresh`             | Upload every file, not just the changed ones. Use it when the server was changed by hand.                               |
| `--no-build`          | Skip the build and use the current `dist/`                                                                              |
| `--no-backup`         | Skip the backup                                                                                                         |
| `--verbose`           | Print debug output                                                                                                      |
| `--use-global-config` | Use a global environment whose remote path does not match this theme's folder name                                      |
| `--clear-baked`       | After the upload, clear the Site Editor copies that bake queued. See [Site Editor and Bake](./site-editor-and-bake.md). |

## Roll back

**SSH environments.** Before each deploy, the server keeps a copy of the theme folder in `~/.stratawp-backups/<theme>/`, outside the web root. It keeps the last 3 (set `backup.keepLast` to change this).

```bash
pnpm stratawp rollback production
```

It lists the backups, asks which one, and asks you to confirm. The theme it replaces is kept as another backup, so you can roll back the rollback. The **database is not** rolled back. The next deploy uploads every file.

To skip the list, name the backup by number. `1` is the newest:

```bash
pnpm stratawp rollback production 1
```

`--force` skips the confirmation. An environment with `"protected": true` always asks you to type its name.

**SFTP and FTP environments** have no server backup. Check out an earlier commit and deploy again:

```bash
git checkout v1.0.0
pnpm stratawp deploy production
git checkout main
```

**Local snapshots.** Unless you pass `--no-backup`, each deploy also saves a copy of your local theme files in `.stratawp-snapshots/`. List them with `pnpm stratawp rollback:list`. StrataWP does not delete old ones, so remove folders you no longer need.

## Offer one-click updates from GitHub releases

The `Updates` component lets sites that run your theme see **Update available** in WordPress when you publish a GitHub release.

**Step 1.** In `functions.php`, name your repository and zip file. The basic template already has an empty `new Updates(),` line: change it.

```php
new Updates( 'your-org/my-theme', 'my-theme.zip' ),
```

**Step 2.** Set `Version:` in `style.css`, then bundle:

```bash
pnpm stratawp bundle --zip
```

**Step 3.** Make a checksum file next to the zip:

```bash
cd bundle
shasum -a 256 my-theme.zip > my-theme.zip.sha256
```

On Linux, use `sha256sum my-theme.zip > my-theme.zip.sha256`.

**Step 4.** Create a GitHub release whose tag matches the version, and attach both files:

```bash
gh release create v1.1.0 my-theme.zip my-theme.zip.sha256 --title "v1.1.0"
```

WordPress checks GitHub every 6 hours. It refuses an update whose checksum does not match, and does not offer a release without one. For a private repository, define `STRATAWP_GITHUB_TOKEN` in `wp-config.php`.

You can also sign releases with an Ed25519 key, so a site only installs zips you signed. See [the Updates component](https://github.com/JonImmsWordpressDev/strataWP/blob/main/packages/core/README.md#updates-component-opt-in) in the core README.

## Copy the database

To copy a database between your computer and a server, see [Database Sync](./database-sync.md).
