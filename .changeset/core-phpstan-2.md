---
'@stratawp/cli': patch
'create-stratawp': patch
---

The core PHP framework bundled in the templates now passes PHPStan 2 at level 8 with no baseline. Asset versions are always strings (the built file's modification time, or `1.0.0`), a Vite manifest that cannot be read is treated as missing, and the theme update check no longer follows a redirect that has several `Location` headers.
