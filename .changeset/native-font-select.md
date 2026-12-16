---
'@stratawp/cli': patch
---

The Typography settings page no longer loads Select2 from jsDelivr. The heading and body font lists are plain `<select>` elements with a small filter field above each, so core loads no third-party script in wp-admin. The Google Fonts preview stylesheet is unchanged.
