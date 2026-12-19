---
'@stratawp/cli': minor
'@stratawp/vite-plugin': patch
---

`stratawp block:new <name> --php-only` scaffolds a block with no JavaScript: `block.json` (apiVersion 3, `render`, `supports.autoRegister`), `render.php` and `style.css`. `--attr name:type` (string, number, integer or boolean, repeatable) adds its attributes. WordPress 7.0 or later registers such a block in the editor from the server and adds controls for its attributes; older versions register it on the server only. The Vite plugin builds it into `dist/blocks` like any other block and no longer writes a `block-attributes.ts` for a block without an `editorScript`.
