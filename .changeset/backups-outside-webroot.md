---
'@stratawp/cli': minor
---

SSH deploy backups now go to `~/.stratawp-backups/<slug>` in the SSH user's home, outside the web root, so old theme PHP files can no longer be requested over HTTP. Set `backupPath` on an environment to use another directory (`stratawp deploy:setup` asks for it on SSH environments). `stratawp rollback` still lists and restores backups from the old `<themes dir>/.stratawp-backups/<slug>` location and says so, and deploy cleanup removes them as newer backups replace them. `backup.keepLast` now defaults to 3 instead of 1.
