---
title: Upgrading from 2.x
description: Move a StrataWP 2.x theme to 3.2 step by step, from Node and pnpm to PHP core, functions.php and Vite config, with notes for 3.0 themes.
group: More
order: 10
---

This page moves a theme made with StrataWP 2.x to 3.2.2. Already on 3.0? Go to [From 3.0 to 3.2](#from-30-to-32).

Work on a branch, and commit after each step so you can see what changed.

```bash
git switch -c upgrade-stratawp-3
```

## What changed in 3.0, in short

| Change                                                                            | What you do                                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Node.js 22.12 or later is required                                                | Upgrade Node                                                                   |
| pnpm 11+ refuses install scripts it has not been told about                       | Add `pnpm-workspace.yaml`                                                      |
| The CLI is a pinned dev dependency of each theme                                  | Add `@stratawp/cli` to `devDependencies`                                       |
| StrataWP core comes from Packagist, with a copy inside the theme                  | Update `composer.json` and the autoloader lines in `functions.php`             |
| The `ConditionalStyles` component is gone                                         | Remove it from `functions.php`                                                 |
| Core finds the dev server itself, and the front-end script is a JavaScript module | Delete the old dev-server code from `functions.php`                            |
| `server.cors: true` let any website read your theme files during `pnpm dev`       | Remove it from `vite.config.ts`                                                |
| The landing page template is `front-page.html`                                    | Rename `templates/home.html` if it holds a landing page                        |
| Deploys check SSH host keys and use FTPS                                          | Trust your server's key once; set `"secure": false` only if FTPS is impossible |
| Theme updates need a checksum file in each GitHub release                         | Attach `<zip>.sha256` to new releases                                          |

The full list is in the [CLI changelog](https://github.com/JonImmsWordpressDev/strataWP/blob/main/packages/cli/CHANGELOG.md#300).

## Step 1. Upgrade Node and pnpm

```bash
node -v
pnpm -v
```

You need Node `v22.12.0` or later. pnpm 12 is recommended. Install Node from [nodejs.org](https://nodejs.org/) and pnpm with `npm install -g pnpm`.

## Step 2. Add `pnpm-workspace.yaml`

pnpm 11 and later stop the install with `ERR_PNPM_IGNORED_BUILDS` unless you list which packages may run install scripts. Create `pnpm-workspace.yaml` in the theme folder:

```yaml
packages:
  - '.'
allowBuilds:
  '@parcel/watcher': true
  better-sqlite3: true
  cpu-features: false
  esbuild: true
  sharp: true
  ssh2: false
onlyBuiltDependencies:
  - '@parcel/watcher'
  - better-sqlite3
  - esbuild
  - sharp
```

## Step 3. Update the packages

```bash
pnpm add -D --save-exact @stratawp/cli@3.2.2
pnpm add -D @stratawp/vite-plugin@^1.0.0 @stratawp/testing@^1.0.0 @stratawp/theme-review@^1.0.0 vite@^7.3.0 @vitejs/plugin-react@^4.7.0 vitest@^3.2.6
```

- The CLI is now pinned in each theme, so run it as `pnpm stratawp`. You can remove a global install with `npm uninstall -g @stratawp/cli`.
- `@stratawp/testing` no longer installs Vitest for you. That is why `vitest` is in the list.
- If you use the component explorer, add it too: `pnpm add -D @stratawp/explorer`. The `stratawp storybook` alias is gone; use `stratawp explorer`.

Check it worked:

```bash
pnpm stratawp --version
```

You should see `3.2.2`.

## Step 4. Update StrataWP core

**4a. Require core from Packagist.** In `composer.json`, remove any `repositories` entry that points at `packages/core` or the `stratawp-core` mirror, and require core:

```json
"require": {
  "php": ">=8.1",
  "stratawp/core": "~3.2.0"
},
```

Keep one `require` block only. Some 2.x templates had two.

**4b. Install it.** If you use Composer:

```bash
composer update stratawp/core
```

If the theme has no `composer.lock`, run `composer install` instead. Without Composer, copy `vendor/stratawp/core/` from a theme made with `npx create-stratawp@3.2.2`.

**4c. Update the autoloader lines in `functions.php`.** Replace the old `require_once __DIR__ . '/vendor/autoload.php';` line with this block. Change `MyTheme\\` to the namespace your `inc/` classes use (look at the `autoload` section of `composer.json`):

```php
if ( is_readable( __DIR__ . '/vendor/autoload.php' ) ) {
	require_once __DIR__ . '/vendor/autoload.php';
}
if ( is_readable( __DIR__ . '/vendor/stratawp/core/autoload.php' ) ) {
	require_once __DIR__ . '/vendor/stratawp/core/autoload.php';
	stratawp_autoload_psr4( 'MyTheme\\', __DIR__ . '/inc/' );
}
```

Now the theme boots with Composer or without it.

## Step 5. Clean up `functions.php`

**5a. Remove `ConditionalStyles`.** If these lines are there, delete both. Core 3.0 no longer has this class, so leaving them in causes a fatal error.

```php
use StrataWP\Components\ConditionalStyles;
```

```php
new ConditionalStyles(),
```

To load CSS only with a certain core block, put it in `assets/css/blocks/core/<block>.css` instead. See [Developing](./developing.md#styles-and-scripts).

**5b. Delete the old dev-server code.** 2.x themes had three functions that checked for the Vite dev server: one ending in `_is_vite_running`, one ending in `_vite_dev_server`, and one ending in `_maybe_dequeue_assets`, plus their `add_action` lines. Delete all of them.

Core 3.0 does this job itself: `pnpm dev` writes `dist/hot`, and core loads the dev server when it finds that file on a local site. The old code also called `wp_dequeue_script( 'stratawp-main' )`, which no longer works because the front-end script is now a JavaScript module.

Make sure your local site sets `WP_ENVIRONMENT_TYPE` to `local`. See [Getting Started](./getting-started.md#4-tell-wordpress-it-is-a-local-site).

## Step 6. Fix `vite.config.ts`

In the `server` section, delete `cors: true`, and bind the server to your own computer:

```ts
server: {
  port: 3000,
  strictPort: true,
  host: 'localhost',
  hmr: {
    host: 'localhost',
    protocol: 'ws',
  },
},
```

StrataWP now allows local WordPress addresses (`localhost`, `*.local`, `*.test`, `*.ddev.site`, `*.lndo.site`) by default. If you leave `cors: true` in, `pnpm dev` warns:

```text
[stratawp] server.cors is true, so any website you visit while the dev server runs can read the files it serves. Remove it from vite.config.ts: StrataWP allows your local site's origin by default.
```

If your local site uses another domain, allow it explicitly:

```ts
import { strataWP, LOCAL_DEV_ORIGIN } from '@stratawp/vite-plugin'

// ...
server: {
  cors: { origin: [LOCAL_DEV_ORIGIN, 'https://my-site.dev'] },
},
```

## Step 7. Rename the landing page template

WordPress uses `home.html` for the **posts page**. If your `templates/home.html` is a landing page, a site with a separate posts page shows the landing page where its posts should be.

```bash
git mv templates/home.html templates/front-page.html
```

The 3.0 templates also give each page one `h1`: the site title in the header renders as a paragraph (`"level":0` on the Site Title block), and the front page's hero heading is the `h1`. Make the same change if you want it.

## Step 8. Check everything

```bash
pnpm install
pnpm build
pnpm review
pnpm stratawp doctor
```

You should see the build finish, `0 errors` from the review, and `0 failed` from `doctor`.

Then run `pnpm dev`, open your local site and check that the page updates when you edit a style.

## Step 9. If you deploy with `stratawp deploy`

- **SSH host keys are now checked.** The first connection to a server you have never reached with `ssh` is refused, with the key's fingerprint. Run `pnpm stratawp deploy:setup` again for that environment to trust it, or connect once with `ssh`.
- **FTP now means FTPS.** If your host cannot do TLS, set `"secure": false` on the environment. Prefer SFTP if the host offers it.
- **The first deploy uploads every file.** Deploy records are now kept per theme and server, so the first 3.0 deploy starts fresh.
- **Unset variables stop the command.** If the config uses `${NAME}` and the value is missing, nothing is sent.
- **Removed files can be deleted from the server.** Add `"deleteRemoved": true` to an older environment to turn this on. See [Files you deleted](./building-and-deploying.md#files-you-deleted).
- **SSH backups moved** to `~/.stratawp-backups/<theme>` on the server, outside the web root. `rollback` still finds old backups.

## Step 10. If you publish theme updates on GitHub

The `Updates` component now needs a `<zip>.sha256` file next to the zip in each release, and does not offer a release without one. See [Building and Deploying](./building-and-deploying.md#offer-one-click-updates-from-github-releases).

## Optional: add unit tests

New basic themes have a `test` script. To add it to an older theme, copy `vitest.config.ts` and `__tests__/example-block.test.tsx` from a basic theme made with `npx create-stratawp@3.2.2`, then add `"test": "vitest run"` to the `scripts` in `package.json`. Add `happy-dom` too: `pnpm add -D happy-dom`.

## From 3.0 to 3.2

**Step 1. Update the npm packages.** Commit first, then run the 3.2 CLI once. The `update` command in 3.0 does not move to a new major version, and the Vite plugin is now 1.0.

```bash
pnpm add -D --save-exact @stratawp/cli@3.2.2
pnpm stratawp update
```

**Step 2. Update core.** In `composer.json`, change the `stratawp/core` version to `~3.2.0`. Then run `composer update stratawp/core`, or `composer install` if there is no `composer.lock`.

**Step 3. Check it.**

```bash
pnpm build
pnpm review
pnpm stratawp doctor
```

What to know:

- **Headless front ends need a manual fix.** If you made one with 3.0.3 or earlier, someone who previews their own draft can open other drafts. Follow [Frontends created before 3.1.0](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/headless-preview.md#frontends-created-before-310).
- **Baked synced patterns.** If you baked them with 3.0.2 or earlier, open each file in `patterns/` that has a `Baked from: wp_block` header. Check that its `Title:` line is inside the `/** ... */` comment.
- **The older Vite plugins are deprecated.** `strataWPBlocks`, `strataWPAssets` and the others still work and print a warning. Use `strataWP()`.
- **Optional:** load the menu script only when it is needed. See [The menu script](./developing.md#the-menu-script).
- **Optional:** add `"typecheck": "tsc --noEmit"` to the `scripts` in `package.json`. An older theme may show type errors that you need to fix.
