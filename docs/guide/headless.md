---
title: Headless
description: Use WordPress as the CMS behind a Next.js site. Create the theme and front end together, connect them, preview drafts and share tokens.
group: More
order: 11
---

> **Beta.** Headless support is new and may change in a minor release. Please [report problems](https://github.com/JonImmsWordpressDev/strataWP/issues).

In a **headless** site, WordPress only stores and edits content. A separate front end, here a [Next.js](https://nextjs.org/) app, fetches the content over the REST API and renders the public site.

Choose headless only if you need a JavaScript front end. For most sites, a standard block theme is simpler and faster to build.

## What you get

`create-stratawp` with the **Headless** site type makes two folders side by side:

| Folder               | What it is                                                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `my-theme/`          | The WordPress theme (basic or advanced template), used as the CMS. It includes the `Headless` component, which handles draft previews and publish webhooks.                                                         |
| `my-theme-frontend/` | A Next.js app built on `@stratawp/headless`. It renders pages and posts, shows draft previews, rebuilds pages when content is published, serves `sitemap.xml` and `robots.txt`, and uses the theme's design tokens. |

## Create a headless site

```bash
npx create-stratawp@latest my-theme --site-type headless
```

You should see `🌐 Headless frontend:` in the next steps. The packages of both folders are already installed.

## Run it

**Step 1. Prepare the theme.** Link and activate it as usual (see [Getting Started](./getting-started.md)). Build it once with `pnpm build` so `dist/tokens.css` exists.

**Step 2. Set up the front end.**

```bash
cd my-theme-frontend
cp .env.example .env.local
```

In `.env.local`, set these values:

| Name                       | Value                                                               |
| -------------------------- | ------------------------------------------------------------------- |
| `WORDPRESS_URL`            | Your local WordPress site, with no slash at the end                 |
| `SITE_URL`                 | The front end's own address. The default is `http://localhost:3001` |
| `STRATAWP_HEADLESS_SECRET` | A long random string                                                |

**Step 3. Connect WordPress.** In the WordPress site's `wp-config.php`, point the theme at the front end, with the same secret:

```php
define( 'STRATAWP_HEADLESS_FRONTEND_URL', 'http://localhost:3001' );
define( 'STRATAWP_HEADLESS_SECRET', 'the same long random string as in .env.local' );
```

**Step 4. Copy the design tokens and start the app.**

```bash
pnpm tokens
pnpm dev -p 3001
```

**Step 5. Look at it.** Open `http://localhost:3001`. You should see your posts.

## Preview drafts

Previews need a WordPress [application password](https://developer.wordpress.org/advanced-administration/security/application-passwords/). Put the user name and the password in `.env.local` as `WORDPRESS_PREVIEW_USER` and `WORDPRESS_PREVIEW_APP_PASSWORD`. Use an account with the lowest role that can read the drafts you want to preview.

When you click **Preview** in WordPress, the link works for 5 minutes and opens only that draft. After that, click **Preview** again.

**Did you create the front end with StrataWP 3.0.3 or earlier?** Then someone who previews their own draft can open other drafts by changing the address. Updating the package does not fix it, because the page is a file in your project. Follow [Frontends created before 3.1.0](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/headless-preview.md#frontends-created-before-310).

The front end's own `README.md` explains how to map blocks to your own React components.

## Use the client in another app

`@stratawp/headless` works in any React or Node app:

```bash
pnpm add @stratawp/headless
```

It has a typed REST API client (`WordPressClient`), React hooks (`usePosts`, `usePost`, `usePages`, `useCategories`) and Next.js helpers. See the [package README](https://github.com/JonImmsWordpressDev/strataWP/blob/main/packages/headless/README.md).
