---
'@stratawp/cli': patch
---

The advanced and store templates use their own PHP namespaces (`StrataAdvanced\` and `StrataStore\`) instead of the basic theme's `StrataBasic\`, and scaffolding now stamps a namespace derived from the theme slug (`my-theme` becomes `MyTheme\`), so every scaffolded theme gets its own namespace.
