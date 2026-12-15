---
'@stratawp/cli': minor
'create-stratawp': minor
---

The core `Updates` component now verifies theme updates. It downloads the release zip and a `<zip>.sha256` asset through the WordPress HTTP API instead of raw curl, and refuses the update with a clear error when the checksum does not match or the release has no checksum asset. `STRATAWP_GITHUB_TOKEN` is only sent to `api.github.com`. Releases must now attach `<zip>.sha256` next to the zip (`sha256sum theme.zip > theme.zip.sha256`). The basic example theme no longer checks the StrataWP framework repository for theme updates: its `Updates` component is an empty placeholder until you name your own repository.
