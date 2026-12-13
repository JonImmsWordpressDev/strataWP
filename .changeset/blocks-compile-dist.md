---
'@stratawp/vite-plugin': minor
'@stratawp/cli': minor
---

Compile custom blocks as IIFE bundles into `dist/blocks`, map `@wordpress/*` imports to the `wp.*` globals, generate `inc/blocks-generated.php` as a data file registered by core on `init`, and load the theme's editor script in the block editor. Block scaffolds and the minimal template now register and build.
