---
'@stratawp/vite-plugin': minor
'@stratawp/cli': patch
---

Images: the build writes narrower copies of each `src/images` raster for `srcset` (`images.widths`, default `[320, 640, 960, 1280, 1920]`, only widths below the image's own; `hero-640w.jpg`, `.avif` and `.webp`), and core's `strata_picture()` and the `core/image` filter serve them with `w` descriptors, a `sizes` and the image's `width` and `height`. The basic and store templates keep their sample images in `src/images` and their patterns use the built `dist/images` copies, like the advanced template.
