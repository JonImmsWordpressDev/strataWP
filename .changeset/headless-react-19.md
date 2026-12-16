---
'@stratawp/headless': minor
---

`@stratawp/headless` supports React 19 (`peerDependencies.react` is `^18.0.0 || ^19.0.0`). React is now only a peer dependency: the package no longer installs its own React 18, which gave a React 19 app two copies of React.
