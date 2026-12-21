---
'@stratawp/cli': patch
---

bake: refuse a synced pattern when a menu it inlines holds `<?` (the PHP would run in the pattern file), strip control characters from the pattern header, and report a site preset slug that is not a token name (`$type`, `a.b`, `__proto__`) as a conflict instead of writing it into the token files. A baked pattern's file hash now covers its header, so a hand-edited header holds back `bake:clear` until the next bake; manifests from earlier versions keep working and are updated by the next bake.
