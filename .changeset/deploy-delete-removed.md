---
'@stratawp/cli': patch
---

`stratawp deploy` can now delete files you removed from the theme. `deploy:setup` writes `"deleteRemoved": true` for new environments; existing configs keep their setting, and `deploy` prints how many removed files stay on the server when it is off. Only files from the last successful deploy's record are deleted, and only inside `remotePath`. `deploy --dry-run` lists the files it would delete. The SSH/rsync path no longer passes rsync's `--delete`, which did nothing with `--files-from`, so `rsync.deleteOrphaned` is ignored.
