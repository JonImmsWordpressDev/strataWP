---
title: Site Editor and bake
description: Copy changes made in the WordPress Site Editor back into your theme files with stratawp bake, then clear the database copies safely.
group: Ship it
order: 5
---

> **Beta.** The `bake` commands are new and may change. The first time you run one in a theme, it says so once. Please [report problems](https://github.com/JonImmsWordpressDev/strataWP/issues).

## The problem

When someone changes a template, a template part, a synced pattern or the site styles in the **Site Editor**, WordPress saves a copy in the database. That copy now wins over your theme file.

This causes two problems:

- **Edits never reach your code.** A client's changes on the live site exist only in the live database, not in git.
- **Your fixes stay hidden.** If the database has its own copy of `single`, a new `templates/single.html` you deploy changes nothing on the site.

## The fix: bake

**Bake** copies Site Editor changes into your theme files, then removes the database copies so the files are in charge again. It has three commands:

| Command                     | What it does                                                                            | Changes the site?   |
| --------------------------- | --------------------------------------------------------------------------------------- | ------------------- |
| `stratawp bake:plan <env>`  | Lists where the site and the theme files differ                                         | No                  |
| `stratawp bake <env>`       | Writes the changes you choose into `templates/`, `parts/`, `patterns/` and `theme.json` | No, only your files |
| `stratawp bake:clear <env>` | Moves the baked database copies to the trash                                            | Yes                 |

`<env>` is the name of an environment, such as `production` or `local`. See [Set up an environment](#set-up-an-environment) below.

## Before you start

You need:

- the theme in a **git repository** with your work committed. Bake will not overwrite a file that has uncommitted changes;
- **WP-CLI** on the server (for an SSH environment), or on your computer (for a local one). Check with `wp --info`;
- an environment that bake can read: `ssh`, `sftp` (bake runs WP-CLI over the same SSH login) or `local`. An `ftp` environment cannot run WP-CLI, so bake refuses it.

## Set up an environment

**A live site over SSH.** Run `pnpm stratawp deploy:setup` and choose **SSH** or **SFTP**. See [Building and Deploying](./building-and-deploying.md#deploy-with-stratawp-deploy). If WP-CLI cannot find WordPress from the theme folder on the server, set `postDeploy.wpRootPath` on the environment to the WordPress folder.

**A local site.** Add an environment of type `local` to `.stratawp-deploy.json` in your theme folder:

```json
{
  "version": "1.0",
  "environments": {
    "local": { "type": "local", "wpCli": "wp", "wpPath": "/path/to/wordpress" }
  }
}
```

- `wpCli` is the command that runs WP-CLI. For wp-env use `"npx wp-env run cli wp"`.
- `wpPath` is your WordPress folder. Leave it out if `wp` already finds the site from your theme folder.

`stratawp deploy` refuses a `local` environment, so you cannot deploy to it by mistake.

Put the `local` environment in the theme's `.stratawp-deploy.json` (the file `deploy:setup` writes when you run it in the theme folder). When that file exists, the older global config (`~/.stratawp/deploy-config.json`) is ignored for this theme, so keep the theme's deploy environments in the same file.

## Bake, step by step

Run each command from your theme folder.

**Step 1. See what differs.** This only reads.

```bash
pnpm stratawp bake:plan production
```

Each line names a file, says why it differs, and suggests an action. For example:

```text
templates/page.html     database copy is newer than the file commit  → bake (suggested, first contact: database 2026-08-09, file 2026-06-28)
templates/archive.html  database copy is older than the file commit  → clear (suggested, first contact: database 2026-08-09, file 2026-11-10)
parts/sidebar.html      new in the Site Editor                       → bake (suggested, first contact: database 2026-02-02, file no commit date)
```

- **→ bake:** keep the Site Editor version. It is written into the file.
- **→ clear:** keep your file. The database copy is queued for removal.
- **→ CONFLICT:** both sides changed. You choose.
- **suggested, first contact:** bake has not seen this item before, so it suggests the newer side. Check these. An accidental Site Editor save can be newer than a file you are happy with.

The plan also lists what bake will **not** write, with the reason. The common one is an unsynced pattern:

```text
pattern "Pricing" → not baked: unsynced pattern: copy it into patterns/ by hand, or make it synced
```

**"In step" with a database copy.** The file and the Site Editor copy can say the same thing while the site still uses its own copy. This also happens when someone makes the same edit again after you cleared it. Nothing looks different yet, but later edits to the file will not show on the site. The plan lists these under the "in step" count:

```text
1 in step
In step, but the site uses its own copy of these, so later edits to the files will not show until it is cleared:
  templates/page.html  → run stratawp bake production to queue it for clearing
Once the site has these files, run stratawp bake:clear production.
```

`bake` asks whether to queue each copy. It does not change the file. Then clear the copies as in step 5.

A line that starts with `⚑` points at something tied to this site, such as an image from the media library. Bake writes it as it is, so check it.

**Step 2. Preview the bake.**

```bash
pnpm stratawp bake production --dry-run
```

This lists what would be written and changes nothing.

**Step 3. Bake.**

```bash
pnpm stratawp bake production
```

It asks about each item. Answer **y** to accept the suggestion, or **n** to skip the item. For a conflict, pick database, file, skip, or show both.

Bake makes the files portable: it inlines menus, rewrites site URLs and swaps synced pattern references for `wp:pattern` blocks. It writes all files or none, then runs the theme review on them.

**Step 4. Review and commit.**

```bash
git status
git diff
git add templates/ parts/ patterns/ theme.json .stratawp-bake.json
git commit -m "Bake Site Editor edits"
```

Also add `assets/fonts/` and `tokens/` if bake changed them. `.stratawp-bake.json` is bake's record of what it did. Always commit it.

**Step 5. Remove the database copies.** Pick the case that fits.

**You have new or changed files.** Deploy them first. The deploy clears the copies after a successful upload:

```bash
pnpm stratawp deploy production --clear-baked
```

**The server already has these files** (for example, you only chose **clear**). Clear without deploying:

```bash
pnpm stratawp bake:clear production
```

It asks before it changes anything. Add `--dry-run` to see the list first.

**Step 6. Commit the record and check.**

```bash
git add .stratawp-bake.json
git commit -m "Record cleared Site Editor copies"
pnpm stratawp bake:plan production
```

You should see `Drift: 0 item(s) differ from the theme.`

## What bake writes

| Site Editor item                                  | Theme file                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------- |
| Template                                          | `templates/<slug>.html` (new ones are added to `theme.json`)     |
| Template part                                     | `parts/<slug>.html` (new ones are added to `theme.json`)         |
| Synced pattern                                    | `patterns/<slug>.php`, with a `Baked from: wp_block <id>` header |
| Global Styles                                     | `theme.json` `settings` and `styles`                             |
| Colours, fonts, spacing in a theme with `tokens/` | The token files, then `theme.json` is regenerated                |
| Fonts the styles use                              | `assets/fonts/`                                                  |

Bake does not write unsynced patterns, a pattern that contains `<?` (PHP would run it), or a pattern whose file in `patterns/` was written by hand.

## Undo

- Cleared templates, parts and patterns are in the WordPress **trash**. To restore one, run `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'` on the site.
- A Global Styles reset is saved as a revision. Open **Appearance → Editor → Styles → Revisions** and pick the earlier one.
- Your theme files are in git. `git checkout -- <file>` undoes a bake you have not committed.

## Useful flags

| Flag                                     | On                   | What it does                                                                       |
| ---------------------------------------- | -------------------- | ---------------------------------------------------------------------------------- |
| `--only templates,parts,patterns,styles` | `bake:plan`, `bake`  | Limit to some kinds of item                                                        |
| `--theme <slug>`                         | all three            | The theme's slug on the site, when it differs from your folder name                |
| `--json`                                 | `bake:plan`          | Machine-readable plan                                                              |
| `--yes-to-safe`                          | `bake`               | Apply items where only one side changed, and queue in-step copies, without asking  |
| `--accept-suggested`                     | `bake`               | Accept first-contact suggestions without asking                                    |
| `--dry-run`                              | `bake`, `bake:clear` | Show what would happen, change nothing                                             |
| `--force`                                | `bake`               | Write even over uncommitted changes                                                |
| `--yes`                                  | `bake:clear`         | Clear without asking (needed in scripts and CI)                                    |
| `--verbose`                              | `bake:clear`         | Also print the Global Styles record before it is reset                             |
| `--use-global-config`                    | `bake:clear`         | Use a global environment whose remote path does not match this theme's folder name |

## Watch for drift on pull requests

A reusable GitHub workflow runs `bake:plan` on every pull request and posts the result as a comment. The full reference, including that workflow and every safeguard, is in [the deployment guide](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/deployment/getting-started.md#bake-site-editor-edits-into-the-theme).
