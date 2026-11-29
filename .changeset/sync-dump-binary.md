---
'@stratawp/sync': patch
---

Database dumps now write BINARY, VARBINARY and BLOB columns as hex literals (for example `X'ffffc0a8010a'`) instead of decoding the bytes as UTF-8 text, so binary data such as Wordfence's stored IP addresses survives `sync:db:pull`, `sync:db:push` and pre-restore backups unchanged.
