---
'@stratawp/cli': patch
---

Store template: the product page shows the SKU, categories and tags again, and a "Related products" section. `templates/single-product.html` held self-closing `woocommerce/product-meta` and `woocommerce/related-products` blocks, which printed nothing, and the Site Editor marked the first as invalid and the second as unsupported. The template now holds the product meta with its inner blocks and WooCommerce's related product collection, so both can be edited in the Site Editor. A theme already created from the template needs the same change made in its own file.
