---
'@stratawp/cli': minor
'create-stratawp': minor
---

`create-stratawp` now asks whether the site is a standard WordPress site or headless. Headless keeps the theme as the CMS (with the core `Headless` component and the design token export turned on) and creates a Next.js App Router frontend next to it in `<slug>-frontend/`: pages and posts from the REST API with a block renderer that falls back to WordPress's HTML, draft preview from the editor's Preview button, signed on-publish revalidation, `sitemap.xml`, `robots.txt`, per-page metadata, and `pnpm tokens` to copy the theme's design tokens.
