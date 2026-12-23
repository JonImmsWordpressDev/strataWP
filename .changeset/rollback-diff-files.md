---
'@stratawp/cli': patch
'@stratawp/sync': minor
---

`rollback:diff` lists the theme files added, deleted and changed between two snapshots; it compared only databases, which deploy snapshots do not hold. `rollback:diff` and `rollback:mark-stable` accept snapshot IDs, not just positions, and exit 1 when a snapshot is missing. `@stratawp/sync` adds `SnapshotManager.getThemeFileHashes()` and `DiffEngine.compareFileHashes()`.
