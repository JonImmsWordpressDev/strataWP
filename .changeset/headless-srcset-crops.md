---
'@stratawp/headless': patch
---

`getImageSrcSet()` and `getOptimizedImageUrl()` leave out image sizes whose aspect ratio differs from the full image (such as the square `thumbnail`), as WordPress core does, so small screens no longer get a squashed or different crop.
