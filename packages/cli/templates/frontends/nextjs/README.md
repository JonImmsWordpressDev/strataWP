# StrataWP Headless Frontend

A minimal Next.js (App Router) frontend for a headless StrataWP site. WordPress, running your StrataWP theme with the `Headless` component, is the CMS; this app renders the public site.

What it does:

- Renders pages and posts from the WordPress REST API with `@stratawp/headless`, including the parsed `blocks` field. Map a block to your own React component in `components/BlockRenderer.tsx`; every other block falls back to the HTML WordPress rendered for it.
- Uses the theme's design tokens (`pnpm tokens` copies the theme's built `dist/tokens.css` into `app/tokens.css`).
- Previews drafts: the editor's Preview button opens `/api/draft` with a signed, short-lived token and the page shows the draft. Only the post the token was issued for (same id and post type) is loaded as a draft; any other `preview_id` shows the published version, and the preview ends when the token expires (5 minutes by default, `stratawp_headless_preview_ttl` in WordPress). Click Preview again for a fresh one.
- Revalidates on publish: WordPress sends a signed webhook to `/api/revalidate` when content is published, updated, unpublished or trashed.
- Serves `sitemap.xml` and `robots.txt`, plus title, description, canonical and Open Graph metadata per page.

## Setup

1. Copy `.env.example` to `.env.local` and fill it in.
2. In the WordPress site's `wp-config.php`, point the theme at this app with the same secret:

   ```php
   define( 'STRATAWP_HEADLESS_FRONTEND_URL', 'http://localhost:3001' );
   define( 'STRATAWP_HEADLESS_SECRET', 'the same long random string as in .env.local' );
   ```

3. For draft previews, create an application password for a user who can edit posts (Users, Profile, Application Passwords) and set `WORDPRESS_PREVIEW_USER` and `WORDPRESS_PREVIEW_APP_PASSWORD`. These stay on the server.
4. Run it:

   ```bash
   pnpm install
   pnpm tokens      # after `pnpm build` in the theme
   pnpm dev -p 3001
   ```

The home page lists posts at build time, so `pnpm build` needs `WORDPRESS_URL` to answer.
