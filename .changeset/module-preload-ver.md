---
'@stratawp/cli': patch
---

Core no longer adds `?ver=` to the theme's script module entry and its chunks. The built files import each other by relative URL with no query string, so a versioned `modulepreload` link pointed at a different URL than the import: the browser fetched the chunk twice and the preload was wasted. The file names are already content-hashed by the build. Core also stops reading a `dependencies` key from the Vite manifest for module entries, which Vite never writes.
