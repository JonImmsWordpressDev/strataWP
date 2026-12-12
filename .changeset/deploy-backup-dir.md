---
'@stratawp/cli': patch
---

Deploy backups now go to `.stratawp-backups/<slug>/` next to the deployed theme instead of `backup-<timestamp>` folders beside it. WordPress no longer lists each backup as an installed theme, and backup cleanup (`backup.keepLast`) only removes the deploying theme's own backups, so deploying a second theme to the same site no longer deletes the first theme's backup. Older `backup-*` folders from earlier deploys are left in place for you to remove.
