---
'@stratawp/testing': minor
'@stratawp/vite-plugin': patch
'@stratawp/cli': patch
---

Add the editor parity harness: `./parity` comparison modules and `createParityConfig`, which log in once, compare computed styles of seeded patterns between the front end and the block editor, and write a merged report. It is report-only unless `STRATAWP_PARITY_STRICT=1` is set.

The dev block build now logs and skips a block that fails to compile, keeps building the others and the editor script, and no longer sends a full reload after a failed build.

The bundled templates limit hero button formats to bold and italic, drop the editor console log, and the basic template no longer ships the stale `block-editor.spec.ts`.
