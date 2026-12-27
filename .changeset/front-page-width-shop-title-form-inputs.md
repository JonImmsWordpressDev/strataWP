---
'@stratawp/cli': patch
---

Templates: three display fixes. A page set as the front page can use full-width and wide blocks again: `post-content` in the `front-page` pattern is now `align: full`, where before every block was held to the 640px content width (basic, advanced and store). Checkboxes and radio buttons in forms keep their own size: they no longer take the text fields' `10px 20px` padding, which stretched them to 42px wide (basic, advanced and store; most visible on the WooCommerce checkout). The store template's shop page title reads "Shop", not "Archives: Shop".
