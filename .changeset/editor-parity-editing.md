---
'@stratawp/cli': minor
---

The bundled themes are now pure block themes. `header.php`, `footer.php`, `parts/*.php`, the Customizer and Navigation components and the classic menu script are removed, along with the classic-only SCSS.

Derived themes are unaffected until they copy the change.

Editors now see only the theme's patterns in the inserter. The filter `stratawp_theme_patterns_only` turns this off.

`$content_width` now comes from `theme.json` `contentSize`. In the bundled themes that is 640px instead of 1200, which affects the default oEmbed and `[video]` widths. Derived themes get it when they copy core. It is still filterable with `stratawp_content_width`.

The `primary` and `footer` classic menu locations are no longer registered.

In the store theme, the cart free-shipping notice, the checkout field tweaks and the classic-only WooCommerce inline CSS (product grid, price, cart table and checkout form rules) are removed. The rules that block output still matches (the add-to-cart button and the sale flash) moved to `_woocommerce.scss`, so the single-product page looks as before.
