---
'@stratawp/cli': major
---

**Breaking:** core removes the `ConditionalStyles` component. It looked for unhashed `dist/css/comments.css`, `sidebar.css` and `widgets.css` files the build never emits, so it never loaded a stylesheet. It is gone from the default components and from the basic example, along with the `stratawp_conditional_css_files`, `stratawp_preloading_styles_enabled` and `stratawp_conditional_styles_preload_priority` filters. A theme that lists `new \StrataWP\Components\ConditionalStyles()` in its `functions.php` must drop that line before it updates core, or it fails with a missing class. For CSS that should load only with a block, use per-block CSS (`assets/css/blocks/core/<block>.css`, loaded by `BlockStyles`).
