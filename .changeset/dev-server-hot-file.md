---
'@stratawp/vite-plugin': minor
'@stratawp/cli': patch
'create-stratawp': patch
---

Dev-server detection no longer makes an HTTP request on every page load. While `vite` serves, the Vite plugin writes the dev-server URL to `dist/hot` and deletes it on exit; core's `Assets` component reads it in a `local` environment and loads the Vite client and `src/js/main.ts` from the dev server instead of the built entries and their CSS. The new `devServer.url` option sets the URL the browser uses (for Docker setups), and `devServer.hotFile` moves the file. The theme templates drop their own dev-detection code from `functions.php`, and their `vite.config.ts` binds the dev server to `localhost` instead of `0.0.0.0` (set `server.host` or run `pnpm dev --host` to expose it).
