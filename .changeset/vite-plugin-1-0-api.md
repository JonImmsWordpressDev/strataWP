---
'@stratawp/vite-plugin': major
---

1.0: the public API is documented in `docs/api/vite-plugin.md` and pinned by a test, so the package exports nothing that page does not name. Every current export stays. The sub-plugins (`strataWPBlocks`, `strataWPPhpHmr`, `strataWPAssets`, `strataWPDesignSystem`, `strataWPPerformance`, `strataWPTokens`, `strataWPHotFile`, `strataWPTokenSource`) and `resolveDevServerUrl` are deprecated: they still work, and print a Node `DeprecationWarning` (`STRATAWP_VITE_PLUGIN_DEPRECATED`) the first time each is called. Use `strataWP()` and its options instead, which add those plugins for you.
