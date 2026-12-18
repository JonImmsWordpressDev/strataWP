---
'@stratawp/vite-plugin': patch
---

The dev server no longer warns `Failed to resolve dependency: @wordpress/data`. The plugin asked Vite to pre-bundle a fixed list of WordPress packages, including ones the StrataWP templates do not install. It now lists only the packages the theme can resolve.
