---
'@stratawp/cli': patch
---

The minimal template's `vite.config.ts` no longer passes `performance.lazyLoading` and `performance.preload`, which the Vite plugin no longer accepts (a type error, and a no-op). The bundled templates drop the unused `inc/lazy-loading-generated.php` and `inc/preload-generated.php`. `stratawp deploy` records a real build hash in its deployment manifest (the SHA-256 of `dist/.vite/manifest.json`, empty when the theme has no build) instead of the literal `build-hash`.
