---
'@stratawp/cli': minor
---

Scaffolded basic, advanced and store themes now pass `tsc --noEmit` and ship a `typecheck` script. The `src/blocks/wordpress-shims.d.ts` shim that hid the real `@wordpress/*` types is gone: the themes add `@types/wordpress__blocks` 12 and `@types/wordpress__block-editor` 11 (with a pnpm override that keeps `@types/wordpress__blocks` on 12, for themes and the minimal template alike), `@types/react` and `@wordpress/interactivity`, and compile JSX type-checks against React's runtime, as the block build does. Block entries, and those `stratawp block:new` writes in TypeScript, register with `registerBlockType(metadata as BlockConfiguration, ...)`; JavaScript blocks still register by name.
