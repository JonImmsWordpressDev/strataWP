---
'@stratawp/cli': patch
'@stratawp/testing': patch
---

The CLI theme templates match the editor more closely: post content takes its line height from theme.json, the classic article spacing no longer reaches block templates and patterns, sized images and the page-home heading validate in WordPress 6.7 and current releases, and the page-link buttons use the current button markup.

The editor parity harness reads settled styles: it waits for pattern blocks in the editor to resolve and for running CSS animations before reading styles, measures the first visible match of each element (skipping fully transparent ones, such as a closed mini-cart drawer), compares social links through their list item (the editor renders the anchor as a button), and seeds the comments page with comments open and one approved comment so the front end renders the comments section.
