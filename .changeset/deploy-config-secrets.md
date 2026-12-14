---
'@stratawp/cli': patch
---

Deploy config no longer writes secrets to disk. Saving or deleting an environment used to write the `.env` values behind `${VAR}` references into the config file as plain text, and deleting from a project config copied it into the global one. Config files are now written with owner-only (0600) permissions.
