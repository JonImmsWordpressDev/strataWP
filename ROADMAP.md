# StrataWP Roadmap

## What StrataWP is (and isn't)

A modern, type-safe scaffolding + dev server + deploy pipeline for WordPress block themes, with a small library of opt-in PHP Components for the boring stuff every theme needs.

**Not an admin UI. Not an AI SDK. Not a component registry.** The framework is **CLI + Vite plugin + PHP Components + Sync.**

## Removed in v2.0 (Focus)

- **`@stratawp/studio`** — Admin UIs duplicate what the Site Editor and your IDE already do well. A custom React admin app is a large maintenance commitment that doesn't fit the audience StrataWP serves (developers building production block themes).
- **`@stratawp/registry`** — A custom component registry needs critical mass to be useful, and we don't have it. npm + private packages already solve the "share components between projects" problem without locking anyone into our ecosystem.
- **`@stratawp/ai`** — Every editor now ships AI (MCP, Claude Code, Copilot, Cursor). A framework-embedded AI SDK is a shrinking-value commitment that adds maintenance burden without differentiating.

## Still under review

- **`@stratawp/explorer`** is experimental. Discovery, filtering and the source viewer work, but the preview area is a placeholder. If it is not finished, recommending Storybook in its place removes a package we would otherwise have to keep building. The decision (finish the previews, or remove them and the `storybook` alias) is tracked in issue #225.

`@stratawp/headless` was under review for v2.1. It stayed: `create-stratawp` now scaffolds headless sites (the theme as CMS plus a Next.js frontend).

## Shipped since v2.0

The packages are at 3.0.0 (`@stratawp/cli`). See the package changelogs listed in [CHANGELOG.md](./CHANGELOG.md) for details.

- **Type-safe `block.json` codegen.** The Vite plugin generates each block's attribute types from its `block.json` (`packages/vite-plugin/src/plugins/block-types.ts`).
- **Bake.** `stratawp bake:plan`, `bake` and `bake:clear` move Site Editor templates, parts and Global Styles into theme files.
- **Theme review.** `stratawp theme:review` and `pnpm review` check themes against an approximation of the WordPress.org guidelines.
- **Headless sites** from `create-stratawp`, with the `@stratawp/headless` client.
- **Quality gates.** A shared Stylelint preset, axe accessibility checks, cross-browser smoke tests, editor parity checks, screenshots and an opt-in visual compare.
- **`@stratawp/mcp`.** Generators, the component catalog and read-only review, screenshot and bake plan tools over MCP.
- **`stratawp doctor`.** Checks a theme's Node and pnpm versions, `style.css` headers, core autoloader, `theme.json` schema, build output, WP-CLI and deploy config secrets, and exits 1 when a check fails.

## What we're investing in (ranked by leverage)

1. **Git-based deployer.** The v1.0 CHANGELOG advertised "SFTP, FTP, SSH/rsync (coming soon), Git (coming soon)." SSH/rsync landed in v1.6; Git is the last unshipped promise (`deploy:setup` lists it, disabled). Finishing it gives push-to-deploy workflows that complete the deployment story started in v1.0.
2. **Real rollback.** `stratawp rollback` restores the theme from the server's pre-deploy copy on SSH environments. Still open: FTP/SFTP rollback and database rollback (restore the `sync:db:push` backup by hand).
3. **`stratawp adopt`.** A retrofit command for existing themes, not just greenfield. Removes the biggest current adoption barrier: developers with running themes who'd otherwise have to migrate from scratch.
4. **New PHP Components.** Candidate list, picked one at a time based on demand: **Errors** (Sentry/Bugsnag), **Cookies/Consent** (pairs with `Analytics`), **Forms** (lightweight, no Gravity Forms dependency), **Cache** (object cache helpers with WP-CLI integration).
5. **Performance budgets in `build`.** Fail the build if JS or CSS exceeds thresholds in `stratawp.config.ts`. One day of work, lifelong payoff for any team that ships to production.

## What we're explicitly not building

- **Admin UIs.** The Site Editor handles design tokens, templates, and patterns. Your IDE handles code. We don't need a third surface.
- **AI SDK lock-in.** MCP, Claude Code, Copilot, and Cursor are where AI lives now. Recommending them in the docs beats baking in a wrapper.
- **A component registry.** Use npm. If you need privacy, use private npm packages or a private registry like Verdaccio. We don't need to be in that business.
