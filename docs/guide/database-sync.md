---
title: Database sync
description: Copy a WordPress database between your computer and a server with stratawp sync, with address replacement, previews and automatic backups.
group: Ship it
order: 6
---

> **Beta.** The `sync` commands are new and may change. The first time you run one in a theme, it says so once. Please [report problems](https://github.com/JonImmsWordpressDev/strataWP/issues).

StrataWP can copy a WordPress database between your computer and a server. It replaces the site address as it goes, including inside PHP serialized data, which a plain find-and-replace breaks.

| Command                                 | What it does                                           |
| --------------------------------------- | ------------------------------------------------------ |
| `pnpm stratawp sync:db:pull production` | Copies the server's database **to your computer**      |
| `pnpm stratawp sync:db:push staging`    | Copies your database **to the server**, overwriting it |

Pushing replaces a live database. Read [Push](#push-a-database-to-a-server) before you use it.

## Set up `.stratawp-sync.json`

Sync has its own config file, `.stratawp-sync.json`, in the theme folder. It is in the theme's `.gitignore`. Create it like this:

```json
{
  "environments": {
    "local": {
      "name": "local",
      "url": "http://my-site.local",
      "database": {
        "host": "localhost",
        "user": "root",
        "password": "${LOCAL_DB_PASSWORD}",
        "database": "local"
      }
    },
    "production": {
      "name": "production",
      "url": "https://example.com",
      "ssh": {
        "host": "ssh.example.com",
        "port": 22,
        "user": "deploy",
        "key": "~/.ssh/id_ed25519"
      },
      "wpPath": "/var/www/html",
      "database": {
        "host": "127.0.0.1",
        "user": "prod_user",
        "password": "${PROD_DB_PASSWORD}",
        "database": "wp_production"
      }
    }
  }
}
```

- `local` must exist. It is the database on your computer.
- `url` is each site's address. Sync swaps one for the other.
- With `ssh` and `wpPath`, sync logs into the server and runs WP-CLI there, so the database never has to accept outside connections. This is the recommended setup.
- A value written as `${NAME}` is read from your shell or from `.env` in the theme folder. If it is not set, the command stops and names it. `stratawp doctor` warns about plain-text passwords here.
- For an SSH key with a passphrase, set `STRATAWP_SSH_PASSPHRASE`, or type it when asked.

## Pull a database to your computer

**Step 1. Preview.**

```bash
pnpm stratawp sync:db:pull production --dry-run
```

**Step 2. Pull.**

```bash
pnpm stratawp sync:db:pull production
```

It shows the address swap (for example `https://example.com → http://my-site.local`) and asks `Proceed with database import?`. Your local database is backed up first, and the import is all or nothing: if it fails, your local database is unchanged.

To copy only some tables, add `--tables=wp_posts,wp_postmeta`. To keep the addresses as they are, add `--no-url-replace`.

**It does not always ask.** The question appears only when there is an address to replace. With `--no-url-replace`, the import starts at once. Use `--dry-run` first.

## Push a database to a server

```bash
pnpm stratawp sync:db:push staging --dry-run
pnpm stratawp sync:db:push staging
```

Every push:

1. asks `Push to staging? A backup is taken first.` (`--force` skips the question);
2. backs up the server's database into `.stratawp-snapshots/`, and stops if the backup fails;
3. loads the new data into copies of the tables, then swaps them in at once, so a failure leaves the server as it was.

Mark important environments with `"protected": true`. Then you must type the environment's name to push, and `--force` cannot skip that.

Without `ssh`, a push to any host other than your own computer uses a verified TLS connection. If your server uses its own certificate authority, set `"ssl": { "ca": "...", "rejectUnauthorized": true }` in `database`. Setting `"ssl": false` sends the database unencrypted, with a warning. Do not use it over the internet.

## Undo

- **After a pull:** the command prints `Backup saved to: …`. Import that file into your local database to go back.
- **After a push:** the command prints the backup of the previous server database. Restore it by hand, for example with `wp db import` on the server.

## Site Editor templates

To move Site Editor templates from your local database to a server without copying the whole database, use `sync:templates`:

```bash
pnpm stratawp sync:templates:list production
pnpm stratawp sync:templates production --dry-run
pnpm stratawp sync:templates production
```

It copies every template. For one, add `--template <slug>`. This needs an SSH environment from `stratawp deploy:setup` and WP-CLI on both sides. If your theme is linked into WordPress from another folder, add `--wp-path /path/to/wordpress` so it finds your local site. To bring Site Editor changes into your theme files instead, use [bake](./site-editor-and-bake.md).
