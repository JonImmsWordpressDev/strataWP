---
'@stratawp/cli': minor
'create-stratawp': minor
---

Core loads the theme's front-end entry (`src/js/main.ts`) as a script module (`wp_enqueue_script_module`, WordPress 6.5+) instead of a classic script, so a `main.ts` that imports an npm package or uses `import()` no longer throws "Cannot use import statement outside a module". Every chunk the entry imports is registered as a module dependency (WordPress prints `modulepreload` links for them), and CSS on those chunks is enqueued too. The templates' Vite dev-server check now dequeues the built entry with `wp_dequeue_script_module( 'stratawp-main' )`; a theme that still calls `wp_dequeue_script( 'stratawp-main' )` should switch, or the built entry loads next to the dev server's.
