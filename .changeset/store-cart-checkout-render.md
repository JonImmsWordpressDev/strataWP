---
'@stratawp/cli': patch
---

Store template: the cart and checkout pages render again. `templates/page-cart.html` and `templates/page-checkout.html` held a self-closing `woocommerce/cart` or `woocommerce/checkout` block, which has no inner blocks and so prints nothing: both pages showed only a heading. The templates now render the page's own title and content inside `woocommerce/page-content-wrapper`, as WooCommerce's own templates do, so the Cart and Checkout blocks come from the pages WooCommerce creates and stay current when WooCommerce updates them.
