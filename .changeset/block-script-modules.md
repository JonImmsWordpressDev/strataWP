---
'@stratawp/vite-plugin': minor
'@stratawp/cli': minor
---

Blocks can use the Interactivity API: a `file:` source in block.json `viewScriptModule` (for example `"file:./view.ts"`) now builds as an ES module instead of failing the build. `@wordpress/*` packages such as `@wordpress/interactivity` stay external as module imports, and a `view.asset.php` lists their module ids (dynamic imports as `'import' => 'dynamic'`) with a content-hash version, the way `wp-scripts` writes it. `stratawp block:new <name> --interactive` scaffolds a `view.ts` store and a `render.php` with `data-wp-*` directives, and the advanced theme ships a Toggle Panel example block.
