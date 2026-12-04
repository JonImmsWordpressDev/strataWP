---
'@stratawp/sync': patch
---

Database restores now skip `--`, `#` and plain `/* */` comments when splitting a dump into statements, so the trailing `-- Dump completed on ...` line of a `wp db export` file is no longer sent as a query, and an apostrophe inside a comment can no longer swallow the statements after it. `/*!` versioned comments and `/*+` optimizer hints are kept.
