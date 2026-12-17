---
'@stratawp/vite-plugin': minor
'@stratawp/cli': patch
---

The dev server no longer lets other websites read theme files. With `server.cors: true`, which every scaffolded and example theme set, any page open in the browser while `pnpm dev` ran could read files from the theme folder, including `.stratawp-deploy.json` and `.stratawp-sync.json`.

- `@stratawp/vite-plugin` sets `server.cors` to local WordPress origins (`localhost`, `*.localhost`, `*.local`, `*.test`, `*.ddev.site`, `*.lndo.site` and loopback addresses) when the theme sets none, exported as `LOCAL_DEV_ORIGIN`. A site on another local domain sets `server.cors: { origin: [LOCAL_DEV_ORIGIN, 'https://my-site.dev'] }`.
- It never serves StrataWP's config files (`.stratawp-*.json`), `.env` files, `auth.json` or SQL dumps, even with `server.cors: true`, and warns when `server.cors` is `true`.
- The templates no longer set `server.cors: true`. Existing themes should remove that line from `vite.config.ts`.
