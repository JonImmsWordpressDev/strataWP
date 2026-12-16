---
'@stratawp/vite-plugin': minor
'@stratawp/cli': minor
'create-stratawp': minor
---

`@stratawp/vite-plugin` supports Vite 5, 6 and 7 (`peerDependencies.vite` is `^5.0.0 || ^6.0.0 || ^7.0.0`). It no longer installs its own copy of Vite: block scripts compile with the theme's Vite. Block compilation also works in a theme whose `package.json` has no `name`, which Vite 6 and later otherwise require for library builds.

New themes from `create-stratawp` and the bundled templates (basic, advanced, store and minimal) use Vite 7 and `@vitejs/plugin-react` 4.7. Vite 7 needs Node 20.19 or 22.12 and later.
