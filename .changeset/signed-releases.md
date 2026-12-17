---
'@stratawp/cli': minor
---

Core `Updates`: verify Ed25519 release signatures. Pass a base64 public key as the third argument (or through the `stratawp_update_public_key` filter) and each release zip then needs a valid `<zip>.sig`; a missing, unreadable or invalid signature refuses the update, and a release without one is not offered. Without a key, updates stay checksum-only and the update notice says so. Releases without a checksum are no longer offered, and release data is cached in one transient per repository.
