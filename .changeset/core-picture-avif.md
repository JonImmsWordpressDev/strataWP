---
'@stratawp/cli': patch
'create-stratawp': patch
---

The core PHP framework bundled in the templates now serves the AVIF and WebP copies the Vite image step builds (issue #155). The ImageSizes component adds the `strata_picture( 'images/hero.jpg', array( 'alt' => ... ) )` template tag, which prints `<picture>` with an AVIF and a WebP `<source>` for each copy that exists in `dist/images` and the original as the `<img>`, with `width` and `height` read from the file. It also wraps a `core/image` block's `<img>` in the same `<picture>` on output when the image is in the theme's `dist/images/`, without changing the saved block markup.
