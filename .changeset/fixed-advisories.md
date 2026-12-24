---
'@stratawp/cli': patch
'@stratawp/vite-plugin': patch
'@stratawp/testing': patch
---

New themes install with pnpm without the critical and high security advisories that came with their build and test tools: `pnpm-workspace.yaml` asks for the fixed versions, and image optimization uses svgo 4. `@stratawp/testing` no longer installs `@wordpress/jest-preset-default`, which it did not use.
