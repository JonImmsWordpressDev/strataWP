---
description: Scaffolding, auto-registering, and building custom Gutenberg blocks in StrataWP themes.
globs: examples/*/src/blocks/**/*, packages/cli/templates/*/src/blocks/**/*, packages/vite-plugin/**/*
---

# Gutenberg Blocks

StrataWP blocks live in the theme's `src/blocks/` and are auto-registered by the Vite plugin — no manual `register_block_type` calls.

## Scaffolding

```bash
stratawp block:new hero --styleFramework=tailwind
```

This creates `src/blocks/hero/` with:

- `block.json` — metadata (apiVersion 3, theme-slug namespace like `forge-basic/hero`)
- `index.tsx` — registers the block (`registerBlockType` with `edit` and `save: () => null`)
- `edit.tsx` — Edit component (the editor UI)
- `render.php` — front-end output, rendered on the server
- `style.css` — block styles (utility classes per the chosen framework)

## Auto-Registration Flow

1. The Vite plugin scans `src/blocks/**/block.json`.
2. It generates `inc/blocks-generated.php` with the registration code. **Never edit this file** — it is regenerated on every build.
3. Entry points are matched to their `block.json` and compiled as IIFE bundles to `dist/blocks/[block-name]/` (`index.js`, `block.json`, `render.php`). `@wordpress/*` imports resolve to the `wp.*` globals through the plugin's in-house externals mapping.
   `inc/blocks-generated.php` is a data file (a returned list of block directories); core registers them on `init`. Old-style generated files still work.
   The theme's compiled `src/js/editor.ts` is loaded only in the block editor, never on the front end.
4. WordPress enqueues each block's scripts and styles from the compiled `dist/blocks/[block-name]/block.json`, with dependencies and versions from the `*.asset.php` file written next to each script. The theme manifest is not involved.

## Authoring Rules

- **apiVersion 3** for all new blocks.
- **Namespace = theme slug.** Never use `core/` or generic namespaces.
- **Blocks are dynamic.** Front-end output lives in `render.php` (`"render": "file:./render.php"` in `block.json`) and `save` returns `null`, so no markup is saved and changing the output never triggers block recovery.
- **Attribute changes need deprecations.** If you change attributes of a shipped block, add a `deprecated` entry so existing content doesn't break. See `.claude/skills/wp-block-development/` for the full deprecation workflow.
- **Front-end scripts:** an Interactivity API store (behind `data-wp-*` directives) goes in `"viewScriptModule": "file:./view.ts"`, with `"supports": { "interactivity": true }`. The build compiles it as an ES module that imports `@wordpress/interactivity` and writes `view.asset.php` with its module dependencies. `stratawp block:new <name> --interactive` scaffolds one, and the advanced theme's `toggle-panel` block is a working example. Plain front-end code without modules can still use `viewScript`, which builds a classic script (`--view-script` scaffolds one). `--js` writes plain JavaScript and `--static` a block with a `save` component instead of `render.php`. `--php-only` (with `--attr name:type` flags) writes a block with no JavaScript: `block.json` with `"supports": { "autoRegister": true }` and `render.php`, which WordPress 7.0+ registers and previews in the editor from the server, with controls for its attributes. See `.claude/skills/wp-interactivity-api/` for the API itself.

## Block Patterns (patterns/\*.php)

Patterns are PHP files with header comments in the theme's `patterns/` directory. Follow the pattern-authoring rules in `CLAUDE.md`:

- Default to native blocks (`wp:paragraph`, `wp:group`, …) with `className` hooks — they stay editable and render WYSIWYG.
- Use `wp:html` only when it earns its keep (custom spans the rich-text editor strips, custom data attributes, embedded SVG).
- Never place bare `<!-- ... -->` HTML comments between blocks — use `<?php /* ... */ ?>`.
- Remember patterns are templates: once inserted, page content is a copy. Editing the pattern file does not update existing pages.

## Verification

- `pnpm build` in the theme — confirm the block compiles and appears in `dist/blocks/`.
- Insert the block in the editor via wp-env (`pnpm exec wp-env start`) and confirm no console errors and no block-recovery prompts.
- If markup changed, run `pnpm test:e2e` (accessibility gate) before submitting.
