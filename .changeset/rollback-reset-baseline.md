---
'@stratawp/cli': patch
---

`stratawp rollback` now resets the local deploy record for the theme folder and remote after a successful restore, so the next `stratawp deploy` uploads every file instead of skipping files that are out of date on the server. Rollback prints a note saying so.
