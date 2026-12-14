---
'@stratawp/cli': minor
'@stratawp/sync': minor
---

SSH and SFTP connections now verify the server's host key against `~/.ssh/known_hosts`, the way OpenSSH does. Before this, `deploy`, `deploy:test`, `sync:templates`, bake over SSH and `sync:db:pull` accepted any host key, and rsync ran with `StrictHostKeyChecking=no`, so a man-in-the-middle could take the deploy credentials and the upload.

**Unknown hosts are now refused** with the key's SHA256 fingerprint and the command to trust it. `deploy:setup` shows the fingerprint and offers to add the key. A host whose key has changed is always refused. To record new hosts on first connect instead, set `"hostKeyChecking": "accept-new"` on the environment; set `"knownHostsPath"` to use another known_hosts file. rsync now runs with `StrictHostKeyChecking=yes` (or `accept-new`).

`@stratawp/sync` exports the verifier: `verifyHostKey`, `createHostVerifier`, `trustHostKey`, `fingerprintSha256` and `HostKeyError`.
