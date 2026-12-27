---
title: CLI reference
description: Every stratawp command in version 3.2.2 with its flags and defaults, from creating a theme to building, deploying, baking and database sync.
group: Reference
order: 7
---

Every `stratawp` command in `@stratawp/cli` 3.2.2, with its flags.

Run commands from your theme folder, through pnpm:

```bash
pnpm stratawp <command> [options]
```

Add `--help` to any command for its own help, for example `pnpm stratawp block:new --help`. `pnpm stratawp help <command>` does the same. `pnpm stratawp --help` lists every command, and `-V` or `--version` prints the version.

Commands marked **beta** are new and may change. The first time you use a beta feature in a theme, it prints one line that says so.

## `create-stratawp`

Creates a new theme. Run it in a projects folder.

```bash
npx create-stratawp@latest [slug] [options]
```

| Flag                   | What it does                                                                    |
| ---------------------- | ------------------------------------------------------------------------------- |
| `-y`, `--yes`          | Use defaults for anything not given; ask nothing (and do not link to WordPress) |
| `--name <name>`        | Theme name (default "My Awesome Theme")                                         |
| `--slug <slug>`        | Theme slug and folder name (default: from the name)                             |
| `--description <text>` | Description                                                                     |
| `--author <name>`      | Author name (default: your `git config user.name`, else `Your Name`)            |
| `--site-type <type>`   | `standard` or `headless` (default `standard`)                                   |
| `--template <name>`    | `basic`, `advanced`, `store` or `minimal` (default `basic`)                     |
| `--css <framework>`    | `vanilla`, `tailwind` or `unocss`, minimal template only (default `unocss`)     |
| `--skip-install`       | Do not run `pnpm install` or `composer install`                                 |
| `-h`, `--help`         | Show the help                                                                   |

## Develop

| Command                           | What it does                                                                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`                             | Starts the Vite dev server. `-p, --port <port>` (default 3000), `-H, --host <host>` (default localhost). Same as `pnpm dev`.                       |
| `build`                           | Builds the theme for production into `dist/`. Same as `pnpm build`. Add `--analyze` to list the files in `dist/` by size, with their gzipped size. |
| `block:new <name>`                | Creates a block in `src/blocks/<name>/`. Dynamic TypeScript block by default.                                                                      |
| `pattern:new <name>`              | Creates a pattern in `patterns/<name>.php` with a header and starter blocks.                                                                       |
| `part:new <name>`                 | Creates `parts/<name>.html` and registers it in `theme.json`.                                                                                      |
| `template:new <name>`             | Creates `templates/<name>.html`, and adds it to `customTemplates` in `theme.json` when it is one editors choose.                                   |
| `component:new <name>`            | Creates a PHP component in `inc/Components/`.                                                                                                      |
| `tokens`                          | Generates `theme.json` presets and `dist/tokens.css` from `tokens/*.json`, with contrast checks.                                                   |
| `fonts:add <family>`              | Downloads a Google Fonts family into `assets/fonts/`, with its licence, and adds it to `theme.json` (or `tokens/`).                                |
| `design-system:setup <framework>` | Adds `tailwind` or `unocss` to the theme.                                                                                                          |
| `explorer`                        | Opens a browser view of the theme's blocks, patterns, templates and parts. Needs `pnpm add -D @stratawp/explorer`.                                 |
| `icons:setup`                     | Sets up an icon font folder from a Flaticon zip.                                                                                                   |
| `icons:update`                    | Updates the icon font from a new Flaticon zip.                                                                                                     |
| `icons:list`                      | Lists the available icon names.                                                                                                                    |

The three `icons` commands need version 3.2.1 or later. See [Troubleshooting](./troubleshooting.md#an-icons-command-stops-with-a-typeerror).

### `block:new <name>` flags

| Flag                           | What it does                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `--static`                     | Static block: `save.tsx` writes the markup into the post; no `render.php`                               |
| `--interactive`                | Adds a `view.ts` Interactivity API store (`viewScriptModule`)                                           |
| `--view-script`                | Adds a classic front-end script, `view.ts` (`viewScript`)                                               |
| `--php-only`                   | No JavaScript: `block.json`, `render.php` and `style.css`. Needs WordPress 7.0 or later                 |
| `--attr <name:type>`           | Adds an attribute (`string`, `number`, `integer` or `boolean`). Repeat for more. Only with `--php-only` |
| `--js`                         | Plain JavaScript (`index.js`, `edit.jsx`) instead of TypeScript                                         |
| `--category <category>`        | Inserter category (default `common`)                                                                    |
| `--styleFramework <framework>` | `none`, `tailwind` or `unocss` (default `none`)                                                         |
| `--force`                      | Replace a block that already exists                                                                     |

`--interactive` cannot be combined with `--static` or `--view-script`. `--php-only` cannot be combined with `--interactive`, `--view-script`, `--static` or `--js`.

### `pattern:new <name>` flags

| Flag                   | What it does                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `--category <list>`    | Pattern categories, comma-separated (default `featured`)                           |
| `--block-types <list>` | Block types to offer the pattern for, comma-separated, such as `core/post-content` |
| `--inserter <boolean>` | `false` hides the pattern from the inserter                                        |
| `--force`              | Replace a pattern that already exists                                              |

### `fonts:add <family>` flags

| Flag                   | What it does                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `--weights <list>`     | Weights, comma-separated (default `400,700`)                   |
| `--styles <list>`      | `normal`, `italic` or both, comma-separated (default `normal`) |
| `--subsets <list>`     | Google subsets, comma-separated (default `latin`)              |
| `--fallback <generic>` | Generic family after the font (default: from its category)     |
| `--force`              | Replace font or licence files that differ                      |

Without `--fallback`, the generic family follows the family's category in google/fonts: `serif`, `sans-serif`, `monospace` or, for handwriting, `cursive`. A display family, or one whose category cannot be read, gets `sans-serif` and a warning. A family already in `theme.json` keeps its stack.

`template:new` turns spaces and underscores into hyphens, except that names starting `single-`, `archive-` or `taxonomy-` keep their underscores, because WordPress looks for the post type or taxonomy key exactly as registered (`single-case_study.html`).

### Other generator flags

| Command                       | Flag                                     | What it does                                                                      |
| ----------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------- |
| `part:new`                    | `-t, --type <type>`                      | `header`, `footer`, `sidebar`, `content` or `custom` (default `custom`)           |
| `template:new`                | `-t, --type <type>`                      | `page`, `single`, `archive`, `404`, `home`, `search` or `custom` (default `page`) |
| `template:new`                | `--description <text>`                   | Template description                                                              |
| `component:new`               | `-t, --type <type>`                      | `service`, `feature`, `integration` or `custom` (default `custom`)                |
| `component:new`               | `--namespace <namespace>`                | PHP namespace (default: from the theme)                                           |
| `explorer`                    | `-p, --port <port>`, `-H, --host <host>` | Port (default 3000) and host (default localhost)                                  |
| `explorer`                    | `--no-open`                              | Do not open the browser                                                           |
| `icons:setup`, `icons:update` | `--zip <path>`                           | Path to the Flaticon zip                                                          |

### `tokens` flags

| Flag                  | What it does                                                |
| --------------------- | ----------------------------------------------------------- |
| `--check`             | Write nothing; exit 1 when `theme.json` is out of date      |
| `--strict`            | Also exit 1 on warnings (contrast, WordPress default slugs) |
| `--tokens <dir>`      | Token folder (default `tokens`)                             |
| `--theme-json <file>` | `theme.json` to update (default `theme.json`)               |
| `--css <file>`        | CSS custom properties file (default `dist/tokens.css`)      |
| `--no-css`            | Do not write the CSS file                                   |

## Check

| Command              | What it does                                                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `doctor`             | Checks your tools and theme setup. `--json` for machine-readable output. Exits 1 on a failure.                                                                                                                                                                                                    |
| `theme:review [dir]` | Reviews the theme against the WordPress.org guidelines (approximate). `--strict` fails on warnings, `--json` prints JSON, `--type <type>` sets `block`, `classic` or `hybrid`. Same as `pnpm review`.                                                                                             |
| `screenshots`        | Captures screenshots of a running site. `--routes <list>`, `--widths <list>`, `--out <dir>` (default `.stratawp/screenshots`), `--base-url <url>` (default `WP_BASE_URL`, then `http://localhost:8888`).                                                                                          |
| `critical`           | Extracts above-the-fold CSS into `dist/critical/critical.css` after a build. `--url <url>` (repeat for more pages; default `WP_BASE_URL`, then `http://localhost:8888/`), `--dist <dir>` (default `dist`), `--out <file>`. See [Critical CSS](./building-and-deploying.md#critical-css-optional). |
| `update`             | Moves each StrataWP npm package to its latest version, including new major versions. `-c, --check` only checks; `-f, --force` skips prompts. Exits 1 if a package did not update.                                                                                                                 |

## Ship

Every command here except `bundle` is **beta**.

| Command                                 | What it does                                                                                                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bundle`                                | Builds the theme and copies only the files WordPress needs into `bundle/<slug>/`. `--zip` also writes `bundle/<slug>.zip`; `-o, --out <dir>` changes the folder; `--no-build` reuses `dist/`.                                              |
| `deploy:setup`                          | Sets up a deployment environment (asks questions). In a theme folder it saves to the theme's `.stratawp-deploy.json`, with passwords as `${VAR}` references filled from `.env`.                                                            |
| `deploy:list`                           | Lists the configured environments.                                                                                                                                                                                                         |
| `deploy:test <environment>`             | Tests the connection. Exits 1 when it fails.                                                                                                                                                                                               |
| `deploy <environment>`                  | Builds and uploads the theme.                                                                                                                                                                                                              |
| `rollback <environment> [snapshot]`     | Restores an SSH environment's theme from a server backup. `[snapshot]` is a number (`1` is the newest) or a backup name. `--force` skips the confirmation (protected environments still ask). `--use-global-config` works as for `deploy`. |
| `rollback:list`                         | Lists local deploy snapshots. `-e, --environment <env>`, `-n, --limit <number>` (default 10). Alias `rollback:ls`.                                                                                                                         |
| `rollback:diff <snapshot1> <snapshot2>` | Lists the theme files added, deleted and changed between two snapshots. Name each by its position in `rollback:list` or its ID. It also compares the databases when both snapshots hold one; deploy snapshots do not.                      |
| `rollback:mark-stable <snapshot>`       | Marks a snapshot as known-good. It then shows as `stable` in `rollback:list`.                                                                                                                                                              |

### `deploy <environment>` flags

| Flag                  | What it does                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `--dry-run`           | Show what would be deployed                                                                                   |
| `--force`             | No confirmation prompt                                                                                        |
| `--fresh`             | Upload every file, ignoring the record of the last deploy                                                     |
| `--no-build`          | Skip the build                                                                                                |
| `--no-backup`         | Skip the backup                                                                                               |
| `--verbose`           | Debug output                                                                                                  |
| `--clear-baked`       | After a successful deploy, clear the Site Editor copies bake queued, without asking                           |
| `--use-global-config` | Use an environment from `~/.stratawp/deploy-config.json` even when its remote path is not this theme's folder |

## Site Editor and database

Every command here is **beta**.

| Command                             | What it does                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `bake:plan <environment>`           | Shows where Site Editor templates, parts, synced patterns and Global Styles differ from the theme files. Read-only. |
| `bake <environment>`                | Writes the Site Editor changes you choose into the theme files. Never writes to the site.                           |
| `bake:clear <environment>`          | Moves the database copies bake queued to the trash, and resets Global Styles.                                       |
| `sync:db:pull <environment>`        | Copies a server's database to your computer.                                                                        |
| `sync:db:push <environment>`        | Copies your database to a server, after backing the server up.                                                      |
| `sync:templates <environment>`      | Copies Site Editor templates from your local database to a server over SSH.                                         |
| `sync:templates:list <environment>` | Lists Site Editor templates on your computer and the server.                                                        |

### Bake flags

| Flag                  | On                   | What it does                                                          |
| --------------------- | -------------------- | --------------------------------------------------------------------- |
| `--only <kinds>`      | `bake:plan`, `bake`  | Comma-separated: `templates`, `parts`, `patterns`, `styles`           |
| `--theme <slug>`      | all three            | Theme slug on the site (default: the folder name)                     |
| `--json`              | `bake:plan`          | Print the plan as JSON                                                |
| `--dry-run`           | `bake`, `bake:clear` | Show what would happen, change nothing                                |
| `--yes-to-safe`       | `bake`               | Apply every safe item without asking                                  |
| `--accept-suggested`  | `bake`               | Accept suggested answers without asking                               |
| `--force`             | `bake`               | Write even when files have uncommitted changes                        |
| `--yes`               | `bake:clear`         | Clear without asking                                                  |
| `--verbose`           | `bake:clear`         | Also print the Global Styles record before it is reset                |
| `--use-global-config` | `bake:clear`         | Use a global environment whose remote path is not this theme's folder |

### Database sync flags

| Flag                    | On                                               | What it does                                                          |
| ----------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| `--tables <tables>`     | `sync:db:pull`, `sync:db:push`                   | Only these tables (comma-separated)                                   |
| `--no-url-replace`      | `sync:db:pull`, `sync:db:push`                   | Do not replace the site address                                       |
| `--dry-run`             | `sync:db:pull`, `sync:db:push`, `sync:templates` | Show what would happen                                                |
| `--force`               | `sync:db:push`                                   | Skip the confirmation (protected environments still ask for the name) |
| `-t, --template <name>` | `sync:templates`                                 | One template, by slug                                                 |
| `--all`                 | `sync:templates`                                 | All templates. This is also what happens without `--template`         |
| `--wp-path <path>`      | `sync:templates`, `sync:templates:list`          | Local WordPress folder                                                |
| `--wp-cli <path>`       | `sync:templates`, `sync:templates:list`          | Local WP-CLI command                                                  |
| `--verbose`             | `sync:templates`                                 | More output                                                           |
| `--use-global-config`   | `sync:templates`                                 | Use a global environment whose remote path is not this theme's folder |

## Theme scripts

A theme made from the basic template also has these `package.json` scripts. Advanced and store have all but `test`; minimal has only `dev`, `build` and `preview`.

| Script             | What it does                                |
| ------------------ | ------------------------------------------- |
| `pnpm dev`         | Dev server                                  |
| `pnpm build`       | Production build                            |
| `pnpm preview`     | Vite's preview server                       |
| `pnpm typecheck`   | TypeScript check (`tsc --noEmit`)           |
| `pnpm test`        | Unit tests (Vitest)                         |
| `pnpm review`      | Theme review                                |
| `pnpm lint:css`    | Stylelint                                   |
| `pnpm ai:check`    | Build, then review                          |
| `pnpm ai:setup`    | Write instruction files for AI coding tools |
| `pnpm test:e2e`    | Browser smoke tests against a running site  |
| `pnpm test:visual` | Visual compare against saved baselines      |
