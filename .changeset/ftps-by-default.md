---
'@stratawp/cli': minor
---

FTP deployments now use TLS (FTPS) by default: explicit TLS (`AUTH TLS`) on port 21, implicit TLS on port 990, with the server certificate verified. Before this, FTP environments without a `secure` setting sent the password and every file in plain text.

Environments that need plain FTP must now set `"secure": false`. StrataWP warns on every plain-FTP connection. When an FTPS connection fails, the error suggests SFTP first. `deploy:setup` asks whether to use FTPS (default yes) and records the answer. The deployment guide now covers FTPS and SSH host-key checking.
