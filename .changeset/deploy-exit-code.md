---
'@stratawp/cli': patch
---

`stratawp deploy` exits with code 1 when it fails: an unknown or `local` environment, a failed build, a failed upload, a thrown error, or failed post-deploy validation. When validation fails it no longer prints "Deployment successful!". A clean deploy still exits 0.
