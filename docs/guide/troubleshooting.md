---
title: Troubleshooting
description: Fix common StrataWP problems, such as install errors, a dev server that does not reload, missing blocks, failing checks and deploys that go wrong.
group: Reference
order: 9
---

Start here when something goes wrong. First, run this in your theme folder:

```bash
pnpm stratawp doctor
```

It checks your Node and pnpm versions, the theme's headers, StrataWP core, `composer.lock`, `theme.json`, the build, WP-CLI and your deploy and sync config, and says what to fix.

## Installing

### `ERR_PNPM_IGNORED_BUILDS` during install

pnpm 11 and later refuse packages that run install scripts unless the theme lists them. New themes ship a `pnpm-workspace.yaml` that does this. An older theme needs one: copy it from [Upgrading from 2.x](./upgrading-from-2x.md#step-2-add-pnpm-workspaceyaml).

### "Unsupported engine" or Node errors

StrataWP needs Node 22.12 or later. Check with `node -v`, and install a newer LTS from [nodejs.org](https://nodejs.org/).

### `command not found: stratawp`

The CLI is installed inside each theme, not globally. Run it through pnpm from the theme folder:

```bash
pnpm install
pnpm stratawp --help
```

### `composer update stratawp/core` refuses to run

Composer cannot update one package when there is no `composer.lock`. Run this once, then try again:

```bash
composer install
```

### `doctor` says `vendor/stratawp/core is missing`

Run `composer install`. Before 3.2.1, `doctor` also said this for a minimal theme, which does not use StrataWP core. Ignore it there.

## WordPress and the dev server

### The theme is not in Appearance → Themes

The theme is not linked into WordPress. Link it (use your own themes path):

```bash
ln -s "$(pwd)" /path/to/wordpress/wp-content/themes/my-theme
```

Run this from inside the theme folder.

### The page does not update when I save

Check these in order:

1. **Is `pnpm dev` running?** It must stay open in a terminal.
2. **Is the site local?** WordPress only uses the dev server when `WP_ENVIRONMENT_TYPE` is `local`. Add `define( 'WP_ENVIRONMENT_TYPE', 'local' );` to `wp-config.php` if your setup does not set it. Local and wp-env do.
3. **Is there a `dist/hot` file?** `pnpm dev` writes it at start and removes it on exit. If it is missing while the server runs, restart `pnpm dev`.
4. **Is the theme the active one?** And is it the copy you are editing (check the link in `wp-content/themes`)?

### `Port 3000 is already in use`

Another program has the port. Stop it, or use another port:

```bash
pnpm dev --port 3001
```

WordPress follows the new port automatically through `dist/hot`.

### `[stratawp] server.cors is true …`

Your `vite.config.ts` still has `cors: true` from StrataWP 2.x. Remove it. See [Upgrading from 2.x](./upgrading-from-2x.md#step-6-fix-viteconfigts).

### Warnings you can ignore

These appear in new themes and do no harm:

- `(!) The public directory feature may not work correctly. outDir … and publicDir … are not separate folders.` when you build a second time.
- Sass deprecation warnings about `@import` when you build an advanced or store theme.

### `strataWPBlocks is deprecated`

Your `vite.config.ts` uses one of the older separate plugins, such as `strataWPBlocks` or `strataWPAssets`. They still work. Use `strataWP()` and its options instead. See the [Vite plugin reference](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/api/vite-plugin.md).

### The site shows a fatal error about `ConditionalStyles`

The class was removed in 3.0. Delete `use StrataWP\Components\ConditionalStyles;` and `new ConditionalStyles(),` from `functions.php`.

## Blocks

### My new block is not in the inserter

1. Make sure `pnpm dev` is running, or run `pnpm build`. Blocks are registered from `dist/blocks/`, not `src/`.
2. Look in the dev server terminal for `✗ Block build failed` or `Failed to parse block.json`.
3. Reload the editor. The block is listed under the `category` in its `block.json`.
4. Did you create it with `--php-only`? That needs WordPress 7.0 or later.

### `Block "…" already exists`

`block:new` never overwrites a block. Pick another name, or add `--force` to replace it.

### The block shows "This block has encountered an error" or "unexpected content"

For a **static** block (`save.tsx`), changing the saved markup breaks blocks already in posts. Add a [block deprecation](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/), or use a dynamic block (`render.php`), which has no saved markup to break.

### Tailwind or UnoCSS classes have no effect

Check that `src/js/main.ts` imports `../css/design-system.css`. UnoCSS also needs `import 'virtual:uno.css'` and a list of the files to read, which setup writes from 3.2.1. See [Tailwind or UnoCSS](./developing.md#tailwind-or-unocss).

### An `icons` command stops with a `TypeError`

`icons:setup`, `icons:update` and `icons:list` fail in 3.2.0 with an error such as `fs17.readFile is not a function`. This was a bug in StrataWP, fixed in 3.2.1. Update `@stratawp/cli`.

## Checks

### `pnpm typecheck` says `Cannot find module './block-attributes'`

The dev server and the build write that file. Run `pnpm build`, then check again.

### `pnpm typecheck` says `No overload matches this call` in a block's `index.tsx`

The block's `edit.tsx` uses typed attributes, but its `index.tsx` does not. `block:new` writes both since 3.2.1. In an older block, give `registerBlockType` the same type:

```tsx
import type { TestimonialAttributes } from './block-attributes'

registerBlockType(metadata as BlockConfiguration<TestimonialAttributes>, {
```

### `pnpm review` reports errors

Each finding names a rule (such as `THEME-015`), the file and the line. Fix it and run the review again. For example, THEME-015 means a block name or attribute in a template, part or pattern is wrong.

### The build fails on colour contrast in CI

A colour pair in your design tokens is below WCAG AA. The message names the pair and its ratio. Fix the colours in `tokens/color.json`. To report it as a warning instead, set `STRATAWP_CONTRAST=warn` in the CI job.

### `pnpm test:e2e` says the site "is not reachable"

The tests use `http://localhost:8888` unless you set `WP_BASE_URL`. Start your site, then:

```bash
WP_BASE_URL=http://my-site.local pnpm test:e2e
```

### "Could not start Chromium" or "Executable doesn't exist"

Install the test browser once:

```bash
pnpm exec playwright install chromium
```

### `critical` says "No theme stylesheet found"

The page did not load this theme's built CSS. Check that the theme is active, stop `pnpm dev`, run `pnpm build`, and try again.

## Deploying

### `doctor` warns about deploy config permissions or plain-text secrets

Make the config file readable by you only. In the theme folder:

```bash
chmod 600 .stratawp-deploy.json
```

(An older setup may still use the global `~/.stratawp/deploy-config.json`; run the same command on that file.)

Move passwords into `.env` and reference them as `${NAME}`. See [Building and Deploying](./building-and-deploying.md#step-1-set-up-an-environment).

### "references a variable that is not set"

The deploy config uses `${NAME}` and there is no such value in your shell or in the theme's `.env`. The message names it. Add it to `.env`, then run the command again.

### "comes from the global deploy config"

This theme has no deploy config of its own, and the global one points at another folder. Run `pnpm stratawp deploy:setup` in the theme folder. If the path is right, add `--use-global-config`.

### Files I deleted are still on the server

The environment was made before StrataWP 3.2. Add `"deleteRemoved": true` to it in `.stratawp-deploy.json`. See [Files you deleted](./building-and-deploying.md#files-you-deleted).

### The connection is refused with a host key fingerprint

StrataWP checks SSH host keys like `ssh` does. For a new server, run `pnpm stratawp deploy:setup` for that environment and trust the key, after comparing the fingerprint with the one your host publishes. If the key **changed**, confirm with your host, then remove the old entry with `ssh-keygen -R <host>`.

### A deploy uploads too few files

The server was changed outside StrataWP, so the record of the last deploy is out of date. Upload everything once:

```bash
pnpm stratawp deploy production --fresh
```

### The live site ignores a template I deployed

The site has its own copy of that template from the Site Editor, and that copy wins. Find it with:

```bash
pnpm stratawp bake:plan production
```

Then follow [Site Editor and Bake](./site-editor-and-bake.md).

## Still stuck?

[Open an issue](https://github.com/JonImmsWordpressDev/strataWP/issues) with the command you ran, its full output, and the output of `pnpm stratawp doctor`.
