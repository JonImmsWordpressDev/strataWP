---
'@stratawp/cli': patch
'create-stratawp': patch
---

Headless scaffolding works again when the CLI is installed from npm. `create-stratawp <slug> --site-type headless` (and choosing "Headless WordPress" at the prompt) failed with `ENOENT … <slug>-frontend/package.json`, because the copy of the Next.js starter skipped every file whose path contained `node_modules`, which is every file of an installed CLI. The starter is now copied in full, and only `node_modules` and `.next` folders inside the starter itself are left out.
