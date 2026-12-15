---
'@stratawp/cli': minor
---

Add `stratawp rollback <environment> [snapshot]`, which restores an SSH environment's theme folder from the backup the SSH deployer takes before each deploy. With no snapshot it lists the backups and asks which one; it asks for confirmation unless `--force`, and an environment with `"protected": true` must type its name. The backup is copied to a staging folder and swapped in with renames, so a failed copy leaves the live theme in place, and the replaced theme is kept as a `backup-<timestamp>-before-rollback` that a second rollback can restore. FTP and SFTP environments are refused with an explanation. The database is not rolled back, and deploy snapshots no longer carry a placeholder database dump.
