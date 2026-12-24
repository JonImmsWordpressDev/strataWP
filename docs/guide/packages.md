---
title: Packages
description: What each StrataWP package does, its current version, and how to update the npm packages and the PHP core in a theme you already have.
group: Reference
order: 8
---

StrataWP is made of several packages. A new theme installs the ones it needs, so you rarely add them by hand. This page says what each one does.

## In a new theme

The basic, advanced and store templates use all of these. The minimal template has only the CLI and the Vite plugin.

| Package                                                                                  | Version | What it does                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`create-stratawp`](https://www.npmjs.com/package/create-stratawp)                       | 3.2.2   | Creates a theme. Run with `npx`, never installed.                                                                                                                                                  |
| [`@stratawp/cli`](https://www.npmjs.com/package/@stratawp/cli)                           | 3.2.2   | The `stratawp` command. A dev dependency of each theme.                                                                                                                                            |
| [`@stratawp/vite-plugin`](https://www.npmjs.com/package/@stratawp/vite-plugin)           | 1.0.2   | Connects Vite to WordPress: builds blocks, writes `dist/hot` for the dev server, reloads on PHP changes, generates `theme.json` from design tokens, makes AVIF, WebP and smaller copies of images. |
| [`stratawp/core`](https://packagist.org/packages/stratawp/core) (Composer)               | 3.2.2   | The PHP framework: the `Theme` class and its components.                                                                                                                                           |
| [`@stratawp/theme-review`](https://www.npmjs.com/package/@stratawp/theme-review)         | 1.0.0   | The `pnpm review` checks.                                                                                                                                                                          |
| [`@stratawp/testing`](https://www.npmjs.com/package/@stratawp/testing)                   | 1.0.1   | Vitest and Playwright helpers, screenshots and visual compare.                                                                                                                                     |
| [`@stratawp/stylelint-config`](https://www.npmjs.com/package/@stratawp/stylelint-config) | 0.1.0   | The Stylelint rules behind `pnpm lint:css`.                                                                                                                                                        |

`@stratawp/cli` and `create-stratawp` are always released together with the same version number. The other packages have their own versions.

The options and exports of the Vite plugin and the testing package are documented in [docs/api/vite-plugin.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/api/vite-plugin.md) and [docs/api/testing.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/api/testing.md).

## Optional

| Package                                                                  | Version | What it does                                                                                           | Install                                                         |
| ------------------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| [`@stratawp/explorer`](https://www.npmjs.com/package/@stratawp/explorer) | 0.8.0   | Browse a theme's blocks, patterns, templates and parts                                                 | `pnpm add -D @stratawp/explorer`, then `pnpm stratawp explorer` |
| [`@stratawp/headless`](https://www.npmjs.com/package/@stratawp/headless) | 0.11.0  | REST client, React hooks and Next.js helpers (beta)                                                    | See [Headless](./headless.md)                                   |
| [`@stratawp/sync`](https://www.npmjs.com/package/@stratawp/sync)         | 1.1.0   | Database sync and deploy snapshots. The CLI uses it; you only install it to use it from your own code. | `pnpm add @stratawp/sync`                                       |
| [`@stratawp/mcp`](https://www.npmjs.com/package/@stratawp/mcp)           | 1.1.3   | An MCP server for AI agents. See [AI-Assisted Development](./ai-assisted-development.md).              | Configure in your AI tool                                       |

Versions are the latest when StrataWP 3.2.2 was released. To see what your theme has and what is newer:

```bash
pnpm stratawp update --check
```

You should see a table like:

```text
Package                     Current  Latest  Status
---------------------------------------------------------------
@stratawp/cli               3.2.2    3.2.2   Up to date
@stratawp/vite-plugin       1.0.2    1.0.2   Up to date
```

Run `pnpm stratawp update` to apply updates. It moves each `@stratawp` package to the latest version, including new major versions, and prints the version before and after. Commit first, and read the changelog when a major version changes. It does not update `stratawp/core`, which comes from Composer.

## `stratawp/core`

Core is the PHP side of StrataWP. Your `functions.php` creates a `Theme` and gives it a list of **components**, such as `Assets`, `Blocks` and `Fonts`. Each component sets up one feature.

A theme gets core in two ways:

1. **A copy inside the theme**, in `vendor/stratawp/core/`. The theme boots from it with no Composer at all. `stratawp bundle` always includes it.
2. **Composer**, if you use it. `composer.json` requires `stratawp/core` from [Packagist](https://packagist.org/packages/stratawp/core). Running `composer install` or `composer update` replaces the copy with the release.

If you have Composer, `create-stratawp` already ran `composer install` for you and wrote `composer.lock`. If there is no `composer.lock`, run `composer install` once first: Composer cannot update a single package without it.

To update core with Composer:

```bash
composer update stratawp/core
```

New themes require `~3.2.0`, so `composer update` takes 3.2 bug-fix releases but not 3.3. Change the constraint in `composer.json` when you want a newer minor version.

**Parent and child themes:** if both use StrataWP, keep them on the same core release.

## How the pieces fit

```text
create-stratawp ──copies a template──▶ your theme
                                        ├── @stratawp/cli          (pnpm stratawp …)
                                        ├── @stratawp/vite-plugin  (pnpm dev, pnpm build)
                                        ├── @stratawp/theme-review (pnpm review)
                                        ├── @stratawp/testing      (pnpm test, pnpm test:e2e)
                                        └── vendor/stratawp/core   (PHP, loaded by functions.php)
```

## The repository

All packages live in one repository, [JonImmsWordpressDev/strataWP](https://github.com/JonImmsWordpressDev/strataWP):

| Folder                             | Contents                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `packages/`                        | The packages above. `packages/core` is mirrored to the read-only `stratawp-core` repository that Packagist reads. |
| `examples/`                        | The basic, advanced and store example themes. The CLI's templates are generated from them.                        |
| `plugins/strata-advanced-content/` | The companion plugin with the advanced theme's content types                                                      |
| `docs/`                            | Detailed references: design tokens, fonts, deployment, quality gates, and this guide                              |

Each package has its own `CHANGELOG.md`. The root [CHANGELOG.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/CHANGELOG.md) links them all.
