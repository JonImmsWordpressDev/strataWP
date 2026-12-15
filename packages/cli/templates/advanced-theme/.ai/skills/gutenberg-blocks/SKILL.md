---
description: Scaffolding custom Gutenberg blocks and authoring block patterns in this theme.
globs: src/blocks/**/*, patterns/**/*
---

# Gutenberg Blocks & Patterns

## Blocks

Scaffold — never hand-roll:

```bash
stratawp block:new hero
```

This creates `src/blocks/hero/` with `block.json`, `index.tsx` (registers the block), `edit.tsx` (the editor UI), `render.php` (front-end output) and `style.css`.

Rules:

- **Auto-registration:** the build scans `src/blocks/**/block.json` and regenerates `inc/blocks-generated.php`. Never edit that file.
- **apiVersion 3** for all new blocks; namespace = theme slug.
- **Blocks are dynamic:** front-end output lives in `render.php` (`"render"` in `block.json`) and `save` returns `null`. Block scripts and styles are enqueued from the compiled `block.json` and its `*.asset.php` files; `src/js/editor.ts` loads only in the block editor.
- **Changing a shipped block's attributes requires a `deprecated` entry** — otherwise existing content shows block-recovery errors.
- Interactivity API stores go in `viewScriptModule` (`"file:./view.ts"`, with `"supports": { "interactivity": true }`), which builds as an ES module importing `@wordpress/interactivity`; `stratawp block:new <name> --interactive` scaffolds one. Other front-end scripts can use `viewScript` (a classic script).

Verify: `pnpm build`, then insert the block in the editor — no console errors, no "attempt block recovery" prompts.

## Patterns (`patterns/*.php`)

- **Default to native blocks** (`wp:paragraph`, `wp:heading`, `wp:group`, …) with `className` hooks — they stay editable and render WYSIWYG in the editor.
- **Use `wp:html` only when it earns its keep:** inline custom-classed spans the rich-text editor strips, custom data attributes, or embedded SVG. Keep chunks small.
- **Never put bare `<!-- ... -->` HTML comments between blocks** — use `<?php /* ... */ ?>`. Bare comments make the parser wrap them in empty paragraphs (visible layout gaps) or fall back to the Classic block.
- **Patterns are templates, not live references.** Once inserted, page content is a copy — editing the pattern file does not update existing pages.
- Watch `theme.json` `<p>` margins when converting a `<div>`/`<span>` to `wp:paragraph` — add explicit margins to affected styles.
